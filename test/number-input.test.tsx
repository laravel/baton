import { afterEach, describe, expect, it } from 'vite-plus/test'
import { NumberInput } from '../src/components/NumberInput.js'
import { KEY, type Mounted, mount, outcome } from './support/keyboard.js'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

async function numberInput(props: Partial<Parameters<typeof NumberInput>[0]> = {}) {
  const result = outcome<string>()

  mounted = await mount(
    <NumberInput
      label="Replicas"
      width={40}
      onSubmit={result.onSubmit}
      onCancel={result.onCancel}
      {...props}
    />,
  )

  return { ...mounted, result: result.result }
}

describe('NumberInput', () => {
  it('submits a typed number', async () => {
    const { press, frame, result } = await numberInput()

    await press('4', '2')
    expect(frame()).toContain('42')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: '42' })
  })

  it('steps up and down with the arrow keys', async () => {
    const { press, frame, result } = await numberInput({ defaultValue: '5' })

    await press(KEY.up, KEY.up)
    expect(frame()).toContain('7')

    await press(KEY.down, KEY.enter)
    expect(result()).toEqual({ submitted: '6' })
  })

  it('steps by the given step', async () => {
    const { press, result } = await numberInput({ defaultValue: '10', step: 5 })

    await press(KEY.up, KEY.up, KEY.down, KEY.enter)

    expect(result()).toEqual({ submitted: '15' })
  })

  it('starts an empty field at min when stepping up', async () => {
    const { press, result } = await numberInput({ min: 3 })

    await press(KEY.up, KEY.enter)

    expect(result()).toEqual({ submitted: '3' })
  })

  it('starts an empty field at max when stepping down', async () => {
    const { press, result } = await numberInput({ max: 9 })

    await press(KEY.down, KEY.enter)

    expect(result()).toEqual({ submitted: '9' })
  })

  it('stops stepping up at max', async () => {
    const { press, result } = await numberInput({ defaultValue: '2', max: 3 })

    await press(KEY.up, KEY.up, KEY.up, KEY.enter)

    expect(result()).toEqual({ submitted: '3' })
  })

  it('stops stepping down at min', async () => {
    const { press, result } = await numberInput({ defaultValue: '2', min: 1 })

    await press(KEY.down, KEY.down, KEY.down, KEY.enter)

    expect(result()).toEqual({ submitted: '1' })
  })

  it('steps a value between steps to the next one in either direction', async () => {
    const up = await numberInput({ defaultValue: '1.5' })

    await up.press(KEY.up, KEY.enter)
    expect(up.result()).toEqual({ submitted: '2' })
    up.unmount()

    const down = await numberInput({ defaultValue: '1.5' })

    await down.press(KEY.down, KEY.enter)
    expect(down.result()).toEqual({ submitted: '1' })
  })

  it('steps a negative value toward zero on the way up', async () => {
    const { press, result } = await numberInput({ defaultValue: '-1.5' })

    await press(KEY.up, KEY.enter)

    expect(result()).toEqual({ submitted: '-1' })
  })

  it('steps by a fraction', async () => {
    const { press, result } = await numberInput({ defaultValue: '0', step: 0.5 })

    await press(KEY.up, KEY.up, KEY.enter)

    expect(result()).toEqual({ submitted: '1' })
  })

  // 0.1 + 0.2 is 0.30000000000000004, and 0.3 / 0.1 is a hair under 3.
  it('lands on round numbers with a decimal step', async () => {
    const { press, frame, result } = await numberInput({ defaultValue: '0', step: 0.1 })

    await press(KEY.up, KEY.up, KEY.up)
    expect(frame()).toContain('0.3')

    await press(KEY.up, KEY.enter)
    expect(result()).toEqual({ submitted: '0.4' })
  })

  it('replaces text that is not a number when stepped', async () => {
    const { press, result } = await numberInput({ defaultValue: 'abc', min: 4 })

    await press(KEY.up, KEY.enter)

    expect(result()).toEqual({ submitted: '4' })
  })

  it('refuses text that is not a number, and says so', async () => {
    const { press, frame, result } = await numberInput()

    await press('1', '2', 'x', KEY.enter)
    expect(result()).toBeUndefined()
    expect(frame()).toContain('Must be a number.')

    await press(KEY.backspace)
    expect(frame()).not.toContain('Must be a number.')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: '12' })
  })

  it('accepts the forms a person would call a number', async () => {
    const { press, result } = await numberInput()

    await press('-1e3', KEY.enter)

    expect(result()).toEqual({ submitted: '-1e3' })
  })

  it('refuses a typed number below min', async () => {
    const { press, frame, result } = await numberInput({ min: 5 })

    await press('2', KEY.enter)

    expect(result()).toBeUndefined()
    expect(frame()).toContain('Must be at least 5.')
  })

  it('refuses a typed number above max', async () => {
    const { press, frame, result } = await numberInput({ max: 5 })

    await press('9', KEY.enter)

    expect(result()).toBeUndefined()
    expect(frame()).toContain('Must be at most 5.')
  })

  it('brings a number back in range with one step', async () => {
    const { press, result } = await numberInput({ max: 5 })

    await press('9', '9', KEY.up, KEY.enter)

    expect(result()).toEqual({ submitted: '5' })
  })

  it('submits blank when not required', async () => {
    const { press, result } = await numberInput({ min: 1 })

    await press(KEY.enter)

    expect(result()).toEqual({ submitted: '' })
  })

  it('refuses blank when required', async () => {
    const { press, frame, result } = await numberInput({ required: true })

    await press(KEY.enter)

    expect(result()).toBeUndefined()
    expect(frame()).toContain('Required.')
  })

  it('gives validate the number, not the text', async () => {
    const seen: unknown[] = []
    const { press, frame, result } = await numberInput({
      validate: (value) => {
        seen.push(value)

        return value % 2 === 0 ? undefined : 'Must be even.'
      },
    })

    await press('3', KEY.enter)
    expect(frame()).toContain('Must be even.')
    expect(result()).toBeUndefined()
    expect(seen).toContain(3)

    await press(KEY.up, KEY.enter)
    expect(result()).toEqual({ submitted: '4' })
  })

  it('submits the transformed value', async () => {
    const { press, result } = await numberInput({ transform: (value) => value.trim() })

    await press(' 8 ', KEY.enter)

    expect(result()).toEqual({ submitted: '8' })
  })

  it('shows the step arrows', async () => {
    const { frame } = await numberInput()

    expect(frame()).toContain('▲▼')
  })

  it('cancels with Ctrl-C, handing back what was typed', async () => {
    const { press, result } = await numberInput()

    await press('1', '7', KEY.ctrl('c'))

    expect(result()).toEqual({ canceled: '17' })
  })
})
