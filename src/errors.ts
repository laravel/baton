import { EXIT_CODES } from './exit-codes.js'

/**
 * An error meant for whoever ran the command: its message is the whole report, `code` is what a
 * machine branches on instead of matching the message, and `exitCode` is how the run ends.
 *
 * The codes Baton raises itself are `command_failed` (the default), `validation_failed`,
 * `too_many_results` and `force_required`, plus `invalid_usage` for a flag the parser refused. A
 * CLI adds its own by subclassing and narrowing `code`.
 */
export class CliError<Code extends string = string> extends Error {
  readonly code: Code | 'command_failed'
  readonly exitCode: number
  /** Messages per input, as a server names them. On stderr they go out as `errors`. */
  readonly fields: Record<string, string[]> | undefined
  /**
   * How it is drawn, which is not the same question as how it exits.
   *
   * "No snapshots found" is an empty state, not a failure: nothing went wrong, there simply are
   * none, so it is drawn with a `▲`. The command still exits non-zero, because it could not do
   * what was asked — the glyph follows the situation, the exit code follows the outcome.
   */
  readonly tone: 'error' | 'warning'
  /**
   * The values sent were refused, so asking for them again may fix it. `form` catches exactly
   * these and asks again for what `fields` names; everything else is thrown on.
   */
  readonly rejected: boolean

  /**
   * The message for a machine: backticks mark what a person might type, and on stderr they are
   * just noise a script has to strip. The human line keeps them.
   */
  get machineMessage(): string {
    return plain(this.message)
  }

  constructor(
    message: string,
    options: {
      code?: Code
      exitCode?: number
      fields?: Record<string, string[]>
      cause?: unknown
      tone?: 'error' | 'warning'
      rejected?: boolean
    } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'CliError'
    this.code = options.code ?? 'command_failed'
    this.exitCode = options.exitCode ?? EXIT_CODES.failure
    this.fields = options.fields
    this.tone = options.tone ?? 'error'
    this.rejected = options.rejected === true
  }
}

/**
 * Ends the run with `exitCode` and nothing more to say: whatever needed saying — a JSON error on
 * stderr, a message on the timeline — has already been written.
 */
export class CommandExit extends Error {
  constructor(
    readonly exitCode: number,
    message = '',
  ) {
    super(message)
    this.name = 'CommandExit'
  }
}

/** `` No region named `nope`. `` as `No region named nope.` */
export const plain = (message: string): string => message.replace(/`([^`]*)`/g, '$1')
