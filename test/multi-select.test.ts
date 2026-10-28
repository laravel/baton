import { afterEach, describe, expect, it } from 'vite-plus/test'
import {
  multiselect as multiselectPrompt,
  type MultiSelectOptions,
} from '../src/views/prompts/multi-select.js'
import { KEY, type Mounted, mount } from './support/keyboard.js'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const FRUIT = ['Apple', 'Banana', 'Cherry', 'Damson', 'Elderberry', 'Fig', 'Grape', 'Huckleberry']

const options = (labels: readonly string[] = FRUIT) =>
  labels.map((label) => ({ value: label.toLowerCase(), label }))

async function multiselect(props: Partial<MultiSelectOptions> = {}) {
  mounted = await mount(
    multiselectPrompt({ label: 'Fruit', options: options(), width: 40, ...props }),
  )

  return mounted
}

const highlighted = (frame: string): string | undefined => /› [◻◼] (\S+)/.exec(frame)?.[1]

const ticked = (frame: string): string[] =>
  [...frame.matchAll(/◼ (\S+)/g)].map((match) => match[1]!)

describe('MultiSelect', () => {
  it('submits nothing when Enter is pressed straight away', async () => {
    const { press, frame, result } = await multiselect()

    expect(highlighted(frame())).toBe('Apple')
    expect(frame()).toContain('0 selected')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: [] })
  })

  it('toggles the highlighted option with space', async () => {
    const { press, frame, result } = await multiselect()

    await press(KEY.space, KEY.down, KEY.down, KEY.space)
    expect(ticked(frame())).toEqual(['Apple', 'Cherry'])
    expect(frame()).toContain('2 selected')

    await press(KEY.up, KEY.up, KEY.space)
    expect(ticked(frame())).toEqual(['Cherry'])

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: ['cherry'] })
  })

  it('submits in the order the options were offered, not the order they were ticked', async () => {
    const { press, result } = await multiselect()

    await press(KEY.down, KEY.down, KEY.space, KEY.up, KEY.up, KEY.space, KEY.enter)

    expect(result()).toEqual({ submitted: ['apple', 'cherry'] })
  })

  it('starts with the default values ticked', async () => {
    const { press, frame, result } = await multiselect({ defaultValues: ['banana', 'damson'] })

    expect(ticked(frame())).toEqual(['Banana', 'Damson'])
    expect(frame()).toContain('2 selected')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: ['banana', 'damson'] })
  })

  it('ticks every option with Ctrl-A, and unticks them all with a second press', async () => {
    const { press, result } = await multiselect({ options: options(['Apple', 'Banana', 'Cherry']) })

    await press(KEY.ctrl('a'), KEY.enter)
    expect(result()).toEqual({ submitted: ['apple', 'banana', 'cherry'] })

    // A view ends once it submits, so the second press needs a prompt of its own.
    mounted?.unmount()

    const again = await multiselect({ options: options(['Apple', 'Banana', 'Cherry']) })

    await again.press(KEY.ctrl('a'), KEY.ctrl('a'), KEY.enter)
    expect(again.result()).toEqual({ submitted: [] })
  })

  it.each([
    ['arrows', KEY.down, KEY.up],
    ['j and k', 'j', 'k'],
    ['l and h', 'l', 'h'],
    ['Tab and Shift-Tab', KEY.tab, KEY.shiftTab],
    ['Ctrl-N and Ctrl-P', KEY.ctrl('n'), KEY.ctrl('p')],
  ])('moves with %s', async (_, down, up) => {
    const { press, frame } = await multiselect()

    await press(down, down, down)
    expect(highlighted(frame())).toBe('Damson')

    await press(up)
    expect(highlighted(frame())).toBe('Cherry')
  })

  it('wraps from the first option to the last and back', async () => {
    const { press, frame } = await multiselect()

    await press(KEY.up)
    expect(highlighted(frame())).toBe('Huckleberry')

    await press(KEY.down)
    expect(highlighted(frame())).toBe('Apple')
  })

  it('pages by the scroll height and stops at either end', async () => {
    const { press, frame } = await multiselect({ scroll: 3 })

    await press(KEY.pageDown)
    expect(highlighted(frame())).toBe('Damson')

    await press(KEY.pageDown, KEY.pageDown)
    expect(highlighted(frame())).toBe('Huckleberry')

    await press(KEY.pageUp, KEY.pageUp, KEY.pageUp)
    expect(highlighted(frame())).toBe('Apple')
  })

  it('scrolls so the highlighted option stays in view', async () => {
    const { press, frame } = await multiselect({ scroll: 3 })

    expect(frame()).not.toContain('Damson')

    await press(KEY.down, KEY.down, KEY.down, KEY.down, KEY.space)
    expect(highlighted(frame())).toBe('Elderberry')
    expect(ticked(frame())).toEqual(['Elderberry'])
    expect(frame()).not.toContain('Banana')

    await press(KEY.up)
    expect(frame()).toContain('Elderberry')

    await press(KEY.up, KEY.up, KEY.up)
    expect(highlighted(frame())).toBe('Apple')
    expect(frame()).not.toContain('Elderberry')
    expect(frame()).toContain('1 selected')
  })

  it('refuses to submit nothing when required, and clears the error on the next toggle', async () => {
    const { press, frame, result } = await multiselect({ required: true })

    await press(KEY.enter)
    expect(result()).toBeUndefined()
    expect(frame()).toContain('Required.')

    await press(KEY.space)
    expect(frame()).not.toContain('Required.')

    await press(KEY.enter)
    expect(result()).toEqual({ submitted: ['apple'] })
  })

  it('uses the required message it is given', async () => {
    const { press, frame, result } = await multiselect({ required: 'Pick at least one fruit.' })

    await press(KEY.enter)

    expect(result()).toBeUndefined()
    expect(frame()).toContain('Pick at least one fruit.')
  })

  it('shows what validate says and does not submit', async () => {
    const { press, frame, result } = await multiselect({
      validate: (values) => (values.length > 1 ? 'Only one.' : undefined),
    })

    await press(KEY.space, KEY.down, KEY.space, KEY.enter)
    expect(frame()).toContain('Only one.')
    expect(result()).toBeUndefined()

    await press(KEY.space, KEY.enter)
    expect(result()).toEqual({ submitted: ['apple'] })
  })

  it('offers no search unless it is searchable', async () => {
    const { press, frame, result } = await multiselect()

    expect(frame()).not.toContain('Search')

    await press('/', 'f', KEY.space, KEY.enter)
    expect(result()).toEqual({ submitted: ['apple'] })
  })

  // Space is part of a query, so a search for "x y" must not tick anything.
  it('filters by what is typed after /, treating space as a character', async () => {
    const { press, frame, result } = await multiselect({
      options: options(['Red Apple', 'Green Apple', 'Red Grape']),
      searchable: true,
    })

    await press('/', 'r', 'e', 'd', KEY.space, 'a')
    expect(frame()).toContain('Red Apple')
    expect(frame()).not.toContain('Green Apple')
    expect(frame()).not.toContain('Red Grape')
    expect(frame()).toContain('0 selected')

    await press(KEY.enter, KEY.space, KEY.enter)
    expect(result()).toEqual({ submitted: ['red apple'] })
  })

  it('keeps ticks made under a filter once the filter is cleared', async () => {
    const { press, frame, result } = await multiselect({ searchable: true })

    await press('/', 'g', 'r', KEY.enter, KEY.space)
    expect(ticked(frame())).toEqual(['Grape'])

    await press('/', KEY.escape)
    expect(frame()).toContain('Apple')

    await press(KEY.space, KEY.enter)
    expect(result()).toEqual({ submitted: ['apple', 'grape'] })
  })

  it('ticks only the filtered options with Ctrl-A', async () => {
    const { press, result } = await multiselect({ searchable: true })

    await press('/', 'b', 'e', 'r', 'r', 'y', KEY.enter, KEY.ctrl('a'), KEY.enter)

    expect(result()).toEqual({ submitted: ['elderberry', 'huckleberry'] })
  })

  it('says so when the filter matches nothing', async () => {
    const { press, frame } = await multiselect({ searchable: true })

    await press('/', 'z')
    expect(frame()).toContain('No results.')

    await press(KEY.backspace)
    expect(frame()).toContain('Apple')
  })

  it('passes the ticked options to an info function', async () => {
    const { press, frame } = await multiselect({
      info: (picked) => `${picked.map((option) => option.label).join('+') || 'none'}`,
    })

    expect(frame()).toContain('none')

    await press(KEY.space, KEY.down, KEY.space)
    expect(frame()).toContain('Apple+Banana')
  })

  it('cancels with Ctrl-C, handing back the ticked labels', async () => {
    const { press, result } = await multiselect()

    await press(KEY.down, KEY.space, KEY.ctrl('c'))

    expect(result()).toEqual({ canceled: 'Banana' })
  })
})
