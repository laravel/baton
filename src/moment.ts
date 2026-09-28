/**
 * The arithmetic behind the date/time prompt, kept out of the component so it can be tested
 * without a terminal.
 *
 * **Local time unless the CLI says UTC, and labeled either way.** A CLI whose other output prints
 * UTC must ask for it: the one field you *type* a timestamp into disagreeing with every field you
 * *read* one from is how someone acts on the wrong hour after copying a time out of a log. The zone is always written after the minute, so there is no guessing which it is.
 *
 * A local moment can name a time that does not exist (the hour a clock springs forward) or one
 * that happens twice (the hour it falls back). `Date` settles both, and the prompt shows the answer
 * it will submit.
 *
 * Minute resolution — seconds are dropped on the way in. Nobody picks a particular second, and
 * two more fields to arrow through would cost more than they are worth.
 *
 * A moment is five fields rather than a `Date`, because that is how it is edited: the cursor sits
 * on one of them and up/down changes only that one. Rolling February 29th back a year has to give
 * February 28th, not March 1st, which is what `Date`'s own arithmetic would do.
 */

import { relativeTime } from './time.js'

export const SEGMENTS = ['year', 'month', 'day', 'hour', 'minute'] as const

export type Segment = (typeof SEGMENTS)[number]

export type Moment = Record<Segment, number>

export type Zone = 'local' | 'utc'

/** How many characters each field takes, which is also how many digits may be typed into it. */
export const WIDTHS: Record<Segment, number> = { year: 4, month: 2, day: 2, hour: 2, minute: 2 }

const daysIn = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate()

export const toMoment = (date: Date, zone: Zone): Moment =>
  zone === 'utc'
    ? {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate(),
        hour: date.getUTCHours(),
        minute: date.getUTCMinutes(),
      }
    : {
        year: date.getFullYear(),
        month: date.getMonth() + 1,
        day: date.getDate(),
        hour: date.getHours(),
        minute: date.getMinutes(),
      }

export const toDate = (moment: Moment, zone: Zone): Date =>
  zone === 'utc'
    ? new Date(Date.UTC(moment.year, moment.month - 1, moment.day, moment.hour, moment.minute))
    : new Date(moment.year, moment.month - 1, moment.day, moment.hour, moment.minute)

/** Clamped rather than rolled over: the day settles onto the last of a short month. */
export function withSegment(moment: Moment, segment: Segment, value: number): Moment {
  const next = { ...moment, [segment]: value }

  return { ...next, day: Math.min(next.day, daysIn(next.year, next.month)) }
}

const BOUNDS: Record<Segment, (moment: Moment) => [number, number]> = {
  year: () => [1970, 9999],
  month: () => [1, 12],
  day: (moment) => [1, daysIn(moment.year, moment.month)],
  hour: () => [0, 23],
  minute: () => [0, 59],
}

/**
 * Steps one field, wrapping within itself without carrying into the next.
 *
 * Carrying would be a nice touch and a trap: nudging the hour past midnight while the cursor is on
 * the hour would silently move the day, and the day is usually the part you were sure about.
 */
export function step(moment: Moment, segment: Segment, delta: number): Moment {
  const [min, max] = BOUNDS[segment](moment)
  const span = max - min + 1
  const value = min + ((((moment[segment] - min + delta) % span) + span) % span)

  return withSegment(moment, segment, value)
}

/**
 * Dropped to the start of its minute, which is the resolution everything here works at.
 *
 * The bounds arrive from `new Date()` and carry seconds; the moments never do. Comparing the two
 * directly makes a window of exactly one day look like slightly less than one, so stepping the day
 * back lands a few seconds outside it and the field goes dim with a whole day of history sitting
 * there. Both ends are floored, which can widen the window by under a minute.
 */
export const floorToMinute = (date: Date): Date =>
  new Date(Math.floor(date.getTime() / 60_000) * 60_000)

const within = (moment: Moment, earliest: Date, latest: Date, zone: Zone): boolean => {
  const at = toDate(moment, zone).getTime()

  return at >= earliest.getTime() && at <= latest.getTime()
}

/**
 * Whether stepping this field can land somewhere else inside the window.
 *
 * With a week of history, a year or a month is bigger than the whole window: stepping either one
 * always lands outside and is pinned to a boundary, so `↓` on the month jumps seven days and `↑`
 * appears to do nothing at all. Fields that cannot move are skipped by the cursor and drawn dim,
 * so the control shows what it is able to change rather than looking broken.
 */
export const movable = (
  moment: Moment,
  segment: Segment,
  earliest: Date,
  latest: Date,
  zone: Zone,
): boolean => [1, -1].some((delta) => within(step(moment, segment, delta), earliest, latest, zone))

/** Pinned into the window, keeping whichever end it fell outside. */
export function clamp(moment: Moment, earliest: Date, latest: Date, zone: Zone): Moment {
  const at = toDate(moment, zone).getTime()

  if (at < earliest.getTime()) {
    return toMoment(earliest, zone)
  }

  return at > latest.getTime() ? toMoment(latest, zone) : moment
}

const pad = (value: number, width: number): string => String(value).padStart(width, '0')

export const segmentText = (moment: Moment, segment: Segment): string =>
  pad(moment[segment], WIDTHS[segment])

/**
 * `UTC`, or the machine's own zone as `Intl` abbreviates it (`EDT`, `GMT+9`). Taken from the
 * moment rather than from now, so a date across a daylight saving change names the offset it will
 * actually be submitted with.
 */
export const zoneLabel = (moment: Moment, zone: Zone): string =>
  zone === 'utc'
    ? 'UTC'
    : (new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
        .formatToParts(toDate(moment, zone))
        .find((part) => part.type === 'timeZoneName')?.value ?? '')

/** `2026-09-15 14:30 UTC`, in the pieces the cursor moves between. The zone is not one of them. */
export const pieces = (
  moment: Moment,
  zone: Zone,
): { segment: Segment; text: string; after: string }[] => [
  { segment: 'year', text: segmentText(moment, 'year'), after: '-' },
  { segment: 'month', text: segmentText(moment, 'month'), after: '-' },
  { segment: 'day', text: segmentText(moment, 'day'), after: ' ' },
  { segment: 'hour', text: segmentText(moment, 'hour'), after: ':' },
  { segment: 'minute', text: segmentText(moment, 'minute'), after: ` ${zoneLabel(moment, zone)}` },
]

/**
 * `4 minutes ago`, which is how anyone picking a recent moment actually thinks about the time they
 * want — the timestamp is just how it has to be spelled.
 *
 * Both sides floored to the minute: the moment has no seconds, so comparing it against a `now`
 * that does would open the prompt on "now" and call it 55 seconds ago. The wording itself is
 * `relativeTime`'s, so it matches any other relative time a CLI prints.
 */
export const relative = (moment: Moment, now: Date, zone: Zone): string =>
  relativeTime(toDate(moment, zone), floorToMinute(now))
