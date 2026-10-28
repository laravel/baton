import { EXIT_CODES } from '../exit-codes.js'
import { writeOut } from '../streams.js'
import { Region } from './region.js'
import { ESCAPE_HOLD, run, type Running, type View } from './view.js'

/**
 * Views on the real terminal.
 *
 * One region at the bottom of the screen, drawn by whichever view is on top. A prompt opened while
 * a spinner runs covers the spinner and uncovers it again when answered — the work behind the
 * spinner is what is waiting on the answer. A spinner opened while another is already drawing
 * runs without drawing: the one on screen is already saying something, and the inner one has
 * nothing to add.
 */

export const columns = (): number => process.stdout.columns || 80

const rows = (): number => process.stdout.rows || 24

const region = new Region(columns, rows)

type Entry = { running: Running<unknown, unknown>; visible: boolean; interactive: boolean }

const stack: Entry[] = []

const SHOW_CURSOR = '\u001B[?25h'
const HIDE_CURSOR = '\u001B[?25l'

const SIGNALS: readonly NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGHUP']

let cursorHidden = false

let restoring = false

function showCursor(): void {
  if (cursorHidden) {
    cursorHidden = false
    writeOut(SHOW_CURSOR)
  }
}

/**
 * A signal's default handler ends the process without `exit` firing, which would leave the
 * person's shell with no cursor. Once it is back, the signal is raised again so the process still
 * ends the way it would have — unless the CLI listens for it too, and so decides for itself.
 */
function restoreOnSignal(signal: NodeJS.Signals): void {
  showCursor()

  if (process.listenerCount(signal) === 1) {
    process.off(signal, restoreOnSignal)
    process.kill(process.pid, signal)
  }
}

/**
 * Nothing on the timeline wants the terminal's own cursor — a text prompt draws its own — so it
 * goes the first time a view draws and stays gone until the process ends. Showing it between views
 * would blink one at you each time a spinner hands over to a prompt.
 */
function hideCursor(): void {
  if (cursorHidden) {
    return
  }

  cursorHidden = true
  writeOut(HIDE_CURSOR)

  if (restoring) {
    return
  }

  restoring = true
  process.once('exit', showCursor)

  for (const signal of SIGNALS) {
    process.on(signal, restoreOnSignal)
  }
}

const top = (): Entry | undefined => stack.findLast((entry) => entry.visible)

/** Writes to the scrollback, above whatever view is drawing. */
export function writeAbove(text: string): void {
  region.above(text)
}

/** Whether a view is on screen. */
export const liveViewShowing = (): boolean => top() !== undefined

let escapeTimer: NodeJS.Timeout | undefined

function onData(chunk: string | Buffer): void {
  const entry = top()

  if (entry === undefined || !entry.interactive) {
    return
  }

  clearTimeout(escapeTimer)
  entry.running.input(String(chunk))

  if (entry.running.holdingEscape()) {
    escapeTimer = setTimeout(() => entry.running.flushEscape(), ESCAPE_HOLD)
  }
}

let listening = false

/** Raw input only while a view that takes it is on top, so Ctrl-C stops a spinner as it always does. */
function syncInput(): void {
  const wants = top()?.interactive === true

  if (wants === listening) {
    return
  }

  listening = wants

  if (wants) {
    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true)
    }

    process.stdin.setEncoding('utf8')
    process.stdin.on('data', onData)
    process.stdin.resume()

    return
  }

  clearTimeout(escapeTimer)
  process.stdin.off('data', onData)

  if (process.stdin.isTTY) {
    process.stdin.setRawMode(false)
  }

  process.stdin.pause()
}

function onResize(): void {
  top()?.running.redraw()
}

/** Ctrl-C in a view that takes no input: the frame comes off first, so the shell prompt is clean. */
function onSigint(): void {
  region.clear()
  process.exit(EXIT_CODES.interrupted)
}

function syncListeners(): void {
  if (stack.length === 1) {
    process.stdout.on('resize', onResize)
    process.on('SIGINT', onSigint)
  }

  if (stack.length === 0) {
    process.stdout.off('resize', onResize)
    process.off('SIGINT', onSigint)
  }
}

/**
 * Shows a view until it ends, and resolves with what it ended with.
 *
 * Off a terminal nothing is drawn: a view that takes no input still runs — its `start` is the
 * work — and one that does still waits on stdin, the way a prompt piped its answer would.
 */
export async function show<State, Result>(view: View<State, Result>): Promise<Result> {
  const interactive = view.keypress !== undefined
  const drawing = process.stdout.isTTY === true
  const covered = top()
  const visible = drawing && (interactive || covered === undefined)

  const entry: Entry = {
    // Assigned below: the host needs the entry to know whether it is the one on top.
    running: undefined as unknown as Running<unknown, unknown>,
    visible,
    interactive,
  }

  stack.push(entry)
  syncListeners()

  if (visible) {
    hideCursor()
  }

  entry.running = run(view, {
    columns,
    draw: (lines) => {
      if (entry.visible && top() === entry) {
        region.draw(lines)
      }
    },
  }) as Running<unknown, unknown>

  syncInput()

  try {
    return (await entry.running.result) as Result
  } finally {
    if (top() === entry) {
      region.clear()
    }

    stack.splice(stack.indexOf(entry), 1)
    syncListeners()
    syncInput()

    // What it covered is on screen again.
    if (entry.visible) {
      top()?.running.redraw()
    }
  }
}
