import { RAIL_COLOR } from '../glyphs.js'
import { truncate } from '../truncate.js'
import { fit, padEnd, rule, width as measure, type Lines } from './lines.js'
import { codeSpans } from './spans.js'
import { paint, type Color } from './style.js'

/**
 * A box whose borders carry a title and a footer: the label in the top border, dim, and the
 * footer in the bottom one.
 *
 * Hung off the rail by default. It has no left edge of its own: `gutter({ box: true })` supplies
 * one and joins the bottom border to it. `closed` draws a left edge and a column of padding
 * either side, for a box that stands alone.
 */

type Corners = { topLeft: string; topRight: string; bottomLeft: string; bottomRight: string }

const ROUND: Corners = { topLeft: '╭', topRight: '╮', bottomLeft: '╰', bottomRight: '╯' }
const SQUARE: Corners = { topLeft: '┌', topRight: '┐', bottomLeft: '└', bottomRight: '┘' }

export type BoxOptions = {
  title?: string | undefined
  footer?: string | undefined
  /** Every column of the box, borders included. */
  width: number
  borderStyle?: 'round' | 'square' | undefined
  /** The borders. The title is left out on purpose: it renders dim, so it reads as a label. */
  color?: Color | undefined
  /**
   * Colors the title only. State belongs here rather than on `color`, because the frame's left
   * edge is the shared timeline rail — recoloring part of a continuous line reads as a glitch.
   */
  titleColor?: Color | undefined
  /** No right border: the content draws its own, as a table does to join its columns to it. */
  fullBleedX?: boolean | undefined
  closed?: boolean | undefined
}

/**
 * The columns a box of this width has for its content: everything but the right border.
 *
 * Exported so a caller that has to wrap text itself measures the same thing the box does.
 */
export const contentWidth = (width: number): number => width - 1

/** The columns a `closed` box of this width has for its content: both edges and both pads off. */
export const closedContentWidth = (width: number): number => width - 4

export function titledBox(content: readonly string[], options: BoxOptions): Lines {
  const {
    title,
    footer,
    width,
    borderStyle = 'round',
    color = RAIL_COLOR,
    titleColor,
    fullBleedX = false,
    closed = false,
  } = options
  const corners = borderStyle === 'round' ? ROUND : SQUARE
  const border = (text: string): string => paint(text, { color })
  const hasTitle = title !== undefined && title !== ''
  const hasFooter = footer !== undefined && footer !== ''

  const opening = closed ? border(hasTitle ? `${corners.topLeft}─ ` : corners.topLeft) : ''
  // Room for the title, a space and the corner. A wider title would push the corner off the edge.
  const fitted = hasTitle ? truncate(title, width - measure(opening) - 2) : ''
  const label = hasTitle
    ? `${codeSpans(fitted, titleColor === undefined ? { dim: true } : { color: titleColor })}${border(' ')}`
    : ''
  const top = `${opening}${label}`
  const topLine = `${top}${rule(width - measure(top) - 1, color)}${border(corners.topRight)}`

  const inner = closed ? closedContentWidth(width) : fullBleedX ? width : contentWidth(width)
  const body = fit(content, inner).map((line) => {
    if (closed) {
      return `${border('│')} ${padEnd(line, inner)} ${border('│')}`
    }

    return fullBleedX ? line : `${padEnd(line, inner)}${border('│')}`
  })

  const closing = closed ? border(corners.bottomLeft) : ''
  const tail = hasFooter
    ? `${border(' ')}${border(footer)}${border(` ${corners.bottomRight}`)}`
    : border(corners.bottomRight)
  const bottomLine = `${closing}${rule(width - measure(closing) - measure(tail), color)}${tail}`

  return [topLine, ...body, bottomLine]
}
