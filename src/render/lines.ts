import stringWidth from 'string-width'
import wrapAnsi from 'wrap-ansi'
import { paint, type Color } from './style.js'

/**
 * A block is a list of lines, each already styled and never holding a newline. Everything on the
 * timeline is built by stacking and joining these, so a view is a function from its state and a
 * width to `Lines`, and testing one is comparing strings.
 */
export type Lines = string[]

/** Display columns, escape codes not counted and wide characters counted twice. */
export const width = (line: string): number => stringWidth(line)

/** The widest line. */
export const widest = (lines: readonly string[]): number =>
  Math.max(0, ...lines.map((line) => width(line)))

/** Padded with spaces to `columns`. Never cut: a line already wider stays as it is. */
export const padEnd = (line: string, columns: number): string =>
  line + ' '.repeat(Math.max(0, columns - width(line)))

/**
 * Broken to `columns`, at spaces where it can be and through a word where it must, styles carried
 * across each break. Explicit newlines are kept.
 *
 * For text whose spacing matters — command output, a value from an API — rather than prose, which
 * `wrapProse` breaks on whole tokens so a URL survives.
 */
export const wrap = (text: string, columns: number): Lines =>
  wrapAnsi(text, Math.max(1, columns), { trim: false, hard: true }).split('\n')

/** Every line wrapped to `columns`, for a block that has to fit a column it did not size for. */
export const fit = (lines: readonly string[], columns: number): Lines =>
  lines.flatMap((line) => (width(line) <= columns ? [line] : wrap(line, columns)))

/** A horizontal line `columns` wide. */
export const rule = (columns: number, color: Color = 'gray'): string =>
  paint('─'.repeat(Math.max(0, columns)), { color })

/**
 * Blocks side by side, top-aligned, each padded to its width so the next starts in its own
 * column. The last is left unpadded, so nothing trails the line.
 */
export function beside(...columns: { lines: readonly string[]; width: number }[]): Lines {
  const height = Math.max(0, ...columns.map((column) => column.lines.length))

  return Array.from({ length: height }, (_, row) =>
    columns
      .map((column, index) => {
        const line = column.lines[row] ?? ''

        return index === columns.length - 1 ? line : padEnd(line, column.width)
      })
      .join(''),
  )
}

/** Blocks one above another with `gap` blank lines between, the way a column of parts is spaced. */
export const stack = (blocks: readonly (readonly string[])[], gap = 0): Lines =>
  blocks.flatMap((block, index) => [
    ...block,
    ...(index === blocks.length - 1 ? [] : Array.from({ length: gap }, () => '')),
  ])
