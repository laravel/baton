import { afterEach, describe, expect, it } from 'vite-plus/test'
import { Select } from '../src/components/Select.js'
import { KEY, type Mounted, mount, outcome } from './support/keyboard.js'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const FRUIT = ['Apple', 'Banana', 'Cherry', 'Damson', 'Elderberry', 'Fig', 'Grape', 'Huckleberry']

const options = (labels: readonly string[] = FRUIT) =>
  labels.map((label) => ({ value: label.toLowerCase(), label }))

async function select(props: Partial<Parameters<typeof Select>[0]> = {}) {
  const result = outcome<string>()

  mounted = await mount(
    <Select
      label="Fruit"
      options={options()}
      width={40}
      onSubmit={result.onSubmit}
      onCancel={result.onCancel}
      {...props}
    />,
  )

  return { ...mounted, result: result.result }
}

const highlighted = (frame: string): string | undefined => /› ● (\S+)/.exec(frame)?.[1]

describe('Select', () => {
  it('highlights the first option and submits it on Enter', async () => {
    const { press, frame, result } = await select()

    expect(highlighted(frame())).toBe('Apple')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: 'apple' })
  })

  it('moves down and up with the arrow keys', async () => {
    const { press, frame, result } = await select()

    await press(KEY.down, KEY.down)
    expect(highlighted(frame())).toBe('Cherry')

    await press(KEY.up, KEY.enter)
    expect(result()).toEqual({ submitted: 'banana' })
  })

  it.each([
    ['j and k', 'j', 'k'],
    ['l and h', 'l', 'h'],
    ['right and left', KEY.right, KEY.left],
    ['Tab and Shift-Tab', KEY.tab, KEY.shiftTab],
    ['Ctrl-N and Ctrl-P', KEY.ctrl('n'), KEY.ctrl('p')],
  ])('moves with %s', async (_, down, up) => {
    const { press, frame } = await select()

    await press(down, down, down)
    expect(highlighted(frame())).toBe('Damson')

    await press(up)
    expect(highlighted(frame())).toBe('Cherry')
  })

  it('wraps from the first option to the last and back', async () => {
    const { press, frame } = await select()

    await press(KEY.up)
    expect(highlighted(frame())).toBe('Huckleberry')

    await press(KEY.down)
    expect(highlighted(frame())).toBe('Apple')
  })

  // Paging stops at the ends instead of wrapping, unlike single steps.
  it('pages by the scroll height and stops at either end', async () => {
    const { press, frame } = await select({ scroll: 3 })

    await press(KEY.pageDown)
    expect(highlighted(frame())).toBe('Damson')

    await press(KEY.pageDown, KEY.pageDown)
    expect(highlighted(frame())).toBe('Huckleberry')

    await press(KEY.pageUp)
    expect(highlighted(frame())).toBe('Elderberry')

    await press(KEY.pageUp, KEY.pageUp)
    expect(highlighted(frame())).toBe('Apple')
  })

  it('jumps to the last option with Ctrl-E and the first with Ctrl-A', async () => {
    const { press, frame } = await select({ scroll: 3 })

    await press(KEY.ctrl('e'))
    expect(highlighted(frame())).toBe('Huckleberry')

    await press(KEY.ctrl('a'))
    expect(highlighted(frame())).toBe('Apple')
  })

  it('starts on the default value, even when it is below the first screen', async () => {
    const { frame, press, result } = await select({ defaultValue: 'grape', scroll: 3 })

    expect(highlighted(frame())).toBe('Grape')
    expect(frame()).not.toContain('Apple')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: 'grape' })
  })

  it('starts on the first option when the default is not one of them', async () => {
    const { frame } = await select({ defaultValue: 'kiwi' })

    expect(highlighted(frame())).toBe('Apple')
  })

  it('scrolls so the highlighted option stays in view', async () => {
    const { press, frame } = await select({ scroll: 3 })

    expect(frame()).toContain('Cherry')
    expect(frame()).not.toContain('Damson')

    await press(KEY.down, KEY.down, KEY.down, KEY.down)
    expect(highlighted(frame())).toBe('Elderberry')
    expect(frame()).toContain('Cherry')
    expect(frame()).toContain('Damson')
    expect(frame()).not.toContain('Banana')
    expect(frame()).not.toContain('Fig')

    await press(KEY.up, KEY.up, KEY.up)
    expect(highlighted(frame())).toBe('Banana')
    expect(frame()).toContain('Damson')
    expect(frame()).not.toContain('Elderberry')
  })

  it('shows the last screen after wrapping up from the top', async () => {
    const { press, frame } = await select({ scroll: 3 })

    await press(KEY.up)
    expect(frame()).toContain('Fig')
    expect(frame()).toContain('Grape')
    expect(frame()).not.toContain('Apple')
  })

  it('draws a scrollbar only when the list is longer than the window', async () => {
    const short = await select({ scroll: 10 })

    expect(short.frame()).not.toContain('┃')
    short.unmount()

    const long = await select({ scroll: 3 })

    expect(long.frame()).toContain('┃')
  })

  it('offers no search unless it is searchable', async () => {
    const { press, frame, result } = await select()

    expect(frame()).not.toContain('Search')

    await press('/', 'b', KEY.enter)
    expect(result()).toEqual({ submitted: 'apple' })
  })

  it('filters by what is typed after /, ignoring case', async () => {
    const { press, frame, result } = await select({ searchable: true })

    expect(frame()).toContain('Search')

    await press('/', 'B', 'E', 'R')
    expect(frame()).toContain('BER')
    expect(frame()).toContain('Elderberry')
    expect(frame()).toContain('Huckleberry')
    expect(frame()).not.toContain('Apple')

    await press(KEY.enter, KEY.down, KEY.enter)
    expect(result()).toEqual({ submitted: 'huckleberry' })
  })

  // While searching, letters that normally move the highlight belong to the query.
  it('types j and k into the query instead of moving', async () => {
    const { press, frame, result } = await select({ searchable: true })

    await press('/', 'k')
    expect(frame()).toContain('Huckleberry')
    expect(frame()).not.toContain('Apple')

    await press(KEY.enter, KEY.enter)
    expect(result()).toEqual({ submitted: 'huckleberry' })
  })

  it('backspaces the query and clears it with Escape', async () => {
    const { press, frame } = await select({ searchable: true })

    await press('/', 'f', 'x')
    expect(frame()).toContain('No results.')

    await press(KEY.backspace)
    expect(frame()).toContain('Fig')
    expect(frame()).not.toContain('No results.')

    await press(KEY.escape)
    expect(frame()).toContain('Apple')
    expect(frame()).toContain('Search')
  })

  it('refuses to submit when the filter matches nothing', async () => {
    const { press, frame, result } = await select({ searchable: true })

    await press('/', 'z', KEY.enter, KEY.enter)

    expect(result()).toBeUndefined()
    expect(frame()).toContain('Required.')
  })

  it('shows what validate says and does not submit', async () => {
    const { press, frame, result } = await select({
      validate: (value) => (value === 'apple' ? 'Not that one.' : undefined),
    })

    await press(KEY.enter)
    expect(frame()).toContain('Not that one.')
    expect(result()).toBeUndefined()

    await press(KEY.down, KEY.enter)
    expect(result()).toEqual({ submitted: 'banana' })
  })

  it('clears an error once another option is highlighted', async () => {
    const { press, frame } = await select({ validate: () => 'Not that one.' })

    await press(KEY.enter)
    expect(frame()).toContain('Not that one.')

    await press(KEY.down)
    expect(frame()).not.toContain('Not that one.')
  })

  it('shows a static info string in the footer', async () => {
    const { frame } = await select({ info: 'seasonal' })

    expect(frame()).toContain('seasonal')
  })

  it('passes the highlighted option to an info function', async () => {
    const { press, frame } = await select({ info: (option) => `on ${option?.value}` })

    expect(frame()).toContain('on apple')

    await press(KEY.down)
    expect(frame()).toContain('on banana')
  })

  it('passes the highlighted option to an info function after a search', async () => {
    const { press, frame } = await select({
      searchable: true,
      info: (option) => `on ${option?.value}`,
    })

    await press('/', 'c', KEY.enter)

    expect(highlighted(frame())).toBe('Cherry')
    expect(frame()).toContain('on cherry')
  })

  it('cancels with Ctrl-C, handing back the highlighted label', async () => {
    const { press, result } = await select()

    await press(KEY.down, KEY.ctrl('c'))

    expect(result()).toEqual({ canceled: 'Banana' })
  })

  it('says so when there are no options', async () => {
    const { frame } = await select({ options: [] })

    expect(frame()).toContain('No options.')
  })
})
