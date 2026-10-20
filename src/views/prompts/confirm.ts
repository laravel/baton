import { isEnter, keystrokes } from '../../keys.js'
import type { Prompt } from '../../prompt.js'
import { paint } from '../../render/style.js'
import { boxWidthAt } from '../../screen.js'
import type { Key } from '../../terminal/keypress.js'
import { truncate } from '../../truncate.js'
import type { RequiredOption } from '../../validate.js'
import { blankAnswer, validator } from '../../validate.js'
import { promptFrame } from './frame.js'
import { type Info, infoText, navigate } from './options.js'

/** Two options on one row. `y` and `n` answer outright, everything that moves a cursor toggles. */

export type ConfirmOptions = {
  label: string
  defaultValue?: boolean | undefined
  yes?: string | undefined
  no?: string | undefined
  hint?: string | undefined
  /** Right-aligned in the bottom border. A function is given the current answer. */
  info?: Info<boolean> | undefined
  /** Rejects a "no": on a confirm, requiring an answer means requiring a yes. */
  required?: RequiredOption | undefined
  validate?: ((value: boolean) => string | undefined) | undefined
  width?: number | undefined
}

/** `● ` twice, the ` / ` between them, and the box's padding and right border. */
const CHROME = 9

export type ConfirmState = { confirmed: boolean; error: string }

export function confirm(options: ConfirmOptions): Prompt<ConfirmState, boolean> {
  const { label, yes = 'Yes', no = 'No', hint = '', info, required = false, validate } = options
  const check = validator({ required, blank: blankAnswer, validate })

  const reduce = (
    current: ConfirmState,
    input: string,
    key: Key,
    done: (value: boolean) => void,
  ): ConfirmState => {
    if (isEnter(input, key)) {
      const failure = check(current.confirmed)

      if (failure !== '') {
        return { ...current, error: failure }
      }

      done(current.confirmed)

      return current
    }

    if (input === 'y') {
      return { confirmed: true, error: '' }
    }

    if (input === 'n') {
      return { confirmed: false, error: '' }
    }

    // Two options, so any step lands on the other one. `h`/`l` and `j`/`k` toggle for free.
    const moved = navigate(
      { highlighted: current.confirmed ? 0 : 1, firstVisible: 0 },
      input,
      key,
      2,
      2,
    )

    if (moved === null) {
      return current
    }

    return { confirmed: moved.highlighted === 0, error: '' }
  }

  return {
    label,
    state: { confirmed: options.defaultValue ?? true, error: '' },
    keypress: (current, input, key, done) =>
      keystrokes(input, key).reduce(
        (next, keystroke) => reduce(next, keystroke, key, done),
        current,
      ),
    render: ({ confirmed, error }, columns) => {
      const width = options.width ?? boxWidthAt(columns)
      const labelWidth = Math.floor((width - CHROME) / 2)
      const yesLabel = truncate(yes, labelWidth)
      const noLabel = truncate(no, labelWidth)

      const row = confirmed
        ? `${paint('● ', { color: 'cyan' })}${paint(yesLabel)}${paint(` / ○ ${noLabel}`, { dim: true })}`
        : `${paint(`○ ${yesLabel} / `, { dim: true })}${paint('● ', { color: 'cyan' })}${paint(noLabel)}`

      return promptFrame({
        label,
        body: [row],
        width,
        error,
        hint,
        footer: infoText(info, confirmed),
      })
    },
    answer: (value) => ({ value: value ? yes : no, info: infoText(info, value) }),
    canceled: (state) => (state.confirmed ? yes : no),
  }
}
