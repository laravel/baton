import { glyph } from '../../glyphs.js'
import { isEnter, keystrokes } from '../../keys.js'
import type { Moment, Segment, Zone } from '../../moment.js'
import {
  SEGMENTS,
  WIDTHS,
  clamp,
  floorToMinute,
  movable,
  pieces,
  relative,
  step,
  toDate,
  toMoment,
  withSegment,
} from '../../moment.js'
import type { Prompt } from '../../prompt.js'
import { titledBox } from '../../render/box.js'
import { gutter } from '../../render/gutter.js'
import { paint } from '../../render/style.js'
import { boxWidthAt } from '../../screen.js'
import type { Key } from '../../terminal/keypress.js'

/**
 * A moment in time, edited a field at a time.
 *
 * Not a calendar grid: browsing months is the wrong shape for what a CLI asks for. A timestamp is
 * wanted for things like restoring to just before something broke, where the answer is near now
 * and inside a window, so the useful thing is a bounded field you nudge, with the distance from
 * now spelled out underneath.
 *
 * Left and right move between the fields, up and down change the one under the cursor, and digits
 * type into it. Every change is clamped into the window, so an invalid moment cannot be submitted
 * — there is nothing to validate and no error state to render.
 */

export type DateTimeOptions = {
  label: string
  /** Defaults to `latest`: the answer is usually close to the most recent moment allowed. */
  defaultValue?: Date | undefined
  earliest: Date
  latest: Date
  /** Defaults to naming the directions and the window; see `guidance`. */
  hint?: string | undefined
  zone: Zone
  /** The box's width. Defaults to the shared box width for the terminal. */
  width?: number | undefined
}

/** `from` is the moment before the first digit of `typed`, which every digit after it builds on. */
export type DateTimeState = { moment: Moment; at: number; typed: string; from: Moment }

/** `2026-09-15 14:30 UTC` — what the prompt showed, not the ISO a caller sends on. */
export const stamp = (value: Date, zone: Zone): string =>
  pieces(toMoment(value, zone), zone)
    .map((piece) => piece.text + piece.after)
    .join('')

export function dateTime(options: DateTimeOptions): Prompt<DateTimeState, Date> {
  const { label, hint, zone } = options

  // Floored once, here, so every comparison downstream is minute against minute.
  const earliest = floorToMinute(options.earliest)
  const latest = floorToMinute(options.latest)

  const start = clamp(toMoment(options.defaultValue ?? latest, zone), earliest, latest, zone)

  /** The fields this window can actually move through; see `movable`. */
  const open = (moment: Moment): number[] =>
    SEGMENTS.map((_, index) => index).filter((index) =>
      movable(moment, SEGMENTS[index] as Segment, earliest, latest, zone),
    )

  /** The coarsest field that moves — the day on a week of history, the hour on a day of it. */
  const first = (moment: Moment): number => open(moment)[0] ?? SEGMENTS.length - 1

  /** Skips the fields that cannot move, so `←→` never parks the cursor somewhere inert. */
  const move = (current: DateTimeState, delta: number): number => {
    const reachable = open(current.moment)
    const beyond = reachable.filter((index) =>
      delta > 0 ? index > current.at : index < current.at,
    )

    return (delta > 0 ? beyond[0] : beyond.at(-1)) ?? current.at
  }

  const reduce = (current: DateTimeState, input: string, key: Key): DateTimeState => {
    if (key.leftArrow) {
      return { ...current, at: move(current, -1), typed: '' }
    }

    if (key.rightArrow) {
      return { ...current, at: move(current, 1), typed: '' }
    }

    const here = SEGMENTS[current.at] as Segment

    if (key.upArrow || key.downArrow) {
      const moment = step(current.moment, here, key.upArrow ? 1 : -1)

      return { ...current, moment: clamp(moment, earliest, latest, zone), typed: '' }
    }

    if (!/^[0-9]$/.test(input)) {
      return current
    }

    // Digits fill the field left to right and move on once it is full, so a whole timestamp can
    // be typed straight through without touching the arrows.
    //
    // Built on `from` rather than the current moment: a partial value like the year 2 is pinned to
    // an edge, which would otherwise replace every other field before the rest is typed.
    const from = current.typed === '' ? current.moment : current.from
    const typed = (current.typed + input).slice(-WIDTHS[here])
    const value = Number.parseInt(typed, 10)
    const moment = clamp(withSegment(from, here, value), earliest, latest, zone)
    const full = typed.length === WIDTHS[here]

    return {
      moment,
      at: full ? move({ ...current, moment }, 1) : current.at,
      typed: full ? '' : typed,
      from,
    }
  }

  /**
   * Which way is backwards, and how far back it goes.
   *
   * Both are invisible otherwise. The prompt opens on `latest`, so `↑` does nothing at all from
   * the starting position — and anyone who reads `↑` as "earlier", the way it works in a list,
   * finds a control that appears broken. The window has no other tell either: the footer says how
   * long ago the *current* value is, never where the bottom is.
   */
  const guidance =
    hint ??
    `↓ earlier · ↑ later · ←→ move · back to ${relative(toMoment(earliest, zone), latest, zone)}`

  return {
    label,
    state: { moment: start, at: first(start), typed: '', from: start },
    keypress: (current, input, key, done) => {
      if (isEnter(input, key)) {
        // `toDate`, not the `Date` constructor: the constructor always reads its arguments as
        // local time, so a UTC moment built here shifted the answer by the machine's offset.
        done(toDate(current.moment, zone))

        return current
      }

      return keystrokes(input, key).reduce((next, stroke) => reduce(next, stroke, key), current)
    },
    render: (state, columns) => {
      const width = options.width ?? boxWidthAt(columns)
      const segment = SEGMENTS[state.at] as Segment

      const shown = pieces(state.moment, zone)
        .map((piece) => {
          const fixed = !movable(state.moment, piece.segment, earliest, latest, zone)

          // The separators follow the field before them; the zone after the minute is always dim,
          // since it is a label rather than something the cursor can reach.
          return `${paint(piece.text, { inverse: piece.segment === segment, dim: fixed })}${paint(piece.after, { dim: fixed || piece.segment === 'minute' })}`
        })
        .join('')

      return [
        ...gutter(
          titledBox([shown], {
            title: label,
            footer: relative(state.moment, new Date(), zone),
            width,
          }),
          { symbol: glyph.pending, box: true },
        ),
        ...gutter([paint(guidance, { dim: true })]),
      ]
    },
    answer: (value) => ({
      value: stamp(value, zone),
      info: relative(toMoment(value, zone), new Date(), zone),
    }),
    canceled: (state) => stamp(toDate(state.moment, zone), zone),
    fromScript: (answer) => (answer instanceof Date ? answer : new Date(String(answer))),
  }
}
