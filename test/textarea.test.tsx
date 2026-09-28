import { afterEach, describe, expect, it } from 'vite-plus/test'
import { Textarea } from '../src/components/Textarea.js'
import { KEY, type Mounted, mount, outcome } from './support/keyboard.js'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

async function textarea(props: Partial<Parameters<typeof Textarea>[0]> = {}) {
  const result = outcome<string>()

  mounted = await mount(
    <Textarea
      label="Notes"
      width={40}
      onSubmit={result.onSubmit}
      onCancel={result.onCancel}
      {...props}
    />,
  )

  return { ...mounted, result: result.result }
}

const SUBMIT = KEY.ctrl('d')

describe('Textarea', () => {
  it('starts a new line on Enter and submits with Ctrl-D', async () => {
    const { press, frame, result } = await textarea()

    await press('one', KEY.enter)
    expect(result()).toBeUndefined()

    await press('two')
    expect(frame()).toContain('one')
    expect(frame()).toContain('two')

    await press(SUBMIT)
    expect(result()).toEqual({ submitted: 'one\ntwo' })
  })

  it('says how to submit', async () => {
    const { frame } = await textarea()

    expect(frame()).toContain('Ctrl+D to submit')
  })

  it('keeps a pasted block of lines whole', async () => {
    const { press, result } = await textarea()

    await press('first\nsecond\nthird', SUBMIT)

    expect(result()).toEqual({ submitted: 'first\nsecond\nthird' })
  })

  it('keeps text that arrives in the same read as Ctrl-D', async () => {
    const { press, result } = await textarea()

    await press('done\u0004')

    expect(result()).toEqual({ submitted: 'done' })
  })

  // The cursor opens at the start so a long default does not open scrolled out of view.
  it('opens with the cursor at the start of the default value', async () => {
    const { press, result } = await textarea({ defaultValue: 'world' })

    await press('hello ', SUBMIT)

    expect(result()).toEqual({ submitted: 'hello world' })
  })

  it('moves up and down a line, keeping the column', async () => {
    const { press, result } = await textarea({ defaultValue: 'abcd\nefgh' })

    await press(KEY.right, KEY.right, KEY.down, '1', KEY.up, '2', SUBMIT)

    expect(result()).toEqual({ submitted: 'abc2d\nef1gh' })
  })

  it('stops at the end of a shorter line when moving onto it', async () => {
    const { press, result } = await textarea({ defaultValue: 'abcdef\nxy' })

    await press(KEY.ctrl('e'), KEY.down, '!', SUBMIT)

    expect(result()).toEqual({ submitted: 'abcdef\nxy!' })
  })

  it('goes to the very start on up from the first line', async () => {
    const { press, result } = await textarea({ defaultValue: 'abc\ndef' })

    await press(KEY.right, KEY.right, KEY.up, '>', SUBMIT)

    expect(result()).toEqual({ submitted: '>abc\ndef' })
  })

  it('goes to the very end on down from the last line', async () => {
    const { press, result } = await textarea({ defaultValue: 'abc\ndef' })

    await press(KEY.down, KEY.down, '.', SUBMIT)

    expect(result()).toEqual({ submitted: 'abc\ndef.' })
  })

  it('moves across a line break with left and right', async () => {
    const { press, result } = await textarea({ defaultValue: 'ab\ncd' })

    await press(KEY.down, KEY.left, 'X', KEY.right, KEY.right, 'Y', SUBMIT)

    expect(result()).toEqual({ submitted: 'abX\ncYd' })
  })

  it('joins two lines when backspacing at the start of the second', async () => {
    const { press, result } = await textarea({ defaultValue: 'ab\ncd' })

    await press(KEY.down, KEY.backspace, SUBMIT)

    expect(result()).toEqual({ submitted: 'abcd' })
  })

  it('splits a line when Enter is pressed in the middle of it', async () => {
    const { press, result } = await textarea({ defaultValue: 'headtail' })

    await press(KEY.right, KEY.right, KEY.right, KEY.right, KEY.enter, SUBMIT)

    expect(result()).toEqual({ submitted: 'head\ntail' })
  })

  it('wraps a long line onto the next row', async () => {
    const { press, frame } = await textarea({ width: 20 })

    await press('aaaa bbbb cccc dddd eeee')

    const rows = frame().split('\n')

    expect(rows.some((row) => row.includes('aaaa bbbb cccc') && !row.includes('dddd'))).toBe(true)
    expect(rows.some((row) => row.includes('dddd eeee'))).toBe(true)
  })

  it('moves between wrapped rows of one line with up and down', async () => {
    const { press, result } = await textarea({ width: 20, defaultValue: 'aaaa bbbb cccc dddd' })

    await press(KEY.down, '_', SUBMIT)

    expect(result()).toEqual({ submitted: 'aaaa bbbb cccc _dddd' })
  })

  it('keeps the same height however much is typed', async () => {
    const { press, frame } = await textarea({ rows: 3 })
    const height = frame().split('\n').length

    await press('1', KEY.enter, '2', KEY.enter, '3', KEY.enter, '4', KEY.enter, '5')

    expect(frame().split('\n')).toHaveLength(height)
  })

  it('scrolls to keep the cursor line in view', async () => {
    const { press, frame } = await textarea({ rows: 3 })

    await press('L1', KEY.enter, 'L2', KEY.enter, 'L3', KEY.enter, 'L4', KEY.enter, 'L5')
    expect(frame()).toContain('L5')
    expect(frame()).not.toContain('L1')

    await press(KEY.up, KEY.up, KEY.up, KEY.up)
    expect(frame()).toContain('L1')
    expect(frame()).not.toContain('L5')
  })

  it('wraps to the width left once the scrollbar shows', async () => {
    const { press, frame } = await textarea({ width: 20, rows: 3 })

    await press('abcdefghijklmnopqr', KEY.enter, '1', KEY.enter, '2', KEY.enter, '3')
    await press(KEY.up, KEY.up, KEY.up, KEY.up)

    const rows = frame().split('\n')

    expect(rows.some((row) => row.includes('abcdefghijklmnopq┃'))).toBe(true)
    expect(rows.some((row) => /^│ +r +│/.test(row))).toBe(true)
  })

  // Wrapped narrower this would take four rows, but at full width it fits, so no bar is needed.
  it('keeps the full width when the text fits only without the scrollbar', async () => {
    const { press, frame } = await textarea({ width: 20, rows: 3 })

    await press('abcdefghijklmnopqr', KEY.enter, '1', KEY.enter, '2')

    expect(frame()).toContain('abcdefghijklmnopqr')
    expect(frame()).not.toContain('┃')
  })

  it('shows the placeholder only while empty', async () => {
    const { press, frame } = await textarea({ placeholder: 'Release notes' })

    expect(frame()).toContain('Release notes')

    await press('x')
    expect(frame()).not.toContain('Release notes')
  })

  it('refuses a blank answer when required, and says so', async () => {
    const { press, frame, result } = await textarea({ required: true })

    await press(' ', KEY.enter, ' ', SUBMIT)

    expect(result()).toBeUndefined()
    expect(frame()).toContain('Required.')
  })

  it('shows what validate says, and clears it once the value is fixed', async () => {
    const { press, frame, result } = await textarea({
      validate: (value) => (value.includes('\n') ? undefined : 'Write at least two lines.'),
    })

    await press('one', SUBMIT)
    expect(result()).toBeUndefined()
    expect(frame()).toContain('Write at least two lines.')

    await press(KEY.enter)
    expect(frame()).not.toContain('Write at least two lines.')

    await press('two', SUBMIT)
    expect(result()).toEqual({ submitted: 'one\ntwo' })
  })

  it('submits the transformed value', async () => {
    const { press, result } = await textarea({ transform: (value) => value.trim() })

    await press(KEY.enter, 'body', KEY.enter, SUBMIT)

    expect(result()).toEqual({ submitted: 'body' })
  })

  it('cancels with Ctrl-C, handing back what was typed', async () => {
    const { press, result } = await textarea()

    await press('draft', KEY.enter, 'more', KEY.ctrl('c'))

    expect(result()).toEqual({ canceled: 'draft\nmore' })
  })
})
