import { Command, Flags, type Interfaces } from '@oclif/core'
import type { Columns } from './columns.js'
import { ExitError } from '@oclif/core/errors'
import { CliError, CommandExit } from './errors.js'
import { EXIT_CODES } from './exit-codes.js'
import { flushed } from './streams.js'
import { createForm, type Form } from './form.js'
import { headlessUi, type Ui } from './headless.js'
import {
  isInteractive,
  switchesFrom,
  type Switches,
  wantsJson,
  fromEnvironment,
} from './interactivity.js'
import { toJsonPayload, writeErrorJson, writeJson, writeWarningJson } from './json-output.js'
import { limitFrom, truncatedMessage } from './list-flags.js'
import { feedFor, listing, type Listing, type Page } from './listing.js'
import { maskSensitiveKeys } from './sensitive.js'

/** What masks a command's JSON payload; see `jsonModel`. */
export type Masker = { mask(value: never, reveal: boolean): unknown }

/**
 * An oclif command that works for a person, a CI job and an agent alike.
 *
 * oclif's JSON convention is inverted from this one — it emits `run()`'s return value, last,
 * pretty-printed and colorized — so `jsonEnabled` and `logJson` are overridden and commands emit
 * explicitly instead of returning a value.
 *
 * `U` is the surface `ui()` hands back. A CLI's own views need no surface of their own — `ui.show`,
 * `ui.ask` and `ui.block` take them — but one that wants named methods passes its surface's type
 * and overrides `ui()` to return it.
 */
export abstract class BaseCommand<U extends Ui = Ui> extends Command {
  static override enableJsonFlag = true

  static override baseFlags = {
    fields: Flags.string({
      description:
        'Filter JSON output to specific fields (comma-separated, supports dot notation for nested fields)',
      helpGroup: 'GLOBAL',
    }),
    'show-sensitive': Flags.boolean({
      description: 'Reveal sensitive values in JSON output (masked by default)',
      helpGroup: 'GLOBAL',
    }),
    'no-interaction': Flags.boolean({
      char: 'n',
      description: 'Do not ask any interactive questions',
      helpGroup: 'GLOBAL',
    }),
  }

  /**
   * Masks what the command emits, unless `--show-sensitive` says otherwise. Without one, any value
   * whose key names a secret is masked, so a command that forgets this cannot leak one.
   */
  static jsonModel?: Masker

  /**
   * `--fields`, `--show-sensitive`, `--force` and `--limit`, as `open` recorded them. Every JSON
   * emit and every confirmation reads them from here.
   */
  protected parsedFlags:
    | {
        fields?: string | undefined
        'show-sensitive'?: boolean | undefined
        /**
         * A boolean wherever it means "skip the confirmation". A command may spend the name on a
         * string for something else; every check here is `=== true`, so that one simply never
         * skips anything.
         */
        force?: boolean | string | undefined
        limit?: number | undefined
      }
    | undefined

  /** `--json` and `--no-interaction` as parsed, once `open` has them; see `switchesFrom`. */
  private switches: Switches | undefined

  /** Works before `parse()` too: oclif calls this when rendering a parse error. */
  override jsonEnabled(): boolean {
    return wantsJson(this.argv, this.requested())
  }

  get isInteractive(): boolean {
    return isInteractive(this.argv, this.requested())
  }

  private requested(): Switches {
    return fromEnvironment(this.switches ?? switchesFrom(this.argv), this.config)
  }

  /** Neutralises oclif's automatic emit and its colorized format, which breaks `jq`. */
  override logJson(json: unknown): void {
    if (json === undefined) {
      return
    }

    writeJson(json)
  }

  /**
   * How every command opens: record the flags, build the surface, draw the title.
   *
   * `parsedFlags` is set here rather than by hand on the line after `parse`, because `--fields`,
   * `--show-sensitive` and `--force` all reach the JSON emitter and the masker through it — and a
   * command that forgot the assignment would ignore them silently.
   *
   * The title comes first, before anything that can ask a question: a picker with no heading
   * above it is a question with no context.
   */
  protected open(intro: string, flags: Record<string, unknown>): U {
    this.parsedFlags = flags as NonNullable<typeof this.parsedFlags>
    this.switches = { json: flags.json === true, noInteraction: flags['no-interaction'] === true }

    const ui = this.ui()

    ui.intro(intro)

    return ui
  }

  /** The timeline, once `init` has loaded it for a person to see. */
  private surface: Ui | undefined

  private initialized = false

