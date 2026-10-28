import { glyph } from '../../glyphs.js'
import { titledBox } from '../../render/box.js'
import { gutter } from '../../render/gutter.js'
import type { Lines } from '../../render/lines.js'
import { paint } from '../../render/style.js'

/**
 * What every prompt looks like around its own content: the rail line above, the box with the label
 * in its top border, and the hint or the error beneath.
 *
 * The rail line is part of the frame so taking the prompt off the screen takes it too. The hint
 * and error sit in a gutter of their own below the box, not inside it, or the `├` joint would pin
 * itself to the message instead of the box's bottom border.
 */
export function promptFrame(options: {
  label: string
  body: Lines
  width: number
  error?: string | undefined
  hint?: string | undefined
  footer?: string | undefined
  /** A table draws its own right border, to join its columns to it. */
  fullBleedX?: boolean | undefined
}): Lines {
  const { label, body, width, error = '', hint = '', footer, fullBleedX } = options
  const failed = error !== ''

  return [
    glyph.bar,
    ...gutter(
      titledBox(body, {
        title: label,
        footer,
        width,
        fullBleedX,
        ...(failed ? { titleColor: 'yellow' as const } : {}),
      }),
      { symbol: failed ? glyph.warning : glyph.pending, box: true },
    ),
    ...(failed ? gutter([paint(error, { color: 'yellow' })]) : []),
    ...(!failed && hint !== '' ? gutter([paint(hint, { dim: true })]) : []),
  ]
}
