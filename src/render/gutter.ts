import { glyph, RAIL_COLOR } from '../glyphs.js'
import { paint } from './style.js'
import type { Lines } from './lines.js'

/**
 * The timeline's left edge: a glyph in the rail's first row and the rail running on beneath it,
 * so every block reads as one unbroken line.
 *
 * A boxed block passes `box`. The box drops its own left border and uses the rail instead, joined
 * at the bottom by `├──` into the box's bottom border: one line, not two parallel ones.
 */

export type GutterOptions = {
  symbol?: string | undefined
  box?: boolean | undefined
  /** No padding after the rail, for a block that paints its own left edge, like the intro. */
  flush?: boolean | undefined
}

/** The columns the gutter takes from a line, whichever kind it is. */
export const GUTTER_WIDTH = 3

export function gutter(content: readonly string[], options: GutterOptions = {}): Lines {
  const { symbol = glyph.bar, box = false, flush = false } = options
  const height = Math.max(content.length, box ? 2 : 1)
  const rail = paint('│', { color: RAIL_COLOR })

  return Array.from({ length: height }, (_, row) => {
    const last = row === height - 1
    const edge = row === 0 ? symbol : box && last ? paint('├', { color: RAIL_COLOR }) : rail

    if (box) {
      return `${edge}${last ? paint('──', { color: RAIL_COLOR }) : '  '}${content[row] ?? ''}`
    }

    return `${edge}${flush ? '' : '  '}${content[row] ?? ''}`
  })
}