  /**
   * Loads the timeline before `run`, and only when someone is watching: a JSON run never imports
   * it. Measuring text means compiling Unicode tables, which is most of what the timeline costs to
   * load, and a headless run draws nothing to measure.
   */
  override async init(): Promise<void> {
    await super.init()

    this.initialized = true

    if (!this.jsonEnabled()) {
      this.surface = (await import('./index.js')) as unknown as Ui
    }
  }

  /**
   * No-ops on JSON runs, so a command can call `ui.intro(...)` unconditionally without leaking
   * chrome into machine output.
   *
   * The cast holds for the default `U`. A CLI that names its own surface overrides this.
   */
  protected ui(): U {
    if (this.jsonEnabled()) {
      return headlessUi as U
    }

    if (!this.initialized) {
      throw new Error(
        'The timeline is loaded in `init()`. A command that overrides `init` must call `super.init()` first.',
      )
    }

    // The argv said JSON and the parsed flags did not — `--json` given as another flag's value.
    // oclif reads the argv the same way, so the run is treated as the JSON run it looked like.
    return (this.surface ?? headlessUi) as U
  }

  /** Emits and continues, so a command can stream one line per change. */
  protected emitJson(data: unknown): void {
    if (!this.jsonEnabled()) {
      return
    }

    this.writePayload(data)
  }

  /**
   * On a JSON run, the command's answer: applies `--fields`, emits, and ends the run. For a person
   * it does nothing, and the command carries on to say the same thing on the timeline.
   *
   * The exit code is a parameter because a command can finish cleanly while what it *ran* did
   * not: one that watches a job emits the job and then exits with its outcome. Everything else
   * leaves it alone and succeeds.
   */
  protected respond(data: unknown, exitCode: number = EXIT_CODES.success): void {
    if (!this.jsonEnabled()) {
      return
    }

    this.writePayload(data)

    throw new CommandExit(exitCode)
  }

  /** Masked, then filtered by `--fields` — except a bare message, which has no fields to pick. */
  private writePayload(data: unknown): void {
    const fields = typeof data === 'string' ? undefined : this.parsedFlags?.fields

    writeJson(toJsonPayload(this.maskForOutput(data)), fields)
  }

  /** Masking is a parameter, never global state — see `sensitive.ts`. */
  protected maskForOutput(data: unknown): unknown {
    const model = (this.constructor as typeof BaseCommand).jsonModel
    const reveal = this.parsedFlags?.['show-sensitive'] === true

    if (!model) {
      return maskSensitiveKeys(data, reveal)
    }

    return Array.isArray(data)
      ? data.map((item) => model.mask(item as never, reveal))
      : model.mask(data as never, reveal)
  }

  /**
   * Asks before something irreversible. The answer defaults to no, and a headless run has to say
   * `--force` outright rather than be assumed to mean yes.
   */
  protected async confirmDestructive(ui: Ui, message: string): Promise<void> {
    if (this.parsedFlags?.force === true) {
      return
    }

    if (!this.isInteractive) {
      throw new CliError('Destructive operation requires --force flag in non-interactive mode.', {
        code: 'force_required',
      })
    }

    const confirmed = await ui.confirm({ label: message, defaultValue: false })

    if (!confirmed) {
      ui.error('Canceled.')

      throw new CommandExit(EXIT_CODES.failure)
    }
  }

  /**
   * "Update the cache?", before a flag-driven update is sent.
   *
   * Only asked when flags decided what changes: working through the multiselect and answering
   * each prompt is already deliberate enough.
   */
  protected async confirmUpdate(ui: Ui, resource: string, fromFlags: boolean): Promise<void> {
    if (!fromFlags || !this.isInteractive || this.parsedFlags?.force === true) {
      return
    }

    if (!(await ui.confirm({ label: `Update the ${resource}?` }))) {
      ui.error('Canceled.')

      throw new CommandExit(EXIT_CODES.failure)
    }
  }

  /**
   * The command's inputs plus the loop that runs it again when a server rejects one. Built once
   * per run: the fields it holds are what make a second attempt ask only for what was wrong.
   */
  protected form<
    Flags extends Record<string, unknown>,
    Args extends Record<string, unknown> = Record<never, never>,
  >(ui: Ui, input: { flags: Flags; args?: Args }): Form<Flags & Args> {
    return createForm<Flags, Args>({
      flags: input.flags,
      ...(input.args === undefined ? {} : { args: input.args }),
      interactive: this.isInteractive,
      wantsJson: this.jsonEnabled(),
      ui,
    })
  }

