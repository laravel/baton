import type { Instance } from 'ink'
import type { ReactNode } from 'react'
import { renderToString } from 'ink'
import { Text } from './components/Text.js'
import { glyph, RAIL_COLOR } from './glyphs.js'
import { writeOut } from './streams.js'

/**
 * The only place human output reaches the terminal — one door is what lets a mounted Ink view
 * take over safely. JSON runs never reach here; a CLI hands them the no-op surface in
 * `headless.ts`.
 *
 * `output.tsx` builds the surface on this; a CLI's own views build on it the same way, which is
 * why the bookkeeping is exported rather than kept private to the prompts.
 */

export const BOX_WIDTH = 64

const TOP_CAP = '\u256d'
const BOTTOM_CAP = '\u2570'

const GUTTER_WIDTH = 3

let openedTimeline = false
let wroteFirstBlock = false
let closeScheduled = false

/**
 * Closed once, at process exit. A command that runs another would otherwise stamp a `╰` mid-run
 * and start a second timeline.
 */
function scheduleClose(): void {
  if (closeScheduled) {
    return
  }

  closeScheduled = true

  process.once('exit', () => {
    // The cap hangs straight off the last block, the way `╭` sits straight on the first. A rail
    // line in between is the spacing *between blocks*, and a cap is not one — it read as the
    // timeline having one more thing to say.
    //
    // A blank line after, so the shell prompt does not land against the cap.
    writeOut(
      `${toText(<Text color={RAIL_COLOR}>{BOTTOM_CAP}</Text>)}\n\n${
        process.stdout.isTTY ? SHOW_CURSOR : ''
      }`,
    )
  })
}

/**
 * Takes a live view off the screen.
 *
 * Ink throttles renders, so a state change from the last moment of a view's life can still be
 * pending — clearing before it flushes leaves the frame repainted underneath. `cleanup()` rather
 * than `unmount()`: unmount leaves the instance registered, so the next `render()` reuses a torn
 * down one — it draws, but its stdin listeners are gone.
 */
export async function close(instance: Instance): Promise<void> {
  await instance.waitUntilRenderFlush()
  instance.clear()
  instance.cleanup()
  hideCursor()
}

const SHOW_CURSOR = '\u001B[?25h'
const HIDE_CURSOR = '\u001B[?25l'

/**
 * Ink shows the cursor when a view is unmounted and hides it again on the next mount, so a command
 * that closes a spinner and opens a prompt blinks one at you in between. Nothing here ever wants
 * the terminal's own cursor — a text prompt draws its own as an inverse block — so it stays hidden
 * from the first mount until the process ends.
 */
function hideCursor(): void {
  if (!process.stdout.isTTY) {
    return
  }

  scheduleClose()
  writeOut(HIDE_CURSOR)
}

/**
 * How many live views are mounted. Never more than one: two Ink instances write to the same lines
 * and neither knows about the other's, so the frame tears and the erase count is wrong — a line
 * jumps mid-spinner and the view does not fully clear.
 *
 * It happens by accident rather than by intent: a spinner wraps a write, the write re-fetches
 * something, and the fetch opens a spinner of its own.
 * A nested `spin` or `task` therefore runs its work without drawing — the outer view is already
 * saying something, and the inner one has nothing to add.
 */
let live = 0

/** True when this call owns the screen; false when something above it already does. */
export function claim(): boolean {
  live += 1

  return live === 1
}

export const release = (): void => {
  live -= 1
}

/**
 * For a view whose promise the component resolves: beneath another view it would draw nothing and
 * wait for ever, so it has to refuse instead.
 */
export const screenInUse = (): boolean => live > 0

/**
 * Everything that has to happen around a mounted view, in one place.
 *
 * `spin` and `task` each had their own copy of this and `task`'s forgot to `release()` — so the
 * first task in a run left the screen claimed for ever and every prompt after it was refused with
 * "another view is on screen". Any command that ran a `task` and then asked a question hit it.
 *
 * The counter is bookkeeping, and bookkeeping belongs in one function where it cannot be half
 * written. A caller that does not own the screen still runs its work, it just does not draw.
 *
 * **Nothing in `test/` can reach any of this**: `spin` and `task` return early when stdout is not
 * a TTY, so the claim is never taken.
 */
