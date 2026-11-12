import type { Edit, EditKey } from '../../edit.js'
import { edit } from '../../edit.js'
import { ctrl, graphemes, isEnter, keystrokes } from '../../keys.js'
import type { Prompt } from '../../prompt.js'
import { paint } from '../../render/style.js'
import { boxWidthAt } from '../../screen.js'
import { wrapIndex } from '../../scroll.js'
import type { Key } from '../../terminal/keypress.js'
import { truncate } from '../../truncate.js'
import type { RequiredOption } from '../../validate.js'
import { blankText, validator } from '../../validate.js'
import { promptFrame } from './frame.js'
import { valueWithCursor } from './text-input.js'

/**
 * A text input that shows the rest of its best match as dim ghost text. There is no dropdown —
 * up and down cycle which match is being suggested, tab or right accepts it.
 */

export type AutoCompleteOptions = {
  label: string
  /** A list, matched on prefix, or a function given what has been typed so far. */
  options: readonly string[] | ((value: string) => readonly string[])
  placeholder?: string | undefined
  defaultValue?: string | undefined
  hint?: string | undefined
  required?: RequiredOption | undefined
  validate?: ((value: string) => string | undefined) | undefined
  transform?: ((value: string) => string) | undefined
  width?: number | undefined
}

/** The box's padding and right border. */
const CHROME = 2

export type AutoCompleteState = Edit & { highlighted: number; error: string; validated: boolean }

export function autocomplete(options: AutoCompleteOptions): Prompt<AutoCompleteState, string> {
  const {
    label,
    placeholder = '',
    defaultValue = '',
    hint = '',
    required = false,
    validate,
    transform,
  } = options

  const matchesFor = (candidate: string): readonly string[] => {
    if (typeof options.options === 'function') {
      return options.options(candidate)
    }

    return options.options.filter((option) =>
      option.toLowerCase().startsWith(candidate.toLowerCase()),
    )
  }

  /**
   * What is left of the match once what has been typed is taken off it. Guarded on the prefix:
   * a callback is free to return things that do not start with the query, and slicing those
   * blind would show nonsense.
   */
  const ghostFor = (candidate: string, index: number): string => {
    if (candidate === '') {
      return ''
    }

    const match = matchesFor(candidate)[index] ?? ''

    if (
      !match.toLowerCase().startsWith(candidate.toLowerCase()) ||
      match.length <= candidate.length
    ) {
      return ''
    }

    return match.slice(candidate.length)
  }

  const check = validator({ required, blank: blankText, validate, transform })

  const atEnd = (current: AutoCompleteState): boolean =>
    current.cursor >= graphemes(current.value).length

  const accept = (current: AutoCompleteState): AutoCompleteState => {
    const ghost = ghostFor(current.value, current.highlighted)

    if (ghost === '') {
      return current
    }

    // The option as written: matching ignores case, so what was typed may not share the match's.
    const accepted = matchesFor(current.value)[current.highlighted] ?? current.value + ghost

    return { ...current, value: accepted, cursor: graphemes(accepted).length, highlighted: 0 }
  }

  const reduce = (
    current: AutoCompleteState,
    input: string,
    key: Key,
    done: (value: string) => void,
  ): AutoCompleteState => {
    if (isEnter(input, key)) {
      const failure = check(current.value)

      if (failure !== '') {
        return { ...current, error: failure, validated: true }
      }

      done(transform ? transform(current.value) : current.value)

      return current
    }

    const count = matchesFor(current.value).length

    if (key.upArrow) {
      return { ...current, highlighted: wrapIndex(current.highlighted - 1, count) }
    }

    if (key.downArrow) {
      return { ...current, highlighted: wrapIndex(current.highlighted + 1, count) }
    }

    // Tab and right only accept the suggestion from the end of the line; mid-line they are
    // ordinary editing keys.
    // Not on a word jump: from the end it would have nowhere to go, and taking the whole
    // suggestion is more than a word.
    const plainRight = key.rightArrow && !key.meta && !key.ctrl

    if ((key.tab || plainRight || ctrl(input, key, 'f')) && atEnd(current)) {
      return accept(current)
    }

    const edited = edit(current, input, key as EditKey)

    if (edited === null) {
      return current
    }

    return {
      ...current,
      ...edited,
      highlighted: 0,
      error: current.validated ? check(edited.value) : current.error,
    }
  }

  return {
    label,
    state: {
      value: defaultValue,
      cursor: graphemes(defaultValue).length,
      highlighted: 0,
      error: '',
      validated: false,
    },
    keypress: (current, input, key, done) =>
      keystrokes(input, key).reduce(
        (next, keystroke) => reduce(next, keystroke, key, done),
        current,
      ),
    render: ({ value, cursor, highlighted, error }, columns) => {
      const width = options.width ?? boxWidthAt(columns)
      const maxWidth = width - CHROME
      const ghost = ghostFor(value, highlighted)
      const showGhostCursor = ghost !== '' && cursor >= graphemes(value).length

      // At the end of the line the cursor sits on the first ghost character, so the suggestion
      // reads as one continuous word rather than a block and then more text.
      const row = showGhostCursor
        ? `${paint(truncate(value, maxWidth))}${paint(graphemes(ghost)[0] ?? ' ', { inverse: true })}${paint(graphemes(ghost).slice(1).join(''), { dim: true })}`
        : `${valueWithCursor({ value, cursor, placeholder, maxWidth })}${paint(ghost, { dim: true })}`

      return promptFrame({ label, body: [row], width, error, hint })
    },
    answer: (value) => ({ value }),
    canceled: (state) => state.value,
  }
}
