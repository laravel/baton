import { paint, type Color } from './render/style.js'

/** The rail, its connectors and the box borders all share this, so they read as one line. */
export const RAIL_COLOR: Color = 'gray'

/** Styled strings, not a character table plus a color table — a glyph is only ever both together. */
export const glyph = {
  dot: paint('•', { color: 'cyan' }),
  /**
   * A prompt waiting on an answer. Shape carries the state, not color: yellow already means a
   * validation error and a warning, and a question nobody has answered yet is neither. Cyan is
   * what active means, so only the glyph changes — `•` is a note, `◆` is a question, `✔` the
   * answer.
   */
  pending: paint('◆', { color: 'cyan' }),
  success: paint('✔', { color: 'green' }),
  failure: paint('✘', { color: 'red' }),
  warning: paint('▲', { color: 'yellow' }),
  /** Something that never happened — a step canceled or skipped — present so the sequence is whole. */
  idle: paint('•', { dim: true }),
  bar: paint('│', { color: RAIL_COLOR }),
  prompt: paint('>', { color: 'cyan' }),
}
