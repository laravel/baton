import { easeInOutCubic, linear, TimingFunction, tween } from '@motion-canvas/core'
import { Terminal } from './Terminal'

/** Scroll that catches up with new output instead of jumping, the way a person reads it. */
export function scrollTarget(term: Terminal, index: number): number {
  return Math.max(0, term.contentBottom(index) - term.visibleRows)
}

/**
 * Plays the recording from `from` to `to` seconds over `duration` seconds of video. The recording's
 * pauses are real typing gaps, so a scene squeezes them by picking a shorter duration.
 */
export function* play(term: Terminal, from: number, to: number, duration: number, ease: TimingFunction = linear) {
  let scroll = term.scroll()
  yield* tween(duration, (value) => {
    const index = term.indexAt(from + (to - from) * ease(value))
    term.frame(index)
    scroll += (scrollTarget(term, index) - scroll) * 0.22
    term.scroll(scroll)
  })
}

/** Types into the prompt line one character at a time. */
export function* type(term: Terminal, text: string, duration: number) {
  term.cursor(true)
  yield* tween(duration, (value) => term.prompt(text.slice(0, Math.round(text.length * value))))
  term.prompt(text)
}

export { easeInOutCubic }
