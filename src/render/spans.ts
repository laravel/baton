import { paint, type Color } from './style.js'
import { fit, type Lines } from './lines.js'
import { wrapProse } from '../wrap.js'

/** Capturing, so `split` keeps the matches. Mirrors `wrap.ts`'s atomic-token pattern. */
const CODE = /(`[^`]*`)/

/**
 * The one piece of markup the timeline has: a backtick pair renders cyan, backticks included.
 *
 * It already means "this is a name, a path or a command" everywhere — in prose, in a callout, in
 * a success line — so the same spans are read wherever someone is shown a string they might type
 * back. `wrap.ts` treats the pair as one unbreakable token for the same reason.
 *
 * `color` and `dim` style the text *around* the spans, so a name stays at full strength inside a
 * dim box title. Inside colored text the span takes the reader's own foreground instead of cyan:
 * cyan set in a green success line or a red title reads as two colors fighting, not as a name.
 */
export const codeSpans = (
  text: string,
  options: { color?: Color | undefined; dim?: boolean | undefined } = {},
): string =>
  text
    .split(CODE)
    .map((part) =>
      CODE.test(part)
        ? paint(part, options.color === undefined ? { color: 'cyan' } : {})
        : paint(part, { color: options.color, dim: options.dim }),
    )
    .join('')

/**
 * Text broken for reading: wrapped on tokens rather than characters, so a URL or a command in
 * backticks lands whole on a line of its own instead of being cut, with backticks cyan.
 *
 * `measure` is where it breaks; `columns` is the room it actually has, which a token longer than
 * the measure is broken to as a last resort.
 */
export function prose(
  text: string,
  measure: number,
  options: { color?: Color | undefined; columns?: number | undefined } = {},
): Lines {
  // An empty paragraph takes no row, as it never has on the timeline.
  const lines = wrapProse(text, measure)
    .filter((line) => line !== '')
    .map((line) => codeSpans(line, { color: options.color }))

  return options.columns === undefined ? lines : fit(lines, options.columns)
}
