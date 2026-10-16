import { useTime, waitFor } from '@motion-canvas/core'

/**
 * Everything in the video is placed in beats, so fitting it to a song means changing BPM and
 * OFFSET (where the first downbeat lands, in seconds) rather than moving every animation.
 */
export const BPM = 120
export const OFFSET = 0

export const beat = 60 / BPM
export const beats = (n: number) => n * beat

/** Section starts, in beats. */
export const S = {
  intro: 0,
  tagline: 4,
  person: 10,
  threeUp: 28,
  recover: 42,
  headless: 54,
  typo: 62,
  lists: 68,
  outro: 78,
  end: 90,
}

/** Waits until `b` beats into the video. */
export function* at(b: number) {
  const target = OFFSET + beats(b)
  const now = useTime()
  if (target > now) yield* waitFor(target - now)
}
