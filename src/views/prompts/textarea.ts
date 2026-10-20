import type { Edit, EditKey } from '../../edit.js'
import { edit } from '../../edit.js'
import { ctrl, graphemes, keystrokes } from '../../keys.js'
import type { Prompt } from '../../prompt.js'
import { contentWidth } from '../../render/box.js'
import { wrap } from '../../render/lines.js'
import { paint } from '../../render/style.js'
import { boxWidthAt } from '../../screen.js'
import { thumbRow, windowFor } from '../../scroll.js'
import type { Key } from '../../terminal/keypress.js'
import type { RequiredOption } from '../../validate.js'
import { blankText, validator } from '../../validate.js'
import { rowAt, wrapLines } from '../../wrap.js'
import { promptFrame } from './frame.js'
import { optionRow } from './options.js'

/** Enter starts a new line, so Ctrl-D is what submits. */

export type TextareaOptions = {
  label: string
  placeholder?: string | undefined
  defaultValue?: string | undefined
  hint?: string | undefined
  required?: RequiredOption | undefined
  validate?: ((value: string) => string | undefined) | undefined
  transform?: ((value: string) => string) | undefined
  /** Visible lines. The box keeps this height whatever has been typed. */
  rows?: number | undefined
  /** The box's width. Defaults to the shared box width for the terminal. */
  width?: number | undefined
}

/** The box's padding and right border. */
const CHROME = 2

export type TextareaState = Edit & { firstVisible: number; error: string; validated: boolean }

/** One visual line, with the cursor drawn as an inverse block when it sits on this one. */
function line(text: string, cursor: number | null): string {
  if (cursor === null) {
    return paint(text)
  }

  const characters = graphemes(text)

  return [
    paint(characters.slice(0, cursor).join('')),
    paint(characters[cursor] ?? ' ', { inverse: true }),
    paint(characters.slice(cursor + 1).join('')),
  ].join('')
}

export function textarea(options: TextareaOptions): Prompt<TextareaState, string> {
  const {
    label,
    placeholder = '',
    defaultValue = '',
    hint = '',
    required = false,
    validate,
    transform,
    rows = 5,
  } = options

  const check = validator({ required, blank: blankText, validate, transform })

  /**
   * Narrower once the scrollbar takes a column. Narrowing only ever adds lines, so a value that
   * scrolls at full width still scrolls once rewrapped, and one that fits never needs the bar.
   */
  const linesFor = (candidate: string, width: number): ReturnType<typeof wrapLines> => {
    const lines = wrapLines(candidate, width - CHROME)

    return lines.length > rows ? wrapLines(candidate, width - CHROME - 1) : lines
  }

  /** Moves a row at a time, keeping the column where it can. */
  const move = (current: TextareaState, delta: number, width: number): Edit => {
    const lines = linesFor(current.value, width)
    const row = rowAt(lines, current.cursor)
    const target = row + delta

    if (target < 0) {
      return { value: current.value, cursor: 0 }
    }

    if (target >= lines.length) {
      return { value: current.value, cursor: graphemes(current.value).length }
    }

    const column = current.cursor - (lines[row]?.start ?? 0)
    const destination = lines[target]

    if (destination === undefined) {
      return current
    }

    return {
      value: current.value,
      cursor: destination.start + Math.min(column, graphemes(destination.text).length),
    }
  }

  const settle = (current: TextareaState, next: Edit, width: number): TextareaState => {
    const row = rowAt(linesFor(next.value, width), next.cursor)

    return {
      ...current,
      ...next,
      ...windowFor(row, current.firstVisible, rows),
      error: current.validated ? check(next.value) : current.error,
    }
  }

  const reduce = (
    current: TextareaState,
    input: string,
    key: Key,
    width: number,
    done: (value: string) => void,
  ): TextareaState => {
    if (ctrl(input, key, 'd')) {
      const failure = check(current.value)

      if (failure !== '') {
        return { ...current, error: failure, validated: true }
      }

      done(transform ? transform(current.value) : current.value)

      return current
    }

    // Enter is a newline here, which is why submitting needs a key of its own.
    if (key.return || input === '\r' || input === '\n') {
      const characters = graphemes(current.value)

      return settle(
        current,
        {
          value: `${characters.slice(0, current.cursor).join('')}\n${characters.slice(current.cursor).join('')}`,
          cursor: current.cursor + 1,
        },
        width,
      )
    }

    if (key.upArrow || ctrl(input, key, 'p')) {
      return settle(current, move(current, -1, width), width)
    }

    if (key.downArrow || ctrl(input, key, 'n')) {
      return settle(current, move(current, 1, width), width)
    }

    const edited = edit(current, input, key as EditKey)

    return edited === null ? current : settle(current, edited, width)
  }

  // Keystrokes need the box's width to wrap, which only `render` is told; the last one drawn is
  // the one the person is typing into.
  let width = options.width ?? boxWidthAt(80)

  return {
    label,
    /**
     * The cursor opens at the start, not the end of the value.
     *
     * The viewport opens at the top, so a default long enough to scroll put the cursor on a row
     * nobody could see — and the first arrow key scrolled the whole box to catch up with it, which
     * reads as the field jumping the moment you touch it. Starting at the start is also what a
     * pre-filled field is for: the value is there to be read and edited, and the top is where you
     * read from.
     */
    state: { value: defaultValue, cursor: 0, firstVisible: 0, error: '', validated: false },
    keypress: (current, input, key, done) =>
      keystrokes(input, key).reduce(
        (next, keystroke) => reduce(next, keystroke, key, width, done),
        current,
      ),
    render: ({ value, cursor, firstVisible, error }, columns) => {
      width = options.width ?? boxWidthAt(columns)

      const lines = linesFor(value, width)
      const thumb = thumbRow(lines.length, rows, firstVisible)
      const row = rowAt(lines, cursor)
      const visible = lines.slice(firstVisible, firstVisible + rows)

      // Always `rows` tall, so the box does not grow as it is typed into.
      const body = Array.from({ length: rows }, (_, index) => {
        const shown = visible[index]
        const isCursorRow = firstVisible + index === row
        const content =
          value === '' && index === 0
            ? `${paint(graphemes(placeholder)[0] ?? ' ', { dim: true, inverse: true })}${paint(graphemes(placeholder).slice(1).join(''), { dim: true })}`
            : line(
                shown?.text ?? '',
                shown !== undefined && isCursorRow ? cursor - shown.start : null,
              )

        // A row is one line tall, so whatever would wrap past its room is cut off — the cursor
        // block after a line that already fills the row included.
        const room = contentWidth(width) - 1 - (thumb >= 0 ? 1 : 0)

        return optionRow(wrap(content, room)[0] ?? '', index, thumb, width)
      })

      return promptFrame({ label, body, width, error, hint, footer: 'Ctrl+D to submit' })
    },
    canceled: (state) => state.value,
  }
}
