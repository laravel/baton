import { CliError, CommandExit, plain } from './errors.js'
import { EXIT_CODES } from './exit-codes.js'
import type { Ui } from './headless.js'
import { writeErrorJson } from './json-output.js'
import { isSensitiveKey, MASK } from './sensitive.js'

/**
 * A command's inputs, and the loop that runs it again when a server rejects one of them.
 *
 * The whole point is that a command body reads top to bottom as a script and can be re-run whole.
 * Each field remembers what it resolved to, so a second attempt asks again only for what the
 * server complained about and everything else returns instantly. `field()` hands the value back rather
 * than storing it under a string key for a later `get()`, so a typo is a build error.
 */

export type FieldSpec<T> = {
  /** The flag or argument this binds to. Defaults to the key with underscores as dashes. */
  flag?: string
  /**
   * Asked when we are interactive and the value is missing or was rejected.
   *
   * `current` is why a field needs its type from somewhere other than this: see `Form.field`.
   */
  prompt: (current: T | undefined) => Promise<T>
  /**
   * Used headlessly when nothing was passed. May go and find one, with a request if need be.
   * Only `undefined` means "no default": `false` and `0` are real answers, so this is never tested
   * for truthiness.
   */
  fallback?: () => T | undefined | Promise<T | undefined>
  /**
   * Turns what a single-valued flag carried into the field's own type. A repeatable flag's array
   * comes through as it is, so its field's type is `string[]`.
   */
  parse?: (raw: string) => T
  /**
   * What the flag carries is the prompt's default rather than its answer, so the question is
   * still asked the first time through.
   *
   * For a setting whose flag has a default — `--tries=1` — that should still be offered for
   * editing. Only the first pass; a retry behaves like any other field.
   */
  flagIsDefault?: boolean
  /**
   * The value never leaves this process. A rejected field's value is echoed into the headless
   * error payload so a caller can see what it sent — which is the right call for a name and the
   * wrong one for a secret, since that payload lands in CI logs.
   *
   * Defaults to whether the key names a secret (`isSensitiveKey`), so forgetting it on `token`
   * does not leak one. Pass `false` for a key that only looks like one.
   */
  sensitive?: boolean
}

/** What was rejected, as the command body and the retry test see it. */
export type FormErrors = {
  isEmpty: () => boolean
  has: (field: string) => boolean
  /** Matches the message, not the field: a resource still settling may answer "please wait". */
  messageContains: (field: string, needle: string) => boolean
}

/** `--root-directory` as the field key `root_directory`, the reverse of `flagFor`. */
type Underscored<S extends string> = S extends `${infer Head}-${infer Rest}`
  ? `${Head}_${Underscored<Rest>}`
  : S

type Dashed<K extends string> = K extends `${infer Head}_${infer Rest}`
  ? `${Head}-${Dashed<Rest>}`
  : K

/**
 * The names an input declares, and none for a `Record<string, unknown>`, whose index signature
 * would otherwise let any key through as a flag of type `unknown`.
 */
type Declared<Input> = {
  [K in keyof Input]: string extends K ? never : number extends K ? never : K
} extends { [_ in keyof Input]: infer Name }
  ? Name & string
  : never

/** The keys that name a flag or argument, spelled either way. */
export type FieldKey<Input> = Declared<Input> | Underscored<Declared<Input>>

/** What a field keyed after an input takes: the input's own parsed type. */
export type FieldType<Input, K extends string> =
  Dashed<K> extends Declared<Input> ? NonNullable<Input[Dashed<K>]> : never

export type Form<Input = Record<string, unknown>> = {
  /**
   * Resolves one input, asking for it if that is what it takes.
   *
   * Keyed after a flag or argument, the field takes that input's type. TypeScript cannot infer it
   * from `prompt` alone: it has to settle the type before it can type `current`, and with nothing
   * else to go on it settles on `unknown`. Anything else names its type, `field<number | null>`.
   */
  field: {
    // `NoInfer`, or the spec's own values are inferred back into the key.
    <K extends FieldKey<Input>>(
      key: K,
      spec: FieldSpec<FieldType<Input, NoInfer<K>>>,
    ): Promise<FieldType<Input, K>>
    <T>(key: string, spec: FieldSpec<T>): Promise<T>
  }
  /**
   * What a field resolved to, or `undefined` when it was never reached. Only for a command that
   * has to assemble a payload from fields it may or may not have asked about.
   */
  value: (key: string) => unknown
  /**
   * Registers a field that is never asked for, so a validation error can name it, and hands back
   * whatever its flag carried.
   */
  declare: (key: string, options?: { flag?: string; sensitive?: boolean }) => string | undefined
  /**
   * Runs `work` with every field it defines filed under `name`.
   *
   * A command that creates more than one resource — an app and its database, say — would
   * otherwise share one `name` field between them, and the first would win.
   */
  scope: <T>(name: string, work: () => Promise<T>) => Promise<T>
  /**
   * Runs the command body, and runs it again for as long as a server keeps rejecting it. The body
   * is handed what was rejected, so it can react — waiting out a "please wait", say.
   */
  submit: <T>(
    work: (errors: FormErrors) => Promise<T>,
    options?: { shouldRetry?: (errors: FormErrors) => boolean },
  ) => Promise<T>
}

