import type { Edit } from '../../edit.js'
import type { Prompt } from '../../prompt.js'
import { paint } from '../../render/style.js'
import { textInput, type TextInputOptions, type TextInputState } from './text-input.js'

/**
 * A text input that only accepts a number: the arrow keys step it, and `▲▼` in the box show which
 * way there is left to go.
 */

/** No mask, and the caller's `validate` is given a number rather than the typed string. */
export type NumberInputOptions = Omit<
  TextInputOptions,
  'mask' | 'onKey' | 'trailing' | 'validate'
> & {
  min?: number | undefined
  max?: number | undefined
  step?: number | undefined
  validate?: ((value: number) => string | undefined) | undefined
}

/**
 * `Number('')` is 0 and `Number(' ')` is 0, so the blank check comes first. Everything else that
 * survives `Number` — `1e3`, `-4`, `1.5` — is a number as far as a person is concerned.
 */
export const isNumeric = (value: string): boolean =>
  value.trim() !== '' && Number.isFinite(Number(value))

function arrows(value: string, min: number | undefined, max: number | undefined): string {
  const current = isNumeric(value) ? Number(value) : undefined
  const atMin = current !== undefined && min !== undefined && current <= min
  const atMax = current !== undefined && max !== undefined && current >= max

  // The trailing space is the right edge's share of the box's padding.
  return `${paint('▲', atMax ? { dim: true } : { color: 'cyan' })}${paint('▼', atMin ? { dim: true } : { color: 'cyan' })} `
}

/** The decimal places a step is written with, so `0.1 + 0.2` can be put back to `0.3`. */
const decimalsOf = (step: number): number => {
  const [mantissa = '', exponent = '0'] = String(step).split('e')

  return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent))
}

/**
 * The next point on the step's grid in the direction pressed, so `1.5` goes up to 2 and down to 1
 * rather than a whole step either way.
 */
function nextOnGrid(value: number, step: number, direction: number): number {
  const position = value / step
  const nearest = Math.round(position)
  // Division leaves a value on the grid a hair off it — `0.3 / 0.1` is under 3 — and floor or
  // ceil would read that as between steps.
  const onGrid = Math.abs(position - nearest) < 1e-9
  const from = onGrid ? nearest : direction > 0 ? Math.floor(position) : Math.ceil(position)

  return Number(((from + direction) * step).toFixed(decimalsOf(step)))
}

export function numberInput(options: NumberInputOptions): Prompt<TextInputState, string> {
  const { min, max, step = 1, validate, ...rest } = options

  const clamp = (value: number): number =>
    Math.min(max ?? Number.MAX_SAFE_INTEGER, Math.max(min ?? Number.MIN_SAFE_INTEGER, value))

  /** Stepping an empty field starts at the nearest bound, so one press always lands in range. */
  const stepBy = (current: Edit, delta: number): Edit => {
    if (!isNumeric(current.value)) {
      const start = delta > 0 ? (min ?? 1) : (max ?? 0)

      return { value: String(start), cursor: String(start).length }
    }

    const next = String(clamp(nextOnGrid(Number(current.value), step, Math.sign(delta))))

    return { value: next, cursor: next.length }
  }

  const check = (value: string): string | undefined => {
    if (value.trim() === '') {
      return undefined
    }

    if (!isNumeric(value)) {
      return 'Must be a number.'
    }

    const current = Number(value)

    if (min !== undefined && current < min) {
      return `Must be at least ${min}.`
    }

    if (max !== undefined && current > max) {
      return `Must be at most ${max}.`
    }

    return validate?.(current)
  }

  return textInput({
    ...rest,
    validate: check,
    onKey: (current, _input, key) => {
      if (key.upArrow) {
        return stepBy(current, step)
      }

      if (key.downArrow) {
        return stepBy(current, -step)
      }

      return null
    },
    trailing: (value) => arrows(value, min, max),
  })
}
