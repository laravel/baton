import { glyph } from '../glyphs.js'
import { gutter } from '../render/gutter.js'
import { stack, wrap, type Lines } from '../render/lines.js'
import { paint } from '../render/style.js'

/**
 * Label/value pairs down the timeline.
 *
 * A value may be a string, a list of strings, or items with a suffix — the suffix renders dim
 * after the value, which is how ids trail their names.
 *
 * Wrapped at characters rather than as prose: a value is often machine text — command output, a
 * connection string, a stack trace — where the spacing is part of what is being shown, and
 * `wrapProse` would reflow a migration listing into a paragraph. It does need a width, or the
 * value runs to the terminal's last cell and the remainder reads as a new value on the line below.
 */

/** One item of a list value, with dim text after it when there is any: a name and its id. */
export type DetailItem = string | { value: string; suffix?: string | undefined }

export type DetailEntry = {
  label: string
  /** `null`, a blank string or an empty list is drawn as a dim dash. */
  value: string | null | readonly DetailItem[]
  /** Dim text after a single value, the way an id trails a name. */
  suffix?: string | undefined
}

const EM_DASH = '—'

/** Every value as a list of items, so one loop draws a single value and a list alike. */
function itemsOf({ value, suffix }: DetailEntry): { value: string; suffix?: string | undefined }[] {
  if (value === null || (typeof value === 'string' && value.trim() === '')) {
    return []
  }

  if (typeof value === 'string') {
    return [{ value, suffix }]
  }

  return value.map((item) => (typeof item === 'string' ? { value: item } : item))
}

function valueLines(entry: DetailEntry, width: number): Lines {
  const items = itemsOf(entry)

  // Dim, not green: green is the color of a value and this is the absence of one.
  if (items.length === 0) {
    return [paint(EM_DASH, { dim: true })]
  }

  return items.flatMap((item) =>
    wrap(
      `${paint(item.value, { color: 'green' })}${item.suffix ? paint(` ${item.suffix}`, { color: 'green', dim: true }) : ''}`,
      width,
    ),
  )
}

export function details(entries: readonly DetailEntry[], width: number): Lines {
  return gutter(
    stack(
      entries.map((entry) => [
        ...wrap(paint(entry.label, { dim: true }), width),
        ...valueLines(entry, width),
      ]),
      1,
    ),
    { symbol: glyph.dot },
  )
}
