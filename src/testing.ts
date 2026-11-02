/**
 * Running a command in a test, and seeing both of the ways it answers.
 *
 * `runCommand` is the machine's view: headless, whatever machine the test runs on, with the JSON
 * it wrote and the code it ended with. `renderCommand` is the person's: the prompts answered from
 * a script and the timeline handed back as text, so the human side can be read and checked with
 * no terminal at all — which is the only way an agent building a CLI ever gets to see it.
 *
 * Both reach into process-wide state (the timeline, who is watching), so run them one at a time,
 * not concurrently. What a command writes is caught only when it goes through Baton — `ui`,
 * `respond`, a thrown error — so a command should never write with `console.log`.
 */
import { stripVTControlCharacters } from 'node:util'
import { overrideInteractive } from './interactivity.js'
import { resetScreen } from './screen.js'
import { inOrder, setScript, unasked } from './script.js'
import { setSink } from './streams.js'
import { Interrupted, run, type View } from './terminal/view.js'

export { inOrder }

/** Any oclif command class: what `Command.run` takes. */
type Runnable = { run(argv?: string[], root?: string): Promise<unknown> }

export type RunOptions = {
  /** The CLI's own directory, where its `package.json` is. Defaults to the working directory. */
  root?: string
}

export type CommandRun = {
  exitCode: number
  stdout: string
  stderr: string
  /** The last line of stdout, parsed. `undefined` when it is not JSON. */
  json: unknown
  /** The JSON error on stderr, when the command wrote one. */
  error:
    | {
        message: string
        code?: string
        errors?: Record<string, string[]>
        values?: Record<string, unknown>
      }
    | undefined
}

export type RenderOptions = RunOptions & {
  /**
   * An answer for each prompt, by its label: a string for `text`, a value for `select`, a boolean
   * for `confirm`, an array for `multiselect`, a `Date` for `dateTime`. A `dataTable` takes a row's
   * index, its first cell, or a function of the item; with actions, `{ pick, action }`. A prompt
   * asked more than once takes `inOrder(first, second, …)`.
   */
  answers?: Record<string, unknown>
  /** The terminal's width. */
  columns?: number
}

export type CommandRender = {
  exitCode: number
  /** The timeline as a person would see it, colors taken out. */
  output: string
  stderr: string
  /** Labels given an answer that nothing asked — usually a typo in one of them. */
  unasked: string[]
}

class Exited extends Error {
  constructor(readonly code: number) {
    super(`process.exit(${code})`)
  }
}

/**
 * Runs `work` with Baton's output and `process.exit` caught, returning what came out of each. The
 * process's own streams are left alone: a test runner may be reporting over them.
 */
async function capture(
  work: () => Promise<unknown>,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const out: string[] = []
  const err: string[] = []
  const exit = process.exit.bind(process)
  let exitCode = 0

  setSink({ stdout: (text) => out.push(text), stderr: (text) => err.push(text) })
  process.exit = ((code?: number) => {
    throw new Exited(code ?? 0)
  }) as typeof process.exit

  try {
    await work()
  } catch (error) {
    // oclif ends a run by throwing, with the code on the error; anything else is a real failure.
    const code =
      error instanceof Exited ? error.code : (error as { oclif?: { exit?: number } }).oclif?.exit

    if (code === undefined) {
      throw error
    }

    exitCode = code
  } finally {
    setSink(undefined)
    process.exit = exit
  }

  return { stdout: out.join(''), stderr: err.join(''), exitCode }
}

const lastJson = (text: string): unknown => {
  const line = text.trim().split('\n').at(-1)

  try {
    return line === undefined || line === '' ? undefined : JSON.parse(line)
  } catch {
    return undefined
  }
}

/**
 * oclif runs `src` for `dist` only in development or under test, and a CLI's commands point at
 * `dist`. Without this a test would need a build first, and would test the last build.
 */
function testing(): void {
  process.env.NODE_ENV ??= 'test'
}