export async function withScreen<T>(
  mount: () => Instance,
  work: () => Promise<T>,
  finish: () => void = () => {},
): Promise<T> {
  const owns = claim()

  try {
    if (!owns) {
      return await work()
    }

    openTimeline()

    const instance = mount()

    try {
      return await work()
    } finally {
      await close(instance)
      finish()
    }
  } finally {
    release()
  }
}

/**
 * The timeline as if nothing had drawn yet, for `@laravel/nib/testing` to render one command after
 * another in a single process. No exit hook is left behind to stamp a cap on the test runner.
 */
export function resetScreen(): void {
  openedTimeline = false
  wroteFirstBlock = false
  closeScheduled = true
  live = 0
}

/** `||` not `??`: a pty can report 0 columns, and a zero width collapses every box. */
export function columns(): number {
  return process.stdout.columns || 80
}

export function toText(node: ReactNode): string {
  return renderToString(node, { columns: columns() })
}

/**
 * The cap, written once by whatever draws first.
 *
 * A live view has to open the timeline too, not just a static block. A command can open with a
 * spinner and a picker before anything else draws — choosing an account, say — so leaving this to
 * the first `writeBlock` meant the picker hung in space with no rail above it, and the cap only
 * appeared once it cleared. The settled output is the same either way; what
 * differs is everything you watch on the way there.
 */
export function openTimeline(): void {
  if (openedTimeline) {
    return
  }

  openedTimeline = true

  scheduleClose()

  // A blank line first: the cap would otherwise sit directly under the command someone typed, and
  // nothing else separates what they asked for from what happened.
  writeOut(`\n${toText(<Text color={RAIL_COLOR}>{TOP_CAP}</Text>)}\n`)
}

/** The blank rail line between blocks. The first block needs none: the cap is already above it. */
export function writeOpener(): void {
  openTimeline()

  if (wroteFirstBlock) {
    writeOut(`${toText(glyph.bar)}\n`)
  }

  wroteFirstBlock = true
}

export function writeBlock(node: ReactNode): void {
  writeOpener()

  writeOut(`${toText(node)}\n`)
}

/**
 * A column of air at the right edge that nothing may write into.
 *
 * A block sized to exactly the terminal puts its last character in the terminal's last cell, and
 * the wrap then arrives a character earlier than the layout expected — the remainder lands on the
 * line below, indented back under the rail, where it reads as a new value rather than the rest of
 * the one above. Command output is where that looks worst, since it is full of lines within a
 * character or two of the width.
 *
 * Keeping a column back costs one character and makes the right edge the same everywhere.
 */
const MARGIN = 1

/** The columns a block may draw into, rail included. */
export const usable = (): number => Math.max(GUTTER_WIDTH + 1, columns() - MARGIN)

/** The columns a block has for its own content, once the rail has taken what it needs. */
export const contentColumns = (): number => usable() - GUTTER_WIDTH

/** Boxes share a width so they keep a rhythm down the timeline; content wraps rather than grows. */
export const boxWidth = (): number => Math.min(BOX_WIDTH, contentColumns())

/**
 * The shared measure, widened for something that cannot be broken — and never past the terminal.
 *
 * The rhythm is worth keeping and a block sized to its content is not, which is why `boxWidth` is
 * a constant. But a URL longer than the measure has to be cut to fit, and half a URL cannot be
 * copied out of a terminal. So the one thing that widens a block is a token that would otherwise
 * be broken, and only as far as the terminal allows: below that width it is cut either way, and
 * cutting it inside a box at least keeps the frame straight.
 */
export const measureFor = (needed: number): number =>
  Math.min(contentColumns(), Math.max(BOX_WIDTH, needed))
