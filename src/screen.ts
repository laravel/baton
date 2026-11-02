import { RAIL_COLOR } from './glyphs.js'
import type { Lines } from './render/lines.js'
import { paint } from './render/style.js'
import { columns, writeAbove } from './terminal/live.js'
import { writeOut } from './streams.js'

/**
 * The timeline: where every block a command says lands, and the widths blocks are drawn at.
 *
 * The only place human output reaches the scrollback. A live view may be drawing at the bottom of
 * the screen, so a block is written above it rather than through it. JSON runs never reach here;
 * a CLI hands them the no-op surface in `headless.ts`.
 */

export { columns }

export const BOX_WIDTH = 64

const TOP_CAP = '╭'
const BOTTOM_CAP = '╰'

export const GUTTER_WIDTH = 3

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
    writeOut(`${paint(BOTTOM_CAP, { color: RAIL_COLOR })}\n\n`)
  })
}

/**
 * The timeline as if nothing had drawn yet, for `@laravel/baton/testing` to render one command after
 * another in a single process. No exit hook is left behind to stamp a cap on the test runner.
 */
export function resetScreen(): void {
  openedTimeline = false
  wroteFirstBlock = false
  closeScheduled = true
}

/**
 * The cap, written once by whatever draws first.
 *
 * A live view has to open the timeline too, not just a static block. A command can open with a
 * spinner and a picker before anything else draws — choosing an account, say — so leaving this to
 * the first `writeBlock` meant the picker hung in space with no rail above it, and the cap only
 * appeared once it cleared.
 */
export function openTimeline(): void {
  if (openedTimeline) {
    return
  }

  openedTimeline = true

  scheduleClose()

  // A blank line first: the cap would otherwise sit directly under the command someone typed, and
  // nothing else separates what they asked for from what happened.
  writeAbove(`\n${paint(TOP_CAP, { color: RAIL_COLOR })}\n`)
}

/** Writes a block to the timeline, with the rail line that separates it from the one before. */
export function writeBlock(lines: Lines): void {
  openTimeline()

  // The first block needs no separator: the cap is already above it.
  const opener = wroteFirstBlock ? `${paint('│', { color: RAIL_COLOR })}\n` : ''

  wroteFirstBlock = true
  writeAbove(`${opener}${lines.join('\n')}\n`)
}

/** Writes lines onto the end of the last block, with no separator. */
export function extendBlock(lines: Lines): void {
  openTimeline()

  wroteFirstBlock = true
  writeAbove(`${lines.join('\n')}\n`)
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

/** The columns a block may draw into, rail included, on a terminal this wide. */
export const usableAt = (terminal: number): number => Math.max(GUTTER_WIDTH + 1, terminal - MARGIN)

/** The columns a block has for its own content once the rail has taken its share. */
export const contentColumnsAt = (terminal: number): number => usableAt(terminal) - GUTTER_WIDTH

/** Boxes share a width so they keep a rhythm down the timeline; content wraps rather than grows. */
export const boxWidthAt = (terminal: number): number =>
  Math.min(BOX_WIDTH, contentColumnsAt(terminal))

/** `usableAt` the terminal's width now. */
export const usable = (): number => usableAt(columns())

/** `contentColumnsAt` the terminal's width now. */
export const contentColumns = (): number => contentColumnsAt(columns())

/** `boxWidthAt` the terminal's width now. */
export const boxWidth = (): number => boxWidthAt(columns())

/**
 * The shared measure, widened for something that cannot be broken — and never past the terminal.
 *
 * The rhythm is worth keeping and a block sized to its content is not, which is why `boxWidth` is
 * a constant. But a URL longer than the measure has to be cut to fit, and half a URL cannot be
 * copied. So the one thing that widens a block is a token that would otherwise be broken, and only
 * as far as the terminal allows: below that width it is cut either way, and cutting it inside a
 * box at least keeps the frame straight.
 */
export const measureFor = (needed: number): number =>
  Math.min(contentColumns(), Math.max(BOX_WIDTH, needed))
