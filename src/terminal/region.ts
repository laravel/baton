import { width } from '../render/lines.js'
import { writeOut } from '../streams.js'

/**
 * The few lines at the bottom of the screen that a live view redraws: a spinner, a prompt.
 *
 * Everything above it is scrollback and never touched again. A frame is drawn by moving back to
 * the region's first line, erasing to the end of the screen and writing the new frame, all inside
 * one synchronized update so the terminal shows the result rather than the steps.
 *
 * How many rows the last frame took is worked out from its lines and the terminal's width *now*,
 * not when it was drawn: a terminal reflows its screen when it is resized, so a frame that fit
 * on one row each can take two after the window narrows, and erasing the old count would leave
 * the top of it behind.
 */

const BEGIN_SYNC = '\u001B[?2026h'
const END_SYNC = '\u001B[?2026l'
const ERASE_DOWN = '\u001B[J'

const up = (rows: number): string => (rows > 0 ? `\u001B[${rows}A` : '')

export class Region {
  /** What is on screen, the blank row under the frame included. */
  private drawn: readonly string[] = []

  /** The frame as it was handed over, which is what a redraw starts from. */
  private frame: readonly string[] = []

  constructor(
    private readonly columns: () => number,
    private readonly rows: () => number,
  ) {}

  /** The rows a frame takes on screen, wrapped lines counted for each row they fill. */
  private height(lines: readonly string[]): number {
    const columns = Math.max(1, this.columns())

    return lines.reduce((total, line) => total + Math.max(1, Math.ceil(width(line) / columns)), 0)
  }

  /** Back to where the region starts, with everything from there down erased. */
  private rewind(): string {
    if (this.drawn.length === 0) {
      return ''
    }

    return `\r${up(this.height(this.drawn) - 1)}${ERASE_DOWN}`
  }

  /**
   * A frame taller than the terminal cannot be erased once its top has scrolled away, and every
   * redraw would then leave a copy behind. So only as much as fits is drawn, from the bottom,
   * where the cursor and the latest state are.
   */
  private clip(lines: readonly string[]): readonly string[] {
    const room = Math.max(1, this.rows() - 1)
    let kept = lines.length

    while (kept > 1 && this.height(lines.slice(lines.length - kept)) > room) {
      kept -= 1
    }

    return lines.slice(lines.length - kept)
  }

  /**
   * A blank row goes under the frame while there is room for it. A static block ends with a
   * newline, which leaves the cursor on an empty row beneath it; without one here, a live frame
   * would sit a row lower, flush against the bottom of the window. A frame that fills the screen
   * goes without, so a full-screen view keeps its top row.
   */
  draw(lines: readonly string[]): void {
    // `height` counts one row per line, so a stray line break would leave rows behind on each redraw.
    const clipped = this.clip(lines.flatMap((line) => line.split('\n')))
    const shown = this.height(clipped) < Math.max(1, this.rows() - 1) ? [...clipped, ''] : clipped

    writeOut(`${BEGIN_SYNC}${this.rewind()}${shown.join('\n')}${END_SYNC}`)
    this.drawn = shown
    this.frame = lines
  }

  /** Takes the frame off the screen, leaving the cursor where it started. */
  clear(): void {
    if (this.drawn.length === 0) {
      return
    }

    writeOut(`${BEGIN_SYNC}${this.rewind()}${END_SYNC}`)
    this.drawn = []
    this.frame = []
  }

  /**
   * Writes `text` to the scrollback above the region and draws the frame again beneath it, so a
   * line said while a spinner runs lands above the spinner rather than through it.
   */
  above(text: string): void {
    const frame = this.frame

    this.clear()
    writeOut(text)

    if (frame.length > 0) {
      this.draw(frame)
    }
  }
}
