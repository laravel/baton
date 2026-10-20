import type { Lines } from '../render/lines.js'
import { isCancel } from '../keys.js'
import { createParser, ESCAPE_HOLD, keypress, type Key } from './keypress.js'

/**
 * A view is anything drawn live: a prompt, a spinner, a deploy monitor. It is a state, a function
 * that draws that state, and the ways the state changes — a keystroke, or something `start` kicks
 * off. Nothing here knows about a terminal, so a view can be driven by a test as easily as by a
 * person.
 *
 * ```ts
 * const counter: View<number, number> = {
 *   state: 0,
 *   render: (count) => [`Pressed ${count} times`],
 *   keypress: (count, input, key, done) => (key.return ? (done(count), count) : count + 1),
 * }
 * ```
 */
export type View<State, Result> = {
  /** Where the view starts. */
  state: State
  /** The frame for a state, as lines no wider than `columns`. */
  render: (state: State, columns: number) => Lines
  /**
   * One keystroke: return the next state. Call `done` with the answer to end the view; whatever
   * else arrived in the same read is dropped. Ctrl-C never reaches here — it ends the run.
   *
   * A view with no `keypress` takes no input, and Ctrl-C stops the process as it always does.
   */
  keypress?: (state: State, input: string, key: Key, done: (result: Result) => void) => State
  /**
   * Runs once, as the view appears: timers, fetches, the work a spinner stands for. Change the
   * state with `update`, end the view with `done` or `fail`. Return a cleanup, which runs however
   * the view ends.
   */
  start?: (control: Control<State, Result>) => (() => void) | void
}

export type Control<State, Result> = {
  state: () => State
  update: (change: (state: State) => State) => void
  done: (result: Result) => void
  fail: (error: unknown) => void
}

/** Ctrl-C in a view that takes input, with the state it was in. */
export class Interrupted<State = unknown> extends Error {
  constructor(readonly state: State) {
    super('Interrupted')
    this.name = 'Interrupted'
  }
}

/** What runs a view: somewhere to draw its frames, and how wide that is. */
export type Host = {
  columns: () => number
  draw: (lines: Lines) => void
}

export type Running<State, Result> = {
  result: Promise<Result>
  /** Feeds one read from the terminal through the view. */
  input: (chunk: string) => void
  /** Gives up waiting on a lone ESC, so it counts as the Escape key. */
  flushEscape: () => void
  /** Whether a lone ESC is waiting on the rest of a sequence. */
  holdingEscape: () => boolean
  state: () => State
  /** Draws the current state again, after the host's width changed or it was uncovered. */
  redraw: () => void
  finished: () => boolean
  /** Ends the view without an answer: its cleanup runs and its promise never settles. */
  stop: () => void
}

/**
 * Runs a view against a host. The host decides where frames go; this decides what they are and
 * when the view is over.
 */
export function run<State, Result>(view: View<State, Result>, host: Host): Running<State, Result> {
  const parser = createParser()
  let state = view.state
  let over = false
  let cleanup: (() => void) | void = undefined
  let resolve!: (result: Result) => void
  let reject!: (error: unknown) => void

  const result = new Promise<Result>((yes, no) => {
    resolve = yes
    reject = no
  })

  // A view that ends in `start` before anything awaits it would otherwise reject unobserved.
  result.catch(() => {})

  const draw = (): void => {
    if (!over) {
      host.draw(view.render(state, host.columns()))
    }
  }

  const end = (outcome: () => void): void => {
    if (over) {
      return
    }

    over = true

    try {
      cleanup?.()
    } finally {
      outcome()
    }
  }

  const done = (value: Result): void => end(() => resolve(value))
  const fail = (error: unknown): void => end(() => reject(error))

  const press = (sequence: string): void => {
    const { input, key } = keypress(sequence)

    if (isCancel(input, key)) {
      fail(new Interrupted(state))

      return
    }

    if (view.keypress === undefined) {
      return
    }

    let finished: { value: Result } | undefined

    state = view.keypress(state, input, key, (value) => {
      finished ??= { value }
    })

    if (finished !== undefined) {
      done(finished.value)
    }
  }

  const feed = (events: readonly string[]): void => {
    const wasOver = over

    for (const event of events) {
      if (over) {
        break
      }

      press(event)
    }

    // The keystroke that ends a view still draws its last frame, as every other keystroke does.
    if (!wasOver) {
      host.draw(view.render(state, host.columns()))
    }
  }

  draw()

  try {
    cleanup = view.start?.({
      state: () => state,
      update: (change) => {
        if (over) {
          return
        }

        state = change(state)
        draw()
      },
      done,
      fail,
    })
  } catch (error) {
    fail(error)
  }

  // `start` may have ended the view before returning its cleanup.
  if (over) {
    cleanup?.()
  }

  return {
    result,
    input: (chunk) => feed(parser.push(chunk)),
    flushEscape: () => {
      const held = parser.flush()

      if (held !== undefined) {
        feed([held])
      }
    },
    holdingEscape: () => parser.pending(),
    state: () => state,
    redraw: draw,
    finished: () => over,
    stop: () => end(() => {}),
  }
}

export { ESCAPE_HOLD }
