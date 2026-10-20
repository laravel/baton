import { ctrl, graphemes, isEnter, keystrokes } from '../../keys.js'
import type { Prompt } from '../../prompt.js'
import { paint } from '../../render/style.js'
import { boxWidthAt } from '../../screen.js'
import { thumbRow, windowFor } from '../../scroll.js'
import type { Key } from '../../terminal/keypress.js'
import { truncate } from '../../truncate.js'
import { STOCK_REQUIRED } from '../../validate.js'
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

/** The label in the box's top border, the options inside, the hint or error below. */

export type SelectOption = Option

export type SelectOptions = {
  label: string
  options: readonly SelectOption[]
  defaultValue?: string | undefined
  hint?: string | undefined
  /** Right-aligned in the bottom border. A function is given the highlighted option. */
  info?: Info<SelectOption | undefined> | undefined
  scroll?: number | undefined
  /** `/` filters the options in place. Off by default: it costs a line and has to be discovered. */
  searchable?: boolean | undefined
  validate?: ((value: string) => string | undefined) | undefined
  width?: number | undefined
}

export type SelectState = {
  highlighted: number
  firstVisible: number
  error: string
  searching: boolean
  query: string
}

export function select(options: SelectOptions): Prompt<SelectState, string> {
  const { label, hint = '', info, scroll = 5, searchable = false, validate } = options
  const all = options.options

  const step = (
    current: SelectState,
    input: string,
    key: Key,
    done: (value: string) => void,
  ): SelectState => {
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

      if (input !== '' && !key.ctrl && !key.meta) {
        return { ...atTop, query: current.query + input }
      }

      return current
    }

    if (searchable && input === '/') {
      return { ...atTop, searching: true, query: '' }
    }

    if (isEnter(input, key)) {
      const chosen = visible[current.highlighted]

      if (chosen === undefined) {
        return { ...current, error: STOCK_REQUIRED }
      }

      const failure = validate?.(chosen.value)

      if (failure !== undefined && failure !== '') {
        return { ...current, error: failure }
      }

      done(chosen.value)

      return current
    }

    if (ctrl(input, key, 'a')) {
      return { ...current, ...windowFor(0, current.firstVisible, scroll) }
    }

    if (ctrl(input, key, 'e')) {
      return { ...current, ...windowFor(count - 1, current.firstVisible, scroll) }
    }

    const moved = navigate(current, input, key, count, scroll)

    return moved === null ? current : { ...current, ...moved }
  }

  // Another option is another answer, so an error about the last one no longer applies.
  const reduce = (
    current: SelectState,
    input: string,
    key: Key,
    done: (value: string) => void,
  ): SelectState => {
    const next = step(current, input, key, done)
    const moved = next.highlighted !== current.highlighted || next.query !== current.query

    return moved ? { ...next, error: '' } : next
  }

  const start = Math.max(
    0,
    all.findIndex((option) => option.value === options.defaultValue),
  )
  const chosen = (value: string): SelectOption | undefined =>
    all.find((option) => option.value === value)

  return {
    label,
    state: { ...windowFor(start, 0, scroll), error: '', searching: false, query: '' },
    keypress: (current, input, key, done) =>
      keystrokes(input, key).reduce(
        (next, keystroke) => reduce(next, keystroke, key, done),
        current,
      ),
    render: ({ highlighted, firstVisible, error, searching, query }, columns) => {
      const width = options.width ?? boxWidthAt(columns)
      const filtered = filterOptions(all, query)
      const visible = filtered.slice(firstVisible, firstVisible + scroll)
      const thumb = thumbRow(filtered.length, scroll, firstVisible)
      const labelWidth = optionLabelWidth(width, thumb >= 0)

      const rows =
        filtered.length === 0
          ? [paint(query === '' ? 'No options.' : 'No results.', { dim: true })]
          : visible.map((option, row) => {
              const isHighlighted = firstVisible + row === highlighted
              const marker =
                isHighlighted && !searching
                  ? paint('› ● ', { color: 'cyan' })
                  : paint('  ○ ', { dim: true })
              const text = paint(truncate(option.label, labelWidth), {
                dim: !isHighlighted || searching,
              })

              return optionRow(`${marker}${text}`, row, thumb, width)
            })

      return promptFrame({
        label,
        body: [...(searchable ? searchRow(query, searching, width) : []), ...rows],
        width,
        error,
        hint,
        footer: infoText(info, filtered[highlighted]),
      })
    },
    answer: (value) => ({
      value: chosen(value)?.label ?? value,
      info: infoText(info, chosen(value)),
    }),
    canceled: ({ highlighted, query }) => filterOptions(all, query)[highlighted]?.label ?? '',
  }
}
