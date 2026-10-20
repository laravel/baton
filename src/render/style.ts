import ansis from 'ansis'
import { printable, RawString } from '../printable.js'

/**
 * Color and weight for a piece of text, and the one door every string from outside passes through
 * on its way to the screen.
 *
 * `paint` cleans what it is given before styling it: an API value, a log line or a name can carry
 * escape sequences a terminal would obey, and this is where they stop. A `RawString` is text the
 * CLI built itself and is let through as is. Build every visible string with `paint`, and nothing
 * from outside reaches the terminal uncleaned.
 */

export type Color =
  | 'black'
  | 'red'
  | 'green'
  | 'yellow'
  | 'blue'
  | 'magenta'
  | 'cyan'
  | 'white'
  | 'gray'

export type Style = {
  color?: Color | undefined
  background?: Color | undefined
  bold?: boolean | undefined
  dim?: boolean | undefined
  italic?: boolean | undefined
  underline?: boolean | undefined
  inverse?: boolean | undefined
  strikethrough?: boolean | undefined
}

const BACKGROUND = {
  black: 'bgBlack',
  red: 'bgRed',
  green: 'bgGreen',
  yellow: 'bgYellow',
  blue: 'bgBlue',
  magenta: 'bgMagenta',
  cyan: 'bgCyan',
  white: 'bgWhite',
  gray: 'bgGray',
} as const

export function paint(text: string | RawString, style: Style = {}): string {
  const shown = text instanceof RawString ? text.value : printable(text)

  // Nothing to style, and an empty pair of codes is still bytes on every line of a frame.
  if (shown === '') {
    return ''
  }

  let styled = ansis

  if (style.color !== undefined) {
    styled = styled[style.color]
  }

  if (style.background !== undefined) {
    styled = styled[BACKGROUND[style.background]]
  }

  if (style.bold === true) {
    styled = styled.bold
  }

  if (style.dim === true) {
    styled = styled.dim
  }

  if (style.italic === true) {
    styled = styled.italic
  }

  if (style.underline === true) {
    styled = styled.underline
  }

  if (style.inverse === true) {
    styled = styled.inverse
  }

  if (style.strikethrough === true) {
    styled = styled.strikethrough
  }

  return styled === ansis ? shown : styled(shown)
}

/** Shorthands for the styles the timeline uses most. Each cleans its text, as `paint` does. */
export const dim = (text: string | RawString): string => paint(text, { dim: true })
export const cyan = (text: string | RawString): string => paint(text, { color: 'cyan' })
export const gray = (text: string | RawString): string => paint(text, { color: 'gray' })
