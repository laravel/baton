/**
 * Seconds up to a minute, minutes up to an hour, and so on: `[limit, size, name]`, first match
 * wins. Anything past the last one is years.
 */
const INTERVALS = [
  [60, 1, 'second'],
  [3600, 60, 'minute'],
  [86_400, 3600, 'hour'],
  [2_592_000, 86_400, 'day'],
  [31_536_000, 2_592_000, 'month'],
] as const satisfies readonly (readonly [number, number, string])[]

const YEARS = [0, 31_536_000, 'year'] as const

/** `4 minutes ago`, `in 30 minutes`, `just now`. The one wording for relative time. */
export function relativeTime(at: Date, now: Date): string {
  const seconds = Math.round((now.getTime() - at.getTime()) / 1000)
  const magnitude = Math.abs(seconds)

  if (magnitude < 45) {
    return 'just now'
  }

  const [, size, name] = INTERVALS.find(([limit]) => magnitude < limit) ?? YEARS
  const count = Math.round(magnitude / size)
  const words = `${count} ${count === 1 ? name : `${name}s`}`

  return seconds < 0 ? `in ${words}` : `${words} ago`
}
