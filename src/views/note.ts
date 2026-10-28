import { glyph } from '../glyphs.js'
import { gutter } from '../render/gutter.js'
import type { Lines } from '../render/lines.js'
import { prose } from '../render/spans.js'
import { paint, type Color } from '../render/style.js'

/**
 * A status block: a glyph in the rail, the message beside it.
 *
 * The message wraps to a measure rather than to the terminal, the same width every box takes, so
 * a paragraph on a wide terminal stays readable instead of running the whole screen — and a run
 * reads as one column of text whether it is drawing notes or boxes.
 */

export type NoteType = 'success' | 'info' | 'warning' | 'error'

const NOTES: Record<NoteType, { symbol: string; color: Color | undefined }> = {
  // No color on the text: `info` carries instructions — "add this to your ~/.zshrc" — and prose
  // belongs in the reader's own foreground. Green is for values, and it was making `info` and
  // `success` read as the same kind of thing.
  info: { symbol: glyph.dot, color: undefined },
  success: { symbol: glyph.success, color: 'green' },
  warning: { symbol: glyph.warning, color: 'yellow' },
  error: { symbol: glyph.failure, color: 'red' },
}

/** `measure` is where the message breaks; `columns` is the whole line, rail included. */
export function note(message: string, type: NoteType, measure: number, columns: number): Lines {
  const { symbol, color } = NOTES[type]

  return gutter(prose(message, measure, { color, columns: columns - 3 }), { symbol })
}

/**
 * The line that opens a command.
 *
 * Not a note: those are a status glyph in the rail with a message beside it, and this is a header,
 * drawn as a filled block the width of its own title.
 *
 * `▐` in place of the rail glyph — a right half block, so it fills from the cell's midpoint, which
 * is exactly where `│` draws its line. The rail therefore continues into the block rather than
 * stopping at it, and the fill that follows is flush against it with no seam.
 *
 * Two spaces before the title, so it sits in the same column as every other label on the timeline.
 */
export function intro(message: string): Lines {
  return gutter([paint(`  ${message} `, { bold: true, background: 'cyan', color: 'black' })], {
    symbol: paint('▐', { color: 'cyan' }),
    flush: true,
  })
}