  /**
   * A list command: emit, say so when there is nothing, draw the table, open what was picked.
   *
   * **`announce` follows `opens`.** A table that hands off to a detail view must not collapse into
   * a box, because the detail view a line later says all of it again; a table that is the outcome
   * must.
   */
  protected async browse<T>(
    ui: Ui,
    fetchPage: (page: number, name?: string) => Promise<Page<T>>,
    options: {
      /** The word for one of them, for the box a pick collapses into. */
      label: string
      /** The spinner over the first page: `Fetching caches...`. */
      fetching: string
      empty: string
      id: (item: T) => string
      columns: Columns<T>
      /** The detail command a row opens. Left off when the table is the outcome. */
      opens?: string
      /** Ids that command needs before the row's own, when it is scoped to a parent. */
      scope?: readonly string[]
      /** For an item with no name: what it reads as once the table collapses. */
      describe?: (item: T) => { value: string; info?: string | undefined }
      /** `fetchPage` filters by `name` on the server, so the table's search can ask it. */
      filtersByName?: boolean
    },
  ): Promise<void> {
    const source = this.listing((page) => fetchPage(page))

    await this.respondWithList(source)
    await ui.spin(options.fetching, () => source.more())

    if (source.items.length === 0) {
      ui.warning(options.empty)

      return
    }

    this.explainLimit(ui, source)

    // The table's first two columns are the id and the name, which is what a pick collapses into.
    const describe =
      options.describe ??
      ((item: T) => {
        const [id, name] = options.columns.row(item)

        return { value: name ?? '', info: id }
      })

    const picked = await ui.dataTable({
      label: options.label,
      items: source.items,
      columns: options.columns,
      feed: feedFor(
        source,
        options.filtersByName === true
          ? async (query) => (await fetchPage(1, query)).items
          : undefined,
      ),
      describe: (item) => ({ ...describe(item), title: options.label }),
      announce: options.opens === undefined,
    })

    if (options.opens === undefined || picked === null) {
      return
    }

    await this.runSubcommand(options.opens, [...(options.scope ?? []), options.id(picked)])
  }

  /** What a list prints from: every page there is, as far as `--limit` allows. */
  protected listing<T>(fetchPage: (page: number) => Promise<Page<T>>): Listing<T> {
    return listing(fetchPage, { limit: limitFrom(this.parsedFlags?.limit) })
  }

  /** On a JSON run, every page up to the limit as the command's answer; otherwise nothing. */
  protected async respondWithList<T>(source: Listing<T>): Promise<void> {
    if (!this.jsonEnabled()) {
      return
    }

    await source.all()

    // Before the emit, which ends the process. On stderr, so the payload is still a bare array —
    // only shorter than the whole.
    if (source.truncated) {
      writeWarningJson(truncatedMessage(source.items.length, source.total, false))
    }

    this.respond(source.items)
  }

  /**
   * Known after the first page, so it is said before the table rather than when someone scrolls
   * into the end of it.
   */
  protected explainLimit<T>(ui: Ui, source: Listing<T>): void {
    if (source.total !== null && source.total > source.limit) {
      ui.info(truncatedMessage(source.limit, source.total, true))
    }
  }

  /** Confirm, do it, say so. Every delete command is this; the strings differ per command. */
  protected async destroy(
    ui: Ui,
    options: { confirm: string; spinner: string; json: string; done: string },
    work: () => Promise<void>,
  ): Promise<void> {
    await this.confirmDestructive(ui, options.confirm)
    await ui.spin(options.spinner, work)

    this.respond(options.json)

    ui.success(options.done)
  }

  /**
   * Which fields an update touches: the flags decide, and when none were passed a multiselect
   * asks. The prompt has no `required`, so picking nothing is an error afterwards with its own
   * wording.
   *
   * `fromFlags` is what `confirmUpdate` needs: it says nobody has been asked anything yet.
   */
  protected async fieldsToChange<T extends { key: string; flag?: string | undefined }>(
    ui: Ui,
    flags: Record<string, unknown>,
    fields: readonly T[],
    label: (field: T) => string,
  ): Promise<{ fields: T[]; fromFlags: boolean }> {
    const flagFor = (field: T): string => field.flag ?? field.key.replaceAll('_', '-')
    // `!== undefined`, not truthiness: an empty string is how a flag detaches or clears a value.
    const passed = fields.filter((field) => flags[flagFor(field)] !== undefined)

    if (passed.length > 0) {
      return { fields: [...passed], fromFlags: true }
    }

    if (!this.isInteractive) {
      throw new CliError('No fields to update. Provide at least one option.')
    }

    const chosen = await ui.multiselect({
      label: 'What do you want to update?',
      options: fields.map((field) => ({ value: field.key, label: label(field) })),
      searchable: true,
    })

    if (chosen.length === 0) {
      throw new CliError('No fields to update. Select at least one option.')
    }

    return { fields: fields.filter((field) => chosen.includes(field.key)), fromFlags: false }
  }

