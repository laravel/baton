import { afterEach, describe, expect, it } from 'vite-plus/test'
import { Password } from '../src/components/Password.js'
import { TextInput } from '../src/components/TextInput.js'
import { KEY, type Mounted, mount, outcome } from './support/keyboard.js'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

async function input(props: Partial<Parameters<typeof TextInput>[0]> = {}) {
  const result = outcome<string>()

  mounted = await mount(
    <TextInput
      label="Name"
      width={40}
      onSubmit={result.onSubmit}
      onCancel={result.onCancel}
      {...props}
    />,
  )

  return { ...mounted, result: result.result }
}

describe('TextInput', () => {
  it('submits what was typed', async () => {
    const { press, frame, result } = await input()

    await press('s', 'e', 's', 's')
    expect(frame()).toContain('sess')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: 'sess' })
  })

  it('edits at the cursor', async () => {
    const { press, result } = await input({ defaultValue: 'sesions' })

    await press(KEY.left, KEY.left, KEY.left, KEY.left, 's', KEY.enter)

    expect(result()).toEqual({ submitted: 'sessions' })
  })

  // A pasted value and the Enter after it can arrive as one read.
  it('keeps a character that arrives in the same read as Enter', async () => {
    const { press, result } = await input()

    await press('main\r')

    expect(result()).toEqual({ submitted: 'main' })
  })

  it('deletes a whole emoji with one backspace', async () => {
    const { press, result } = await input({ defaultValue: 'ok👍🏽' })

    await press(KEY.backspace, KEY.enter)

    expect(result()).toEqual({ submitted: 'ok' })
  })

  it('refuses a blank answer when required, and says so', async () => {
    const { press, frame, result } = await input({ required: true })

    await press('  ', KEY.enter)

    expect(result()).toBeUndefined()
    expect(frame()).toContain('Required.')
  })

  it('shows what validate says, and clears it once the value is fixed', async () => {
    const { press, frame, result } = await input({
      validate: (value) => (value.length < 3 ? 'Too short.' : undefined),
    })

    await press('ab', KEY.enter)
    expect(frame()).toContain('Too short.')
    expect(result()).toBeUndefined()

    await press('c')
    expect(frame()).not.toContain('Too short.')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: 'abc' })
  })

  it('submits the transformed value', async () => {
    const { press, result } = await input({ transform: (value) => value.trim().toLowerCase() })

    await press(' Main ', KEY.enter)

    expect(result()).toEqual({ submitted: 'main' })
  })

  it('ignores a Ctrl chord it has no use for', async () => {
    const { press, result } = await input()

    await press('ab', KEY.ctrl('k'), KEY.ctrl('u'), KEY.ctrl('l'), KEY.enter)

    expect(result()).toEqual({ submitted: 'ab' })
  })

  it('cancels with Ctrl-C, handing back what was typed', async () => {
    const { press, result } = await input()

    await press('half', KEY.ctrl('c'))

    expect(result()).toEqual({ canceled: 'half' })
  })

  it('shows the placeholder only while empty', async () => {
    const { press, frame } = await input({ placeholder: 'my-app' })

    expect(frame()).toContain('my-app')

    await press('x')
    expect(frame()).not.toContain('my-app')
  })

  it('draws the prefix and suffix around the value and leaves them out of what is submitted', async () => {
    const { press, frame, result } = await input({ prefix: 'https://', suffix: '.laravel.cloud' })

    await press('s', 't', 'o', 'r', 'e')
    expect(frame()).toMatch(/https:\/\/store.*\.laravel\.cloud/)

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: 'store' })
  })
})

describe('Password', () => {
  it('draws bullets and submits the real value', async () => {
    const result = outcome<string>()

    mounted = await mount(
      <Password label="Token" width={40} onSubmit={result.onSubmit} onCancel={result.onCancel} />,
    )

    await mounted.press('hunter2')
    expect(mounted.frame()).not.toContain('hunter2')
    expect(mounted.frame()).toContain('•••••••')

    await mounted.press(KEY.enter)
    expect(result.result()).toEqual({ submitted: 'hunter2' })
  })
})
