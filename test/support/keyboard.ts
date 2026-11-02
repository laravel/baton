import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { afterAll, expect } from 'vite-plus/test'
import { Interrupted, run, type View } from '../../src/terminal/view.js'
import { cells } from '../golden/cells.js'

/**
 * A view on a pretend terminal: keystrokes in, frames out.
 *
 * Every frame a test looks at, and the frame after every keystroke, is held to the snapshot for
 * the same test in `test/golden/frames`, cell by cell — first captured from the Ink renderer this
 * replaced. Set `BATON_GOLDEN=0` to skip the comparison, or `BATON_CAPTURE=1` to rewrite the snapshots
 * from what is drawn now, after a deliberate change to how something looks.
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

const CAPTURE = process.env.BATON_CAPTURE === '1'
const GOLDEN = process.env.BATON_GOLDEN !== '0' && !CAPTURE

// Fixed rather than beside each test, or one in `test/golden/` writes to `test/golden/golden/frames`.
const FRAMES = join(import.meta.dirname, '..', 'golden', 'frames')

const goldenFiles = new Map<string, Record<string, string[]>>()

const goldenPath = (): string => {
  const file = expect.getState().testPath ?? ''

  return join(FRAMES, `${basename(file).replace(/\.tsx?$/, '')}.json`)
}

const captured: Record<string, string[]> = {}

if (CAPTURE) {
  afterAll(() => {
    const path = goldenPath()

    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, `${JSON.stringify(captured, null, 1)}\n`)
  })
}

function goldenFor(): Record<string, string[]> {
  const path = goldenPath()

  if (!goldenFiles.has(path)) {
    goldenFiles.set(path, existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {})
  }

  return goldenFiles.get(path) ?? {}
}

const mountsPerTest = new Map<string, number>()

/** Holds a frame to the golden one at the same point in the same test, when there is one. */
function checker(test: string, stream: string[] | undefined, kind: string, record: string[]) {
  let index = 0

  return (raw: string): void => {
    if (CAPTURE) {
      record.push(raw)

      return
    }

    const expected = stream?.[index]

    index += 1

    if (!GOLDEN || expected === undefined) {
      return
    }

    const got = cells(raw)
    const want = cells(expected)

    if (JSON.stringify(got) !== JSON.stringify(want)) {
      throw new Error(
        `Golden mismatch in "${test}" (${kind} ${index - 1}):\n--- expected\n${want.join('\n')}\n--- got\n${got.join('\n')}`,
      )
    }
  }
}

export type Mounted = {
  /** The screen as it stands, colors taken out. */
  frame: () => string
  /** The screen as it stands, colors and all. */
  raw: () => string
  /** Each argument is one read, the way a terminal delivers a keypress or a paste. */
  press: (...chunks: string[]) => Promise<void>
  unmount: () => void
  /** How the view ended: what it submitted, or what Ctrl-C abandoned. */
  result: () => { submitted?: unknown; canceled?: unknown } | undefined
}

/** Long enough for promises a view kicked off to settle before the next key. */
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

export async function mount<State, Result>(
  view: View<State, Result> & { canceled?: (state: State) => unknown },
  columns = 80,
): Promise<Mounted> {
  const test = expect.getState().currentTestName ?? 'unknown'
  const nth = (mountsPerTest.get(test) ?? 0) + 1

  mountsPerTest.set(test, nth)

  const golden = goldenFor()
  const checkFrame = checker(
    test,
    golden[`${test} #${nth}`],
    'frame',
    (captured[`${test} #${nth}`] = []),
  )
  const checkStep = checker(
    test,
    golden[`${test} #${nth} steps`],
    'step',
    (captured[`${test} #${nth} steps`] = []),
  )

  let last = ''
  let outcome: { submitted?: unknown; canceled?: unknown } | undefined

  const running = run(view, {
    columns: () => columns,
    draw: (lines) => {
      last = lines.join('\n')
    },
  })

  running.result.then(
    (value) => {
      outcome = { submitted: value }
    },
    (error: unknown) => {
      if (!(error instanceof Interrupted)) {
        throw error
      }

      outcome = { canceled: view.canceled?.(error.state as State) ?? error.state }
    },
  )

  await settle()
  checkStep(last)

  return {
    frame: () => {
      checkFrame(last)

      return stripVTControlCharacters(last)
    },
    raw: () => last,
    press: async (...chunks) => {
      for (const chunk of chunks) {
        running.input(chunk)

        // Each read is a whole key, so a lone ESC is the Escape key rather than half a sequence.
        if (running.holdingEscape()) {
          running.flushEscape()
        }

        await settle()
        checkStep(last)
      }
    },
    unmount: () => running.stop(),
    result: () => outcome,
  }
}
