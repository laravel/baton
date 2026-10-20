import stringWidth from 'string-width'
import type { Edit, EditKey } from '../../edit.js'
import { edit } from '../../edit.js'
import { graphemes, keystrokes } from '../../keys.js'
import type { Prompt } from '../../prompt.js'
import { contentWidth } from '../../render/box.js'
import { padEnd, width as measure } from '../../render/lines.js'
import { paint } from '../../render/style.js'
import { boxWidthAt } from '../../screen.js'
import type { Key } from '../../terminal/keypress.js'
import type { RequiredOption } from '../../validate.js'
import { blankText, validator } from '../../validate.js'
import { promptFrame } from './frame.js'

/** The label in the box's top border, the value inside, the hint or error below. */

export type TextInputOptions = {
  label: string
  /** Renders every grapheme as this character. The placeholder is never masked. */
  mask?: string | undefined
  placeholder?: string | undefined
  defaultValue?: string | undefined
  hint?: string | undefined
  /** Dim text right before the value, never part of it: the `https://` of a URL's host. */
  prefix?: string | undefined
  /**
   * Dim text right after the value, never part of it: the `@example.com` of an address whose
   * domain was already chosen, or the zone of a subdomain.
   */
  suffix?: string | undefined
  required?: RequiredOption | undefined
  /** Returns an error message, or undefined when the value is fine. */
  validate?: ((value: string) => string | undefined) | undefined
  transform?: ((value: string) => string) | undefined
  /**
   * Claims a key before the editing keys see it, so a variant can add its own. Return the new
   * value and cursor, or null to let the normal handling run.
   */
  onKey?: ((current: Edit, input: string, key: Key) => Edit | null) | undefined
  /** Right-aligned on the value row, given the current value so it can react to it. */
  trailing?: ((value: string) => string) | undefined
  /** The box's width. Defaults to the shared box width for the terminal. */
  width?: number | undefined
}

/**
 * What a trailing decoration costs the value: its own columns, a gap before it so it never touches
 * the value, and a gap after it so it never touches the border.
 */
const TRAILING = 4

/**
 * The value with an inverse block where the cursor is, trimmed to fit with `…` on whichever side
 * ran out of room. Measured in display width so a wide character doesn't overflow the box.
 */
export function valueWithCursor(options: {
  value: string
  cursor: number
  placeholder: string
  maxWidth: number
  mask?: string | undefined
}): string {
  const { value, cursor, placeholder, maxWidth, mask } = options

  if (value === '') {
    const [head = ' ', ...rest] = graphemes(placeholder.length > 0 ? placeholder : ' ')

    return `${paint(head, { dim: true, inverse: true })}${paint(rest.join(''), { dim: true })}`
  }

  const characters = mask === undefined ? graphemes(value) : graphemes(value).map(() => mask)
  const current = characters[cursor] ?? ' '
  let before = characters.slice(0, cursor).join('')
  let after = characters.slice(cursor + 1).join('')
  let trimmedBefore = false
  let trimmedAfter = false

  while (stringWidth(before + current + after) > maxWidth && before.length > 0) {
    before = graphemes(before).slice(1).join('')
    trimmedBefore = true
  }

  while (stringWidth(before + current + after) > maxWidth && after.length > 0) {
    after = graphemes(after).slice(0, -1).join('')
    trimmedAfter = true
  }

  return [
    trimmedBefore ? paint('…', { dim: true }) : '',
    paint(before),
    paint(current, { inverse: true }),
    paint(after),
    trimmedAfter ? paint('…', { dim: true }) : '',
  ].join('')
}

export type TextInputState = Edit & { error: string; validated: boolean }

export function textInput(options: TextInputOptions): Prompt<TextInputState, string> {
  const {
    label,
    mask,
    placeholder = '',
    defaultValue = '',
    hint = '',
    prefix = '',
    suffix = '',
    required = false,
    validate,
    transform,
    onKey,
    trailing,
  } = options

  const check = validator({ required, blank: blankText, validate, transform })

  const reduce = (current: TextInputState, input: string, key: Key): TextInputState => {
    const next = onKey?.(current, input, key) ?? edit(current, input, key as EditKey)

    if (next === null) {
      return current
    }

    return { ...current, ...next, error: current.validated ? check(next.value) : current.error }
  }

  return {
    label,
    state: {
      value: defaultValue,
      cursor: graphemes(defaultValue).length,
      error: '',
      validated: false,
    },
    keypress: (current, input, key, done) => {
      const chunk = keystrokes(input, key)
      let next = current

      for (const keystroke of chunk) {
        // Enter is checked per keystroke, not per chunk: typing a character and pressing return
        // quickly delivers them together, and testing the whole chunk submits without the
        // character ever reaching the value.
        const isEnter =
          keystroke === '\r' || keystroke === '\n' || (chunk.length === 1 && key.return)

        if (!isEnter) {
          next = reduce(next, keystroke, key)
          continue
        }

        const error = check(next.value)

        if (error === '') {
          done(transform ? transform(next.value) : next.value)

          return next
        }

        next = { ...next, error, validated: true }
      }

      return next
    },
    render: (state, columns) => {
      const width = options.width ?? boxWidthAt(columns)
      const shown = `${prefix === '' ? '' : paint(prefix, { dim: true })}${valueWithCursor({
        value: state.value,
        cursor: state.cursor,
        placeholder,
        maxWidth:
          width - 4 - stringWidth(prefix + suffix) - (trailing === undefined ? 0 : TRAILING),
        mask,
      })}${suffix === '' ? '' : paint(suffix, { dim: true })}`

      const decoration = trailing?.(state.value)
      const row =
        decoration === undefined
          ? shown
          : `${padEnd(shown, contentWidth(width) - measure(decoration))}${decoration}`

      return promptFrame({ label, body: [row], width, error: state.error, hint })
    },
    canceled: (state) =>
      mask === undefined
        ? state.value
        : graphemes(state.value)
            .map(() => mask)
            .join(''),
  }
}

export const PASSWORD_MASK = '•'

/**
 * A text input with the value bulleted, so asking for a secret never means remembering which
 * character to mask with. No default: a pre-filled secret nobody can read is a trap.
 */
export const password = (
  options: Omit<TextInputOptions, 'mask' | 'defaultValue'>,
): Prompt<TextInputState, string> => textInput({ ...options, mask: PASSWORD_MASK })
