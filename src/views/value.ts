import { glyph } from '../glyphs.js'
import type { RawString } from '../printable.js'
import { contentWidth, titledBox } from '../render/box.js'
import { gutter } from '../render/gutter.js'
import { wrap, type Lines } from '../render/lines.js'
import { paint } from '../render/style.js'

/** A titled box holding one value: what a prompt collapses into, or a value found rather than asked. */
export function value(
  label: string,
  shown: string | RawString,
  info: string | undefined,
  width: number,
): Lines {
  return gutter(
    titledBox(wrap(paint(shown), contentWidth(width)), { title: label, footer: info, width }),
    { symbol: glyph.success, box: true },
  )
}

/**
 * What Ctrl-C leaves of a prompt: the abandoned answer struck through, and the run's ending.
 *
 * The frame stays gray — the glyph, title and message carry the state, as everywhere else.
 */
export function canceled(label: string, abandoned: string, width: number): Lines {
  return [
    ...gutter(
      titledBox(
        wrap(
          paint(abandoned === '' ? ' ' : abandoned, { dim: true, strikethrough: true }),
          contentWidth(width),
        ),
        { title: label, titleColor: 'red', width },
      ),
      { symbol: glyph.failure, box: true },
    ),
    ...gutter([paint('Canceled.', { color: 'red' })]),
  ]
}
