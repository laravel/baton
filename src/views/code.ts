import { glyph, RAIL_COLOR } from '../glyphs.js'
import { canHighlight, highlight } from '../highlight.js'
import { printable, raw } from '../printable.js'
import { titledBox } from '../render/box.js'
import { gutter } from '../render/gutter.js'
import { rule, width as measure, type Lines } from '../render/lines.js'
import { codeSpans } from '../render/spans.js'
import { paint } from '../render/style.js'
import { wrapLines } from '../wrap.js'

/**
 * Code, or what running it produced.
 *
 * The source is wrapped and handed straight to the highlighter, which needs no opening tag to
 * recognize the language.
 */

export type CodeBlockState = 'success' | 'failure' | 'idle'

const STATE_GLYPH: Record<CodeBlockState, string> = {
  success: glyph.success,
  failure: glyph.failure,
  idle: glyph.idle,
}

const OUTPUT = new Set(['output', 'result'])

/** The box's padding and right border. */
export const CHROME = 2

export function codeBlock(options: {
  code: string
  /**
   * `output` (the default) and `result` are what running something produced. Anything else is
   * code, titled Code, and colored when that language has been registered — so a forgotten
   * registration costs the colors, never what the box says it holds.
   */
  language?: string | undefined
  /** Output's title, when `Result` does not say whose it is. */
  title?: string | undefined
  /** Output's gutter glyph: `idle` for a step that never ran, so it reads as absent, not as news. */
  state?: CodeBlockState | undefined
  footer?: string | undefined
  /** Drawn dim in place of the body when there is nothing to show. Absent, the box has no body. */
  empty?: string | undefined
  width: number
}): Lines {
  const { code, language = 'output', title, state = 'success', footer, empty, width } = options
  const isCode = !OUTPUT.has(language)

  // Wrapped before highlighting, or the escape sequences would be counted as width. Cleaned here,
  // since the highlighted lines carry escapes of our own.
  const source = printable(code).trim()
  const wrapped = wrapLines(source, width - CHROME)
    .map((line) => line.text)
    .join('\n')

  const rendered = isCode && canHighlight(language) ? highlight(wrapped, language) : wrapped
  // Nothing to show is `empty` or no body at all, never one blank line.
  const lines = source === '' ? [] : rendered.split('\n')
  const body =
    lines.length === 0 && empty !== undefined
      ? [paint(raw(empty), { dim: true })]
      : lines.map((line) => paint(raw(line)))

  return gutter(titledBox(body, { title: isCode ? 'Code' : (title ?? 'Result'), footer, width }), {
    symbol: isCode ? glyph.prompt : STATE_GLYPH[state],
    box: true,
  })
}

const INDENT = '   '

/**
 * Something to copy out of the terminal and paste somewhere else: a command, a line for a dotfile.
 *
 * No rail and no side borders beside the text, since a selection across lines picks up whatever
 * sits left of them — a `│` pasted into a shell is a pipe. The rules above and below keep it
 * reading as one of the timeline's boxes, and the bottom one rejoins the rail.
 *
 * Never wrapped either: a wrapped line copies out as two. The terminal soft-wraps a long line,
 * which copies back as one.
 */
export function copyable(code: string, title: string | undefined, width: number): Lines {
  const lines = printable(code).trim().split('\n')
  const hasTitle = title !== undefined && title !== ''
  const head = `${glyph.dot}${INDENT.slice(1)}${hasTitle ? `${codeSpans(title, { dim: true })} ` : ''}`

  return [
    `${head}${rule(INDENT.length + width - measure(head))}`,
    ...lines.map((line) => paint(`${INDENT}${line}`, { color: 'cyan' })),
    `${paint('├', { color: RAIL_COLOR })}${rule(INDENT.length + width - 1)}`,
  ]
}