/** The command as a script or an agent runs it: headless, whatever the machine running the test. */
export async function runCommand(
  command: Runnable,
  argv: string[] = [],
  options: RunOptions = {},
): Promise<CommandRun> {
  testing()
  overrideInteractive(false)

  try {
    const run = await capture(() => command.run(argv, options.root ?? process.cwd()))
    const error = run.stderr
      .split('\n')
      .map(lastJson)
      .find((line) => (line as { error?: unknown } | undefined)?.error === true) as
      | CommandRun['error']
      | undefined

    return { ...run, json: lastJson(run.stdout), error }
  } finally {
    overrideInteractive(undefined)
  }
}

/** The command as a person sees it, with its prompts answered from `answers`. */
export async function renderCommand(
  command: Runnable,
  argv: string[] = [],
  options: RenderOptions = {},
): Promise<CommandRender> {
  testing()
  overrideInteractive(true)
  setScript(options.answers ?? {})
  resetScreen()

  const width = Object.getOwnPropertyDescriptor(process.stdout, 'columns')

  Object.defineProperty(process.stdout, 'columns', {
    value: options.columns ?? 80,
    configurable: true,
  })

  try {
    const run = await capture(() => command.run(argv, options.root ?? process.cwd()))
    const output = stripVTControlCharacters(run.stdout)

    return {
      exitCode: run.exitCode,
      // The cap a real run writes as the process exits, so the timeline reads closed.
      output: output.trim() === '' ? output : `${output}╰\n`,
      stderr: run.stderr,
      unasked: unasked(),
    }
  } finally {
    if (width === undefined) {
      Reflect.deleteProperty(process.stdout, 'columns')
    } else {
      Object.defineProperty(process.stdout, 'columns', width)
    }

    setScript(undefined)
    overrideInteractive(undefined)
  }
}

/** What a key sends down the wire, for the ones that are not a character. */
export const KEY = {
  up: '\u001B[A',
  down: '\u001B[B',
  right: '\u001B[C',
  left: '\u001B[D',
  enter: '\r',
  escape: '\u001B',
  tab: '\t',
  shiftTab: '\u001B[Z',
  backspace: '\u007F',
  delete: '\u001B[3~',
  pageUp: '\u001B[5~',
  pageDown: '\u001B[6~',
  space: ' ',
  ctrl: (letter: string): string => String.fromCodePoint(letter.codePointAt(0)! - 96),
} as const

export type ViewRender<Result> = {
  /** The frame as it stands, colors taken out. */
  frame: () => string
  /** The frame as it stands, colors and all. */
  raw: () => string
  /** Each argument is one read from the terminal: a key, or a paste. */
  press: (...keys: string[]) => Promise<void>
  /** How the view ended, once it has: what it answered, or the state Ctrl-C left it in. */
  result: () => { answered: Result } | { canceled: unknown } | { failed: unknown } | undefined
  /** Ends the view, running its cleanup, so its timers do not outlive the test. */
  stop: () => void
}

/**
 * A view on a pretend terminal, for testing one of a CLI's own: keys in, frames out. Nothing is
 * mocked — the view runs exactly as it does on screen, only drawn to a string.
 *
 * ```ts
 * const picker = renderView(regionPicker(regions), { columns: 60 })
 *
 * await picker.press(KEY.down, KEY.enter)
 * expect(picker.result()).toEqual({ answered: 'eu-central-1' })
 * ```
 */
export function renderView<State, Result>(
  view: View<State, Result>,
  options: { columns?: number } = {},
): ViewRender<Result> {
  let last = ''
  let outcome: ReturnType<ViewRender<Result>['result']>

  const running = run(view, {
    columns: () => options.columns ?? 80,
    draw: (lines) => {
      last = lines.join('\n')
    },
  })

  running.result.then(
    (answered) => {
      outcome = { answered }
    },
    (error: unknown) => {
      outcome = error instanceof Interrupted ? { canceled: error.state } : { failed: error }
    },
  )

  return {
    frame: () => stripVTControlCharacters(last),
    raw: () => last,
    press: async (...keys) => {
      for (const key of keys) {
        running.input(key)

        // Each read is a whole key, so a lone ESC is the Escape key rather than half a sequence.
        if (running.holdingEscape()) {
          running.flushEscape()
        }

        await new Promise((resolve) => setImmediate(resolve))
      }
    },
    result: () => outcome,
    stop: () => running.stop(),
  }
}
