import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { dateTime, type DateTimeOptions } from '../src/views/prompts/date-time.js'
import { KEY, type Mounted, mount } from './support/keyboard.js'

let mounted: Mounted | undefined

// The footer says how long ago the chosen moment is, and the golden frames hold that wording.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-20T20:00:00Z') })
})

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  vi.useRealTimers()
})

/** A week of history ending mid-afternoon, with seconds the prompt should drop. */
const WEEK = {
  earliest: new Date('2026-03-10T00:00:00Z'),
  latest: new Date('2026-03-17T12:30:45Z'),
}

/** Wide enough that every field can move. */
const YEARS = {
  earliest: new Date('2020-01-01T00:00:00Z'),
  latest: new Date('2026-12-31T23:59:00Z'),
}

async function picker(props: Partial<DateTimeOptions> = {}) {
  mounted = await mount(
    dateTime({ label: 'Restore to', zone: 'utc', width: 60, ...WEEK, ...props }),
  )

  return mounted
}

const submitted = (result: () => { submitted?: unknown } | undefined): string | undefined =>
  (result()?.submitted as Date | undefined)?.toISOString()

describe('DateTime', () => {
  it('opens on the latest moment, to the minute, when there is no default', async () => {
    const { press, frame, result } = await picker()

    expect(frame()).toContain('2026-03-17 12:30 UTC')

    await press(KEY.enter)
    expect(result()?.submitted).toBeInstanceOf(Date)
    expect(submitted(result)).toBe('2026-03-17T12:30:00.000Z')
  })

  it('opens on the default when one is given', async () => {
    const { press, frame, result } = await picker({
      defaultValue: new Date('2026-03-12T08:05:00Z'),
    })

    expect(frame()).toContain('2026-03-12 08:05 UTC')

    await press(KEY.enter)
    expect(submitted(result)).toBe('2026-03-12T08:05:00.000Z')
  })

  it('pulls a default before the window up to earliest', async () => {
    const { press, result } = await picker({ defaultValue: new Date('2025-01-01T00:00:00Z') })

    await press(KEY.enter)

    expect(submitted(result)).toBe('2026-03-10T00:00:00.000Z')
  })

  it('pulls a default after the window back to latest', async () => {
    const { press, result } = await picker({ defaultValue: new Date('2027-01-01T00:00:00Z') })

    await press(KEY.enter)

    expect(submitted(result)).toBe('2026-03-17T12:30:00.000Z')
  })

  it('changes the field under the cursor with up and down, and redraws it', async () => {
    const { press, frame, result } = await picker()

    await press(KEY.down, KEY.down)
    expect(frame()).toContain('2026-03-15 12:30 UTC')

    await press(KEY.up, KEY.enter)
    expect(submitted(result)).toBe('2026-03-16T12:30:00.000Z')
  })

  // A year or a month is bigger than a week, so stepping either would only pin to an edge.
  it('starts on, and never moves left past, the coarsest field that can move', async () => {
    const { press, result } = await picker()

    await press(KEY.left, KEY.left, KEY.down, KEY.enter)

    expect(submitted(result)).toBe('2026-03-16T12:30:00.000Z')
  })

  it('moves right to the hour and then the minute', async () => {
    const { press, result } = await picker({ defaultValue: new Date('2026-03-12T08:05:00Z') })

    await press(KEY.right, KEY.down, KEY.right, KEY.up, KEY.up, KEY.enter)

    expect(submitted(result)).toBe('2026-03-12T07:07:00.000Z')
  })

  it('stays on the minute when moving right past it', async () => {
    const { press, result } = await picker({ defaultValue: new Date('2026-03-12T08:05:00Z') })

    await press(KEY.right, KEY.right, KEY.right, KEY.right, KEY.up, KEY.enter)

    expect(submitted(result)).toBe('2026-03-12T08:06:00.000Z')
  })

  it('moves back left to an earlier field', async () => {
    const { press, result } = await picker({ defaultValue: new Date('2026-03-12T08:05:00Z') })

    await press(KEY.right, KEY.right, KEY.left, KEY.left, KEY.down, KEY.enter)

    expect(submitted(result)).toBe('2026-03-11T08:05:00.000Z')
  })

  it('reaches every field when the window spans years', async () => {
    const { press, result } = await picker({
      ...YEARS,
      defaultValue: new Date('2025-06-15T10:30:00Z'),
    })

    await press(KEY.down, KEY.right, KEY.down, KEY.right, KEY.down)
    await press(KEY.right, KEY.down, KEY.right, KEY.down, KEY.enter)

    expect(submitted(result)).toBe('2024-05-14T09:29:00.000Z')
  })

  it('goes no later than latest', async () => {
    const { press, frame, result } = await picker()

    await press(KEY.up)
    expect(frame()).toContain('2026-03-17 12:30 UTC')

    await press(KEY.right, KEY.up, KEY.right, KEY.up, KEY.enter)
    expect(submitted(result)).toBe('2026-03-17T12:30:00.000Z')
  })

  it('goes no earlier than earliest', async () => {
    const { press, frame, result } = await picker()

    await press(...Array.from({ length: 10 }, () => KEY.down))
    expect(frame()).toContain('2026-03-10 00:00 UTC')

    await press(KEY.enter)
    expect(submitted(result)).toBe('2026-03-10T00:00:00.000Z')
  })

  // Carrying would move the day while the cursor is on the hour, and the day is the part you trust.
  it('wraps a field within itself without carrying into the next', async () => {
    const { press, result } = await picker({
      ...YEARS,
      defaultValue: new Date('2025-06-15T23:10:00Z'),
    })

    await press(KEY.right, KEY.right, KEY.right, KEY.up, KEY.enter)

    expect(submitted(result)).toBe('2025-06-15T00:10:00.000Z')
  })

  it('settles the day onto the end of a shorter month', async () => {
    const { press, result } = await picker({
      ...YEARS,
      defaultValue: new Date('2025-01-31T10:00:00Z'),
    })

    await press(KEY.right, KEY.up, KEY.enter)

    expect(submitted(result)).toBe('2025-02-28T10:00:00.000Z')
  })

  it('takes typed digits and moves to the next field once one is full', async () => {
    const { press, frame, result } = await picker({
      ...YEARS,
      defaultValue: new Date('2025-06-15T10:30:00Z'),
    })

    await press(KEY.right, KEY.right, KEY.right, '0', '9', '4', '5')
    expect(frame()).toContain('2025-06-15 09:45 UTC')

    await press(KEY.enter)
    expect(submitted(result)).toBe('2025-06-15T09:45:00.000Z')
  })

  it('takes digits typed in one read', async () => {
    const { press, result } = await picker({
      ...YEARS,
      defaultValue: new Date('2025-06-15T10:30:00Z'),
    })

    await press(KEY.right, KEY.right, KEY.right, '0945', KEY.enter)

    expect(submitted(result)).toBe('2025-06-15T09:45:00.000Z')
  })

  it('pulls a typed value past the window back to its edge', async () => {
    const { press, frame, result } = await picker()

    await press(KEY.right, '2', '3')
    expect(frame()).toContain('2026-03-17 12:30 UTC')

    await press(KEY.enter)
    expect(submitted(result)).toBe('2026-03-17T12:30:00.000Z')
  })

  // The partial year 2 is before the window; pinning it to earliest must not stick once 2024 is typed.
  it('keeps the other fields while a typed year is still partial', async () => {
    const { press, frame, result } = await picker({
      ...YEARS,
      defaultValue: new Date('2025-06-15T10:30:00Z'),
    })

    await press('2', '0', '2', '4')
    expect(frame()).toContain('2024-06-15 10:30 UTC')

    await press(KEY.enter)
    expect(submitted(result)).toBe('2024-06-15T10:30:00.000Z')
  })

  it('keeps the time while a typed day is still partial', async () => {
    const { press, result } = await picker()

    await press('1', '2', KEY.enter)

    expect(submitted(result)).toBe('2026-03-12T12:30:00.000Z')
  })

  it('pulls a typed value before the window up to its edge', async () => {
    const { press, frame, result } = await picker({
      ...YEARS,
      defaultValue: new Date('2025-06-15T10:30:00Z'),
    })

    await press('2', '0', '1', '9')
    expect(frame()).toContain('2020-01-01 00:00 UTC')

    await press(KEY.enter)
    expect(submitted(result)).toBe('2020-01-01T00:00:00.000Z')
  })

  it('ignores keys that are not digits', async () => {
    const { press, result } = await picker({ defaultValue: new Date('2026-03-12T08:05:00Z') })

    await press('x', '-', KEY.enter)

    expect(submitted(result)).toBe('2026-03-12T08:05:00.000Z')
  })

  it('names the directions and how far back the window goes', async () => {
    const { frame } = await picker()

    expect(frame()).toContain('↓ earlier · ↑ later · ←→ move · back to 8 days ago')
  })

  it('shows a custom hint in place of the default one', async () => {
    const { frame } = await picker({ hint: 'Pick a restore point' })

    expect(frame()).toContain('Pick a restore point')
    expect(frame()).not.toContain('back to')
  })

  // What the canceled block strikes through: the moment that was on screen when it was abandoned.
  it('cancels with Ctrl-C, handing back the moment it was on', async () => {
    const { press, result } = await picker()

    await press(KEY.down, KEY.ctrl('c'))

    expect(result()).toEqual({ canceled: '2026-03-16 12:30 UTC' })
  })

  // Local fields depend on the machine's zone, so these only compare instants.
  describe('in local time', () => {
    it('submits the same instant it opened on', async () => {
      const { press, result } = await picker({
        ...YEARS,
        zone: 'local',
        defaultValue: new Date('2025-06-15T10:30:00Z'),
      })

      await press(KEY.enter)

      expect(submitted(result)).toBe('2025-06-15T10:30:00.000Z')
    })

    it('steps the minute by one real minute', async () => {
      const { press, result } = await picker({
        ...YEARS,
        zone: 'local',
        defaultValue: new Date('2025-06-15T10:30:00Z'),
      })

      await press(KEY.right, KEY.right, KEY.right, KEY.right, KEY.up, KEY.enter)

      expect(submitted(result)).toBe('2025-06-15T10:31:00.000Z')
    })

    it('opens on latest, to the minute, when there is no default', async () => {
      const { press, result } = await picker({ zone: 'local' })

      await press(KEY.enter)

      expect(submitted(result)).toBe('2026-03-17T12:30:00.000Z')
    })
  })
})
