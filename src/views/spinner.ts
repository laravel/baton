import { glyph, RAIL_COLOR } from '../glyphs.js'
import { gutter } from '../render/gutter.js'
import { rule, wrap, type Lines } from '../render/lines.js'
import { codeSpans } from '../render/spans.js'
import { paint } from '../render/style.js'
import type { TaskMessage, TaskMessageType, TaskSnapshot } from '../task-log.js'
import { truncate } from '../truncate.js'

export const FRAMES = ['⠂', '⠒', '⠐', '⠰', '⠠', '⠤', '⠄', '⠆']

export const INTERVAL = 80

const frameGlyph = (frame: number): string =>
  paint(FRAMES[frame % FRAMES.length] ?? '', { color: 'cyan' })

/**
 * A label and the work it stands for, with a frame of the spinner. The rail line above is part of
 * the frame, so taking the spinner off the screen takes it too.
 */
export function spinnerFrame(label: string, frame: number, columns: number): Lines {
  return [glyph.bar, ...gutter(wrap(codeSpans(label), columns - 3), { symbol: frameGlyph(frame) })]
}

/** A label already ending in punctuation reads as finished, so leave it be. */
const ELLIPSIS = ['', '.', '..', '...']
const FRAMES_PER_ELLIPSIS = 10

/** A message's glyph sits in the content column and its text one space after. */
const MESSAGE_INDENT = 2

const MESSAGE_GLYPH: Record<TaskMessageType, string> = {
  success: glyph.success,
  warning: glyph.warning,
  error: glyph.failure,
}

export const taskMessages = (messages: readonly TaskMessage[], width: number): Lines =>
  messages.map(
    (message) =>
      `${MESSAGE_GLYPH[message.type]}${paint(` ${truncate(message.message, width - MESSAGE_INDENT)}`)}`,
  )

/**
 * A long-running job reporting on itself: a spinner and label, what it is doing right now, the
 * things it wants remembered, then a rule and a window onto its own output.
 *
 * A blank line stands in for the rule until there is output, so the rule's arrival shifts nothing.
 * The window grows a line at a time as output arrives, and a blank line of output takes no row.
 */
export function taskFrame(options: {
  label: string
  snapshot: TaskSnapshot
  frame: number
  limit: number
  width: number
  columns: number
}): Lines {
  const { label, snapshot, frame, limit, width, columns } = options
  const { status, messages, lines } = snapshot

  const ellipsis = /[.!]$/.test(label)
    ? ''
    : (ELLIPSIS[Math.floor(frame / FRAMES_PER_ELLIPSIS) % ELLIPSIS.length] ?? '')

  const hasOutput = messages.length > 0 || lines.length > 0
  const inner = columns - 3

  return [
    glyph.bar,
    ...gutter(
      [
        ...wrap(`${codeSpans(truncate(label, width))}${paint(ellipsis, { dim: true })}`, inner),
        ...(status === '' ? [] : [paint(truncate(status, width - MESSAGE_INDENT), { dim: true })]),
        ...taskMessages(messages, width),
        hasOutput ? rule(inner, RAIL_COLOR) : '',
        ...lines
          .slice(0, limit)
          .map((line) => truncate(line, width))
          .filter((line) => line !== '')
          .map((line) => paint(line, { dim: true })),
      ],
      { symbol: frameGlyph(frame) },
    ),
  ]
}

/** What a finished task leaves behind: the label and everything it asked to be remembered. */
export const taskSummary = (
  label: string,
  messages: readonly TaskMessage[],
  width: number,
): Lines => gutter([paint(label), ...taskMessages(messages, width)], { symbol: glyph.dot })
