import { ctrl, graphemes, isEnter, keystrokes } from '../../keys.js'
import type { Prompt } from '../../prompt.js'
import { paint } from '../../render/style.js'
import { boxWidthAt } from '../../screen.js'
import { thumbRow } from '../../scroll.js'
import type { Key } from '../../terminal/keypress.js'
import { truncate } from '../../truncate.js'
import type { RequiredOption } from '../../validate.js'
import { blankList, validator } from '../../validate.js'
import { promptFrame } from './frame.js'
import {
  filterOptions,
  type Info,
  infoText,
  navigate,
  type Option,
  optionLabelWidth,
  optionRow,
  searchRow,
} from './options.js'

/** Space toggles the highlighted option, Ctrl-A toggles them all, enter submits. */

export type MultiSelectOption = Option

export type MultiSelectOptions = {
  label: string
  options: readonly MultiSelectOption[]
  defaultValues?: readonly string[] | undefined
  hint?: string | undefined
  /** Right-aligned in the bottom border. A function is given the ticked options. */
  info?: Info<readonly MultiSelectOption[]> | undefined
  scroll?: number | undefined
  /** `/` filters the options in place. Off by default: it costs a line and has to be discovered. */
  searchable?: boolean | undefined
  required?: RequiredOption | undefined
  validate?: ((values: readonly string[]) => string | undefined) | undefined
  width?: number | undefined
}

export type MultiSelectState = {
  highlighted: number
  firstVisible: number
  /** A set, so toggling stays O(1) and the order of `options` is what decides output order. */
  selected: ReadonlySet<string>
  error: string
  searching: boolean
  query: string
}

/**
 * Cyan is the color of what you have taken, so a selected box stays cyan wherever the cursor is.
 * An unselected box is plain under the cursor and dim at rest.
 */
function mark(selected: boolean, highlighted: boolean): string {
  if (selected) {
    return paint('◼ ', { color: 'cyan' })
  }

  return paint('◻ ', { dim: !highlighted })
}

/** Selection order is ignored: values come back in the order they were offered. */
const chosen = (options: readonly Option[], selected: ReadonlySet<string>): Option[] =>
  options.filter((option) => selected.has(option.value))

export function multiselect(
  options: MultiSelectOptions,
): Prompt<MultiSelectState, readonly string[]> {
  const {
    label,
    hint = '',
    info,
    scroll = 5,
    searchable = false,
    required = false,
    validate,
  } = options
  const all = options.options
  const check = validator<readonly string[]>({ required, blank: blankList, validate })

  const reduce = (
    current: MultiSelectState,
    input: string,
    key: Key,
    done: (values: readonly string[]) => void,
  ): MultiSelectState => {
    const visible = filterOptions(all, current.query)
    const count = visible.length
    const atTop = { ...current, highlighted: 0, firstVisible: 0 }

    if (current.searching) {
      if (isEnter(input, key)) {
        return { ...atTop, searching: false }
      }

      if (key.escape) {
        return { ...atTop, searching: false, query: '' }
      }

      if (key.backspace || key.delete) {
        return { ...atTop, query: graphemes(current.query).slice(0, -1).join('') }
      }

      // Space is a character while searching, not a toggle.
      if (input !== '' && !key.ctrl && !key.meta) {
        return { ...atTop, query: current.query + input }
      }

      return current
    }

    if (searchable && input === '/') {
      return { ...atTop, searching: true, query: '' }
    }

    if (isEnter(input, key)) {
      const values = chosen(all, current.selected).map((option) => option.value)
      const failure = check(values)

      if (failure !== '') {
        return { ...current, error: failure }
      }

      done(values)

      return current
    }

    if (input === ' ') {
      const option = visible[current.highlighted]

      if (option === undefined) {
        return current
      }

      const selected = new Set(current.selected)

      if (!selected.delete(option.value)) {
        selected.add(option.value)
      }

      return { ...current, selected, error: '' }
    }

    // Toggling all applies to what is on screen, so a filter narrows what it reaches.
    if (ctrl(input, key, 'a')) {
      const every = visible.every((option) => current.selected.has(option.value))
      const selected = new Set(current.selected)

      for (const option of visible) {
        if (every) {
          selected.delete(option.value)
        } else {
          selected.add(option.value)
        }
      }

      return { ...current, selected, error: '' }
    }

    const moved = navigate(current, input, key, count, scroll)

    return moved === null ? current : { ...current, ...moved }
  }

  const picked = (values: readonly string[]): readonly MultiSelectOption[] =>
    all.filter((option) => values.includes(option.value))

  return {
    label,
    state: {
      highlighted: 0,
      firstVisible: 0,
      selected: new Set(options.defaultValues ?? []),
      error: '',
      searching: false,
      query: '',
    },
    keypress: (current, input, key, done) =>
      keystrokes(input, key).reduce(
        (next, keystroke) => reduce(next, keystroke, key, done),
        current,
      ),
    render: ({ highlighted, firstVisible, selected, error, searching, query }, columns) => {
      const width = options.width ?? boxWidthAt(columns)
      const filtered = filterOptions(all, query)
      const visible = filtered.slice(firstVisible, firstVisible + scroll)
      const thumb = thumbRow(filtered.length, scroll, firstVisible)
      const labelWidth = optionLabelWidth(width, thumb >= 0)

      const rows =
        filtered.length === 0
          ? [paint(query === '' ? 'No options.' : 'No results.', { dim: true })]
          : visible.map((option, row) => {
              const isHighlighted = !searching && firstVisible + row === highlighted
              const cursor = isHighlighted ? paint('› ', { color: 'cyan' }) : '  '
              const text = paint(truncate(option.label, labelWidth), { dim: !isHighlighted })

              return optionRow(
                `${cursor}${mark(selected.has(option.value), isHighlighted)}${text}`,
                row,
                thumb,
                width,
              )
            })

      return promptFrame({
        label,
        body: [...(searchable ? searchRow(query, searching, width) : []), ...rows],
        width,
        error,
        hint,
        footer: infoText(info, chosen(all, selected)) ?? `${selected.size} selected`,
      })
    },
    answer: (values) => ({
      value:
        values.length === 0
          ? 'None'
          : picked(values)
              .map((option) => option.label)
              .join('\n'),
      info: infoText(info, picked(values)) ?? `${values.length} selected`,
    }),
    canceled: ({ selected }) =>
      chosen(all, selected)
        .map((option) => option.label)
        .join(', '),
  }
}