export type FormOptions<Flags = Record<string, unknown>, Args = Record<string, unknown>> = {
  flags: Flags
  args?: Args
  interactive: boolean
  wantsJson: boolean
  /** Where a rejection is reported to someone who can fix it. */
  ui: Pick<Ui, 'error'>
}

/** A runaway loop is a bug, not a user who needs more tries. */
const MAX_ATTEMPTS = 20

const flagFor = (key: string): string => key.replaceAll('_', '-')

/** Titles the field the way a server names it, so `root_directory` reads as `Root directory`. */
const titleCase = (field: string): string => {
  const words = field.replaceAll('_', ' ').replaceAll('.', ' ')

  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function createForm<
  Flags extends Record<string, unknown> = Record<string, unknown>,
  // Not `Record<string, unknown>`: intersected with the flags, its index signature swallows
  // every key they declare.
  Args extends Record<string, unknown> = Record<never, never>,
>({ flags, args, interactive, wantsJson, ui }: FormOptions<Flags, Args>): Form<Flags & Args> {
  const resolved = new Map<string, unknown>()
  /**
   * Keyed as the server names them, which is the unscoped key. A scoped field matches on its own
   * name too — a nested database's `database.name` is answering the server's `name` — which is what
   * lets a scoped resource be corrected at all.
   */
  const errors = new Map<string, string[]>()
  const fields = new Map<
    string,
    { flag: string; name: string; promptable: boolean; sensitive: boolean }
  >()
  /** Which fields have been put to someone already, which is all `flagIsDefault` needs to know. */
  const asked = new Set<string>()

  let prefix = ''

  const scopedKey = (key: string): string => (prefix === '' ? key : `${prefix}.${key}`)

  const given = (flag: string): string | string[] | undefined => {
    const value = flags[flag] ?? args?.[flag]

    if (typeof value === 'string') {
      return value
    }

    // A parser hands back booleans and numbers for typed flags, and an array for a repeatable one.
    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value)
    }

    if (Array.isArray(value)) {
      return value.map(String)
    }

    return undefined
  }

  function field<T>(key: string, spec: FieldSpec<T>): Promise<T> {
    const scoped = scopedKey(key)
    const flag = spec.flag ?? flagFor(key)

    fields.set(scoped, {
      flag,
      name: key,
      promptable: true,
      sensitive: spec.sensitive ?? isSensitiveKey(key),
    })

    return resolve(scoped, key, flag, spec)
  }

  async function resolve<T>(
    scoped: string,
    name: string,
    flag: string,
    spec: FieldSpec<T>,
  ): Promise<T> {
    const rejected = errors.has(name)
    // A scoped field belongs to a nested resource, so the command's own flags are not its input.
    const passed = prefix === '' ? given(flag) : undefined
    const parse = spec.parse ?? ((raw: string) => raw as T)

    const current = resolved.has(scoped)
      ? (resolved.get(scoped) as T)
      : passed === undefined
        ? undefined
        : typeof passed === 'string'
          ? parse(passed)
          : (passed as T)

    // Recorded even when it came straight off a flag, so a rejection can report what was sent.
    if (current !== undefined) {
      resolved.set(scoped, current)
    }

    const seedOnly = spec.flagIsDefault === true && interactive && !asked.has(scoped)

    if (current !== undefined && !rejected && !seedOnly) {
      return current
    }

    asked.add(scoped)

    if (interactive) {
      // Seeded with what was rejected, so a near-miss is corrected rather than retyped.
      const answer = await spec.prompt(current)

      resolved.set(scoped, answer)
      errors.delete(name)

      return answer
    }

    if (current !== undefined) {
      return current
    }

    const fallback = await spec.fallback?.()

    if (fallback !== undefined) {
      resolved.set(scoped, fallback)

      return fallback
    }

    throw new CliError(`${flag} is required. Provide --${flag}.`, {
      exitCode: EXIT_CODES.validation,
      code: 'validation_failed',
    })
  }

  const declare = (
    key: string,
    options: { flag?: string; sensitive?: boolean } = {},
  ): string | undefined => {
    const scoped = scopedKey(key)
    const flag = options.flag ?? flagFor(key)

    fields.set(scoped, {
      flag,
      name: key,
      promptable: false,
      sensitive: options.sensitive ?? isSensitiveKey(key),
    })

    const passed = prefix === '' ? given(flag) : undefined

    // A mistake in the CLI, not the input: said at once rather than read as nothing given.
    if (Array.isArray(passed)) {
      throw new Error(`\`declare\` reads a single-valued flag; --${flag} repeats. Use \`field\`.`)
    }

    if (passed !== undefined) {
      resolved.set(scoped, passed)
    }

    return passed
  }

  async function scope<T>(name: string, work: () => Promise<T>): Promise<T> {
    const previous = prefix

    prefix = previous === '' ? name : `${previous}.${name}`

    try {
      return await work()
    } finally {
      prefix = previous
    }
  }

  /**
   * The values behind the rejected fields, so a headless caller can see what it sent —
   * except the ones marked sensitive, which are named without being quoted.
   */
  const rejectedValues = (): Record<string, unknown> => {
    const values: Record<string, unknown> = {}

    for (const [scoped, field] of fields) {
      if (errors.has(field.name) && resolved.has(scoped)) {
        values[field.name] = field.sensitive ? MASK : resolved.get(scoped)
      }
    }

    return values
  }

  /** Nobody is there to correct anything, so report what was wrong and stop. */
  const failIfHeadless = (): void => {
    if (errors.size === 0 || interactive) {
      return
    }

    const fields = Object.fromEntries(errors)
    const message = [...errors.entries()]
      .map(([key, messages]) => `${titleCase(key)}: ${messages.join(', ')}`)
      .join('\n')

    if (!wantsJson) {
      throw new CliError(message, { code: 'validation_failed', exitCode: EXIT_CODES.validation })
    }

    writeErrorJson({
      message: plain(message),
      code: 'validation_failed',
      fields,
      values: rejectedValues(),
    })

    throw new CommandExit(EXIT_CODES.validation)
  }

  /**
   * Stops when the same failure comes back and there is nothing left to change.
   *
   * A rejection not tied to a field — a plan restriction, say — has no prompt to send
   * anyone back to, so retrying just replays the same request until the attempt limit runs out.
   */
  const view: FormErrors = {
    isEmpty: () => errors.size === 0,
    has: (field) => errors.has(field),
    messageContains: (field, needle) =>
      (errors.get(field) ?? []).some((message) =>
        message.toLowerCase().includes(needle.toLowerCase()),
      ),
  }

  const stopIfStuck = (
    failure: string,
    previous: string | undefined,
    shouldRetry: ((errors: FormErrors) => boolean) | undefined,
  ): void => {
    // An explicit retry test wins: the caller knows this failure is worth waiting out.
    if (shouldRetry?.(view) === true) {
      return
    }

    if (!interactive || failure !== previous) {
      return
    }

    for (const field of fields.values()) {
      if (field.promptable && errors.has(field.name)) {
        return
      }
    }

    ui.error('Fix the error above, then run again.')

    throw new CommandExit(EXIT_CODES.validation)
  }

  /** Fills in the errors, says what went wrong, and returns a signature to compare attempts by. */
  const record = (failure: CliError): string => {
    errors.clear()

    if (failure.fields === undefined) {
      ui.error(failure.message)

      return failure.message
    }

    for (const [key, messages] of Object.entries(failure.fields)) {
      ui.error(`${titleCase(key)}: ${messages.join(', ')}`)
      errors.set(key, messages)
    }

    return JSON.stringify(failure.fields)
  }

  async function submit<T>(
    work: (errors: FormErrors) => Promise<T>,
    options: { shouldRetry?: (errors: FormErrors) => boolean } = {},
  ): Promise<T> {
    let previous: string | undefined

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      if (options.shouldRetry?.(view) !== true) {
        failIfHeadless()
      }

      try {
        const result = await work(view)

        errors.clear()

        return result
      } catch (error) {
        // Only a rejected value can be fixed by asking again. Everything else is ours to raise.
        if (!(error instanceof CliError) || !error.rejected) {
          throw error
        }

        const failure = record(error)

        stopIfStuck(failure, previous, options.shouldRetry)
        previous = failure
      }
    }

    throw new CliError(`Gave up after ${MAX_ATTEMPTS} attempts.`)
  }

  const value = (key: string): unknown => resolved.get(scopedKey(key))

  return { field, value, declare, scope, submit }
}
