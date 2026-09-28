import { EventEmitter } from 'node:events'
import { stripVTControlCharacters } from 'node:util'
import { render } from 'ink'
import type { ReactElement } from 'react'

/**
 * A component on a pretend terminal: keystrokes in, frames out.
 *
 * Ink reads stdin by `readable` and `read()`, so the fake queues what is typed and announces it the
 * same way. Debug mode renders every frame whole and unthrottled, so the last write is always the
 * screen as it stands.
 */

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

class FakeStdin extends EventEmitter {
  readonly isTTY = true
  private queue: string[] = []

  setRawMode(): this {
    return this
  }

  setEncoding(): this {
    return this
  }

  ref(): this {
    return this
  }

  unref(): this {
    return this
  }

  resume(): this {
    return this
  }

  pause(): this {
    return this
  }

  read(): string | null {
    return this.queue.shift() ?? null
  }

  type(chunk: string): void {
    this.queue.push(chunk)
    this.emit('readable')
  }
}

class FakeStdout extends EventEmitter {
  readonly isTTY = true
  readonly rows = 40
  frames: string[] = []

  constructor(readonly columns: number) {
    super()
  }

  write(chunk: string): boolean {
    this.frames.push(chunk)

    return true
  }
}

/** Long enough for React to commit and Ink to write, short enough to press keys in a loop. */
const settle = (ms = 5): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Ink holds a lone ESC for 20ms in case the rest of a sequence follows, so it waits longer. */
const ESCAPE_HOLD_MS = 30

export type Mounted = {
  /** The screen as it stands, colors taken out. */
  frame: () => string
  /** Each argument is one read, the way a terminal delivers a keypress or a paste. */
  press: (...chunks: string[]) => Promise<void>
  unmount: () => void
}

export async function mount(node: ReactElement, columns = 80): Promise<Mounted> {
  const stdin = new FakeStdin()
  const stdout = new FakeStdout(columns)
  const instance = render(node, {
    stdin: stdin as unknown as NodeJS.ReadStream,
    stdout: stdout as unknown as NodeJS.WriteStream,
    stderr: stdout as unknown as NodeJS.WriteStream,
    debug: true,
    exitOnCtrlC: false,
    patchConsole: false,
    interactive: true,
  })

  await settle()

  return {
    frame: () => stripVTControlCharacters(stdout.frames.at(-1) ?? ''),
    press: async (...chunks) => {
      for (const chunk of chunks) {
        stdin.type(chunk)
        await settle(chunk === KEY.escape ? ESCAPE_HOLD_MS : undefined)
      }
    },
    unmount: () => instance.unmount(),
  }
}

/** Resolves on the next submit or cancel, the way `runPrompt` waits on one. */
export function outcome<T>(): {
  onSubmit: (value: T) => void
  onCancel: (value: unknown) => void
  result: () => { submitted?: T; canceled?: unknown } | undefined
} {
  let result: { submitted?: T; canceled?: unknown } | undefined

  return {
    onSubmit: (value) => {
      result = { submitted: value }
    },
    onCancel: (value) => {
      result = { canceled: value }
    },
    result: () => result,
  }
}