  /**
   * Runs another command and lets its ending be an ending.
   *
   * `this.exit()` throws, and oclif's `runCommand` does not catch it — so a nested command that
   * finishes normally would land in the caller's `catch` as `EEXIT: 0` and be reported as a
   * failure.
   *
   * A non-zero ending is still an ending: it stops the caller too, with the same code, because
   * the work the caller was doing did not finish either.
   */
  protected async runSubcommand(id: string, argv: readonly string[] = []): Promise<void> {
    try {
      await this.config.runCommand(id, [...argv])
    } catch (error) {
      const code = exitCodeOf(error)

      if (code === undefined) {
        throw error
      }

      if (code !== 0) {
        this.exit(code)
      }
    }
  }

  /**
   * Whatever the parser throws is input it refused, however it says so: oclif's own errors carry
   * `parse`, but a flag whose `parse` threw is a plain error, told apart only by an exit code the
   * CLI would have had to configure.
   */
  protected override async parse<
    F extends Record<string, unknown>,
    B extends Record<string, unknown>,
    A extends Record<string, unknown>,
  >(
    options?: Interfaces.Input<F, B, A>,
    argv?: string[],
  ): Promise<Interfaces.ParserOutput<F, B, A>> {
    try {
      return await super.parse(options, argv)
    } catch (error) {
      throw new UsageError(error)
    }
  }

  override async catch(error: unknown): Promise<never> {
    // Every ending below calls `process.exit()`, and oclif waits for stdout only on a run that
    // returns normally.
    try {
      return this.end(error)
    } finally {
      await flushed()
    }
  }

  private end(error: unknown): never {
    if (error instanceof CommandExit) {
      return this.exit(error.exitCode) as never
    }

    // `this.exit()` throws oclif's `ExitError`, and a command that ended itself has already said
    // whatever it had to say — oclif's own renderer prints nothing for it, which is the tell.
    // Reporting it drew `✘ EEXIT: 1` *underneath* the real message. Narrow on the class, not on
    // `oclif.exit`: every `CLIError` carries that, defaulted to 2, so a genuine one would vanish.
    if (error instanceof ExitError) {
      return this.exit(error.oclif.exit ?? EXIT_CODES.failure) as never
    }

    if (error instanceof CliError) {
      if (this.jsonEnabled()) {
        writeErrorJson({
          message: error.machineMessage,
          code: error.code,
          ...(error.fields ? { fields: error.fields } : {}),
        })

        return this.exit(error.exitCode) as never
      }

      return this.report(error.message, error.exitCode, undefined, error.tone)
    }

    if (error instanceof UsageError) {
      if (this.jsonEnabled()) {
        writeErrorJson({ message: error.message, code: 'invalid_usage' })

        return this.exit(EXIT_CODES.usage) as never
      }

      return this.report(error.message, EXIT_CODES.usage)
    }

    const message = error instanceof Error ? error.message : String(error)

    if (this.jsonEnabled()) {
      writeErrorJson({ message, code: 'command_failed' })

      return this.exit(EXIT_CODES.failure) as never
    }

    // Unexpected: a bug rather than a message for someone, so the stack is worth keeping — but
    // behind a flag, since a Node stack trace is not an error report anyone can act on.
    return this.report(
      message,
      EXIT_CODES.failure,
      error instanceof Error ? error.stack : undefined,
    )
  }

  /**
   * An error, in the timeline like everything else, rather than oclif's ` › Error:` chrome with
   * no rail.
   */
  private report(
    message: string,
    exitCode: number,
    stack?: string,
    tone: 'error' | 'warning' = 'error',
  ): never {
    const ui = this.ui()

    ui[tone](message)

    if (stack !== undefined) {
      if (process.env.DEBUG === undefined) {
        ui.info('Re-run with `DEBUG=*` for the stack trace.')
      } else {
        ui.warning(stack)
      }
    }

    return this.exit(exitCode) as never
  }
}

/** oclif signals an exit with `ExitError`; Baton's is `CommandExit`. Both carry the code. */
function exitCodeOf(error: unknown): number | undefined {
  if (error instanceof CommandExit) {
    return error.exitCode
  }

  const oclif = (error as { oclif?: { exit?: number } } | null)?.oclif

  return typeof oclif?.exit === 'number' ? oclif.exit : undefined
}

/** Input the parser refused, which ends in 2 whatever exit code oclif gave it. */
class UsageError extends Error {
  constructor(refused: unknown) {
    super(refused instanceof Error ? refused.message : String(refused), { cause: refused })
    this.name = 'UsageError'
  }
}
