import { afterEach, describe, expect, it } from 'vite-plus/test'
import { AutoComplete } from '../src/components/AutoComplete.js'
import { KEY, type Mounted, mount, outcome } from './support/keyboard.js'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const BRANCHES = ['main', 'master', 'develop']

async function autocomplete(props: Partial<Parameters<typeof AutoComplete>[0]> = {}) {
  const result = outcome<string>()

  mounted = await mount(
    <AutoComplete
      label="Branch"
      options={BRANCHES}
      width={40}
      onSubmit={result.onSubmit}
      onCancel={result.onCancel}
      {...props}
    />,
  )

  return { ...mounted, result: result.result }
}

describe('AutoComplete', () => {
  it('suggests the rest of the first match', async () => {
    const { press, frame } = await autocomplete()

    await press('d')

    expect(frame()).toContain('develop')
  })

  it('suggests nothing until something is typed', async () => {
    const { frame } = await autocomplete()

    expect(frame()).not.toContain('main')
  })

  it('accepts the suggestion with tab', async () => {
    const { press, result } = await autocomplete()

    await press('d', KEY.tab, KEY.enter)

    expect(result()).toEqual({ submitted: 'develop' })
  })

  it('accepts the suggestion with the right arrow', async () => {
    const { press, result } = await autocomplete()

    await press('d', 'e', KEY.right, KEY.enter)

    expect(result()).toEqual({ submitted: 'develop' })
  })

  it('submits only what was typed when the suggestion is not accepted', async () => {
    const { press, result } = await autocomplete()

    await press('m', 'a', KEY.enter)

    expect(result()).toEqual({ submitted: 'ma' })
  })

  it('cycles through matches with up and down, wrapping at the ends', async () => {
    const { press, frame, result } = await autocomplete()

    await press('m', 'a')
    expect(frame()).toContain('main')

    await press(KEY.down)
    expect(frame()).toContain('master')

    await press(KEY.down)
    expect(frame()).toContain('main')

    await press(KEY.up, KEY.tab, KEY.enter)
    expect(result()).toEqual({ submitted: 'master' })
  })

  it('goes back to the first match after an edit', async () => {
    const { press, result } = await autocomplete()

    await press('m', KEY.down, 'a', KEY.tab, KEY.enter)

    expect(result()).toEqual({ submitted: 'main' })
  })

  it('matches without regard to case', async () => {
    const { press, frame } = await autocomplete({ options: ['Develop'] })

    await press('d')

    expect(frame()).toContain('develop')
  })

  it('accepts the option as written, whatever case was typed', async () => {
    const { press, result } = await autocomplete({ options: ['Develop'] })

    await press('d', KEY.tab, KEY.enter)

    expect(result()).toEqual({ submitted: 'Develop' })
  })

  it('suggests nothing when no option matches', async () => {
    const { press, frame, result } = await autocomplete()

    await press('x', KEY.tab)
    expect(frame()).not.toContain('main')
    expect(frame()).not.toContain('develop')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: 'x' })
  })

  // Mid-line, tab and right must stay editing keys, or the cursor could never move right.
  it('moves the cursor with right when it is not at the end', async () => {
    const { press, result } = await autocomplete()

    await press('d', 'v', KEY.left, KEY.right, KEY.left, 'e', KEY.enter)

    expect(result()).toEqual({ submitted: 'dev' })
  })

  it('asks a function for matches as the value changes', async () => {
    const queries: string[] = []
    const { press, frame, result } = await autocomplete({
      options: (value) => {
        queries.push(value)

        return [`${value}-staging`, `${value}-production`]
      },
    })

    await press('a', 'p', 'i')
    expect(queries).toContain('api')
    expect(frame()).toContain('api-staging')

    await press(KEY.down, KEY.tab, KEY.enter)
    expect(result()).toEqual({ submitted: 'api-production' })
  })

  // A callback may return anything; slicing a non-prefix match would show garbage.
  it('ignores matches from a function that do not start with what was typed', async () => {
    const { press, frame, result } = await autocomplete({ options: () => ['unrelated'] })

    await press('a', 'b')
    expect(frame()).not.toContain('unrelated')

    await press(KEY.tab, KEY.enter)
    expect(result()).toEqual({ submitted: 'ab' })
  })

  it('opens with the default value and suggests from it', async () => {
    const { press, frame, result } = await autocomplete({ defaultValue: 'mas' })

    expect(frame()).toContain('master')

    await press(KEY.tab, KEY.enter)
    expect(result()).toEqual({ submitted: 'master' })
  })

  it('shows the placeholder only while empty', async () => {
    const { press, frame } = await autocomplete({ placeholder: 'branch-name' })

    expect(frame()).toContain('branch-name')

    await press('x')
    expect(frame()).not.toContain('branch-name')
  })

  it('refuses a blank answer when required, and says so', async () => {
    const { press, frame, result } = await autocomplete({ required: true })

    await press(' ', KEY.enter)

    expect(result()).toBeUndefined()
    expect(frame()).toContain('Required.')
  })

  it('shows what validate says, and clears it once the value is fixed', async () => {
    const { press, frame, result } = await autocomplete({
      validate: (value) => (BRANCHES.includes(value) ? undefined : 'Unknown branch.'),
    })

    await press('d', 'e', KEY.enter)
    expect(result()).toBeUndefined()
    expect(frame()).toContain('Unknown branch.')

    await press('v', 'e', 'l', 'o', 'p')
    expect(frame()).not.toContain('Unknown branch.')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: 'develop' })
  })

  it('submits the transformed value', async () => {
    const { press, result } = await autocomplete({ transform: (value) => value.trim() })

    await press(' dev ', KEY.enter)

    expect(result()).toEqual({ submitted: 'dev' })
  })

  it('keeps characters that arrive in the same read as Enter', async () => {
    const { press, result } = await autocomplete()

    await press('main\r')

    expect(result()).toEqual({ submitted: 'main' })
  })

  it('cancels with Ctrl-C, handing back what was typed', async () => {
    const { press, result } = await autocomplete()

    await press('d', 'e', KEY.ctrl('c'))

    expect(result()).toEqual({ canceled: 'de' })
  })
})
