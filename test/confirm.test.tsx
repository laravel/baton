import { afterEach, describe, expect, it } from 'vite-plus/test'
import { Confirm } from '../src/components/Confirm.js'
import { KEY, type Mounted, mount, outcome } from './support/keyboard.js'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

async function confirm(props: Partial<Parameters<typeof Confirm>[0]> = {}) {
  const result = outcome<boolean>()

  mounted = await mount(
    <Confirm
      label="Deploy?"
      width={40}
      onSubmit={result.onSubmit}
      onCancel={result.onCancel}
      {...props}
    />,
  )

  return { ...mounted, result: result.result }
}

describe('Confirm', () => {
  it('submits yes by default', async () => {
    const { press, frame, result } = await confirm()

    expect(frame()).toContain('● Yes / ○ No')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: true })
  })

  it('starts on no when the default is false', async () => {
    const { press, frame, result } = await confirm({ defaultValue: false })

    expect(frame()).toContain('○ Yes / ● No')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: false })
  })

  it('answers with n and y', async () => {
    const { press, frame, result } = await confirm()

    await press('n')
    expect(frame()).toContain('○ Yes / ● No')

    await press('y')
    expect(frame()).toContain('● Yes / ○ No')

    await press('n', KEY.enter)
    expect(result()).toEqual({ submitted: false })
  })

  it('toggles with the arrow keys', async () => {
    const { press, frame, result } = await confirm()

    await press(KEY.right)
    expect(frame()).toContain('○ Yes / ● No')

    await press(KEY.left)
    expect(frame()).toContain('● Yes / ○ No')

    await press(KEY.down)
    expect(frame()).toContain('○ Yes / ● No')

    await press(KEY.up, KEY.enter)
    expect(result()).toEqual({ submitted: true })
  })

  it('toggles with tab', async () => {
    const { press, result } = await confirm()

    await press(KEY.tab, KEY.enter)

    expect(result()).toEqual({ submitted: false })
  })

  // A quick "n" then Enter can arrive as a single read.
  it('keeps an answer that arrives in the same read as Enter', async () => {
    const { press, result } = await confirm()

    await press('n\r')

    expect(result()).toEqual({ submitted: false })
  })

  it('ignores keys that are neither an answer nor a move', async () => {
    const { press, frame, result } = await confirm()

    await press('x', 'Y')
    expect(frame()).toContain('● Yes / ○ No')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: true })
  })

  it('shows custom labels', async () => {
    const { frame } = await confirm({ yes: 'Ship it', no: 'Hold off' })

    expect(frame()).toContain('● Ship it / ○ Hold off')
  })

  it('refuses a no when required, and says so', async () => {
    const { press, frame, result } = await confirm({ required: true })

    await press('n', KEY.enter)
    expect(result()).toBeUndefined()
    expect(frame()).toContain('Required.')

    await press('y')
    expect(frame()).not.toContain('Required.')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: true })
  })

  it('uses the wording given to required', async () => {
    const { press, frame, result } = await confirm({ required: 'You must accept the terms.' })

    await press('n', KEY.enter)

    expect(result()).toBeUndefined()
    expect(frame()).toContain('You must accept the terms.')
  })

  it('shows what validate says and holds the answer back', async () => {
    const { press, frame, result } = await confirm({
      validate: (value) => (value ? 'Not today.' : undefined),
    })

    await press(KEY.enter)
    expect(result()).toBeUndefined()
    expect(frame()).toContain('Not today.')

    await press('n', KEY.enter)
    expect(result()).toEqual({ submitted: false })
  })

  it('shows the hint until there is an error', async () => {
    const { press, frame } = await confirm({ hint: 'Production only.', required: true })

    expect(frame()).toContain('Production only.')

    await press('n', KEY.enter)
    expect(frame()).not.toContain('Production only.')
  })

  it('shows info computed from the current answer', async () => {
    const { press, frame } = await confirm({
      info: (value) => (value ? 'will deploy' : 'will skip'),
    })

    expect(frame()).toContain('will deploy')

    await press('n')
    expect(frame()).toContain('will skip')
  })

  it('cancels with Ctrl-C, handing back the label of the current answer', async () => {
    const { press, result } = await confirm({ no: 'Nope' })

    await press('n', KEY.ctrl('c'))

    expect(result()).toEqual({ canceled: 'Nope' })
  })
})
