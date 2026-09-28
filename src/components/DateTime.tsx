import { Box, useInput } from 'ink'
import { Text } from './Text.js'
import { useState } from 'react'
import { glyph } from '../glyphs.js'
import { isCancel, isEnter, keystrokes } from '../keys.js'
import type { Moment, Segment, Zone } from '../moment.js'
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
} from '../moment.js'
import { Gutter } from './Gutter.js'
import { TitledBox } from './TitledBox.js'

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

export type DateTimeProps = {
  label: string
  /** Defaults to `latest`: the answer is usually close to the most recent moment allowed. */
  defaultValue?: Date | undefined
  earliest: Date
  latest: Date
  /** Defaults to naming the directions and the window; see `guidance`. */
  hint?: string | undefined
  zone: Zone
  width: number
  onSubmit: (value: Date) => void
  onCancel: (label: string) => void
}

/** `from` is the moment before the first digit of `typed`, which every digit after it builds on. */
type State = { moment: Moment; at: number; typed: string; from: Moment }

export function DateTime({
  label,
  defaultValue,
  earliest: rawEarliest,
  latest: rawLatest,
  hint,
  zone,
  width,
  onSubmit,
  onCancel,
}: DateTimeProps) {
  // Floored once, here, so every comparison downstream is minute against minute.
  const earliest = floorToMinute(rawEarliest)
  const latest = floorToMinute(rawLatest)

  const start = clamp(toMoment(defaultValue ?? latest, zone), earliest, latest, zone)

  /** The fields this window can actually move through; see `movable`. */
  const open = (moment: Moment): number[] =>
    SEGMENTS.map((_, index) => index).filter((index) =>
      movable(moment, SEGMENTS[index] as Segment, earliest, latest, zone),
    )

  /** The coarsest field that moves — the day on a week of history, the hour on a day of it. */
  const first = (moment: Moment): number => open(moment)[0] ?? SEGMENTS.length - 1

  const [state, setState] = useState<State>({
    moment: start,
    at: first(start),
    typed: '',
    from: start,
  })

  const segment = SEGMENTS[state.at] as Segment

  /** Skips the fields that cannot move, so `←→` never parks the cursor somewhere inert. */
  const move = (current: State, delta: number): number => {
    const reachable = open(current.moment)
    const beyond = reachable.filter((index) =>
      delta > 0 ? index > current.at : index < current.at,
    )

    return (delta > 0 ? beyond[0] : beyond.at(-1)) ?? current.at
  }

  const reduce = (current: State, input: string, key: Record<string, boolean>): State => {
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

  useInput((input, key) => {
    if (isCancel(input, key)) {
      onCancel(label)

      return
    }

    if (isEnter(input, key)) {
      // `toDate`, not the `Date` constructor: the constructor always reads its arguments as local
      // time, so a UTC moment built here shifted the answer by the machine's offset.
      onSubmit(toDate(state.moment, zone))

      return
    }

    for (const stroke of keystrokes(input, key)) {
      setState((current) => reduce(current, stroke, key as unknown as Record<string, boolean>))
    }
  })

  const now = new Date()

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

  return (
    <>
      <Gutter isBox={true} symbol={glyph.pending}>
        <TitledBox title={label} footer={relative(state.moment, now, zone)} width={width}>
          <Box>
            <Text>
              {pieces(state.moment, zone).map((piece) => {
                const fixed = !movable(state.moment, piece.segment, earliest, latest, zone)

                return (
                  <Text key={piece.segment}>
                    <Text inverse={piece.segment === segment} dimColor={fixed}>
                      {piece.text}
                    </Text>
                    {/* The separators follow the field before them; the zone after the minute is
                        always dim, since it is a label rather than something the cursor can reach. */}
                    <Text dimColor={fixed || piece.segment === 'minute'}>{piece.after}</Text>
                  </Text>
                )
              })}
            </Text>
          </Box>
        </TitledBox>
      </Gutter>
      <Gutter>
        <Text dimColor>{guidance}</Text>
      </Gutter>
    </>
  )
}
