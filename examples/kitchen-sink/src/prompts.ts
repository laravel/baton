import {
  boxWidthAt,
  edit,
  isEnter,
  paint,
  promptFrame,
  valueWithCursor,
  type Prompt,
} from '@laravel/nib/components'

/** 1. A slider: left/right moves by 5, shift moves by 25. */
export function percent(label: string, start = 50): Prompt<number, number> {
  return {
    label,
    state: start,
    render: (value, columns) => {
      const width = boxWidthAt(columns)
      const track = width - 12
      const filled = Math.round((value / 100) * track)

      return promptFrame({
        label,
        width,
        body: [
          `${paint('━'.repeat(filled), { color: 'cyan' })}${paint('─'.repeat(track - filled), { dim: true })} ${String(value).padStart(3)}%`,
        ],
        hint: '←/→ to adjust, enter to confirm',
      })
    },
    keypress: (value, input, key, done) => {
      if (isEnter(input, key)) {
        done(value)
      }

      const step = key.shift ? 25 : 5

      if (key.leftArrow) {
        return Math.max(0, value - step)
      }

      return key.rightArrow ? Math.min(100, value + step) : value
    },
    answer: (value) => ({ value: `${value}%` }),
    headless: () => start,
  }
}

/** 2. A text input that previews the slug it will become, and rejects one that's taken. */
type SlugState = { value: string; cursor: number; error: string }

const slugify = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

export function projectName(taken: readonly string[]): Prompt<SlugState, string> {
  const label = 'Project name'

  return {
    label,
    state: { value: '', cursor: 0, error: '' },
    render: (state, columns) => {
      const width = boxWidthAt(columns)
      const slug = slugify(state.value)

      return promptFrame({
        label,
        width,
        error: state.error,
        body: [
          valueWithCursor({ ...state, placeholder: 'My Great App', maxWidth: width - 4 }),
        ],
        footer: slug === '' ? undefined : paint(slug, { dim: true }),
      })
    },
    keypress: (state, input, key, done) => {
      if (isEnter(input, key)) {
        const slug = slugify(state.value)

        if (slug === '') {
          return { ...state, error: 'Give it a name.' }
        }

        if (taken.includes(slug)) {
          return { ...state, error: `${slug} is taken.` }
        }

        done(slug)

        return state
      }

      const next = edit(state, input, key)

      return next === null ? state : { ...next, error: '' }
    },
    answer: (slug) => ({ value: slug }),
    canceled: (state) => state.value,
  }
}

/** 3. A countdown: deploys on its own unless someone presses escape first. */
type CountdownState = { left: number }

export function deployCountdown(environment: string, seconds = 5): Prompt<CountdownState, boolean> {
  const label = `Deploy to ${environment}`

  return {
    label,
    state: { left: seconds },
    start: ({ update, state, done }) => {
      const timer = setInterval(() => {
        if (state().left <= 1) {
          done(true)

          return
        }

        update((current) => ({ left: current.left - 1 }))
      }, 1000)

      return () => clearInterval(timer)
    },
    render: ({ left }, columns) =>
      promptFrame({
        label,
        width: boxWidthAt(columns),
        body: [`Deploying in ${paint(String(left), { color: 'yellow', bold: true })}s`],
        hint: 'enter to go now, esc to abort',
      }),
    keypress: (state, input, key, done) => {
      if (isEnter(input, key)) {
        done(true)
      }

      if (key.escape) {
        done(false)
      }

      return state
    },
    answer: (go) => ({ value: go ? 'Deployed' : 'Aborted' }),
    headless: () => true,
  }
}
