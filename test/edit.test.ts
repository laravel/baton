import { describe, expect, it } from 'vite-plus/test'
import { type Edit, type EditKey, edit } from '../src/edit.js'
import { graphemes } from '../src/keys.js'

const NONE: EditKey = {
  ctrl: false,
  meta: false,
  leftArrow: false,
  rightArrow: false,
  backspace: false,
  delete: false,
}

/** The cursor counts graphemes, as the editor does, and defaults to the end. */
const at = (value: string, cursor = graphemes(value).length): Edit => ({ value, cursor })

/** Several keystrokes in a row; a `{…}` is a special key, anything else is typed. */
function keys(start: Edit, ...steps: (string | Partial<EditKey>)[]): Edit {
  let current = start

  for (const step of steps) {
    const next =
      typeof step === 'string' ? edit(current, step, NONE) : edit(current, '', { ...NONE, ...step })

    current = next ?? current
  }

  return current
}

/** A Ctrl chord, the way Ink reports one arriving alone. */
function chord(current: Edit, letter: string): Edit | null {
  return edit(current, letter, { ...NONE, ctrl: true })
}

describe('editing a line', () => {
  it('inserts at the cursor and moves past what was typed', () => {
    expect(keys(at('ac', 1), 'b')).toEqual(at('abc', 2))
    expect(keys(at(''), 'hello')).toEqual(at('hello'))
  })

  it('moves the cursor, stopping at either end', () => {
    expect(keys(at('ab'), { leftArrow: true }, { leftArrow: true }, { leftArrow: true })).toEqual(
      at('ab', 0),
    )
    expect(
      keys(at('ab', 0), { rightArrow: true }, { rightArrow: true }, { rightArrow: true }),
    ).toEqual(at('ab', 2))
  })

  it('takes the Emacs chords for moving', () => {
    expect(chord(at('abc'), 'a')).toEqual(at('abc', 0))
    expect(chord(at('abc', 0), 'e')).toEqual(at('abc', 3))
    expect(chord(at('abc'), 'b')).toEqual(at('abc', 2))
    expect(chord(at('abc', 0), 'f')).toEqual(at('abc', 1))
  })

  // Ink only sets `ctrl` for a control character that arrives alone; coalesced, it comes raw.
  it('reads a raw control character the same as the chord', () => {
    expect(edit(at('abc'), '\u0001', NONE)).toEqual(at('abc', 0))
  })

  it('backspaces before the cursor and deletes after it', () => {
    expect(keys(at('abc', 2), { backspace: true })).toEqual(at('ac', 1))
    expect(keys(at('abc', 1), { delete: true })).toEqual(at('ac', 1))
    expect(keys(at('abc', 0), { backspace: true })).toEqual(at('abc', 0))
    expect(keys(at('abc'), { delete: true })).toEqual(at('abc'))
  })

  it('treats DEL and BS as backspace, since terminals send either', () => {
    expect(edit(at('ab'), '\u007F', NONE)).toEqual(at('a'))
    expect(edit(at('ab'), '\u0008', NONE)).toEqual(at('a'))
  })

  it('counts an emoji cluster as one character everywhere', () => {
    const family = '👨‍👩‍👧'

    expect(keys(at(`a${family}`), { backspace: true })).toEqual(at('a'))
    expect(keys(at(`${family}b`), { leftArrow: true }, { leftArrow: true })).toEqual(
      at(`${family}b`, 0),
    )
    expect(keys(at(''), family)).toEqual(at(family, 1))
  })

  it('deletes the word before the cursor with Ctrl-W, stopping at punctuation', () => {
    expect(chord(at('deploy to prod'), 'w')).toEqual(at('deploy to ', 10))
    expect(chord(at('a.b'), 'w')).toEqual(at('a.', 2))
    expect(chord(at('one two', 3), 'w')).toEqual(at(' two', 0))
    expect(chord(at('', 0), 'w')).toEqual(at('', 0))
  })

  // Ink reports a chord arriving alone as its letter with `ctrl` set, not as the control code.
  it('never types the letter of a chord it has no use for', () => {
    expect(chord(at('ab'), 'k')).toBeNull()
    expect(chord(at('ab'), 'u')).toBeNull()
  })

  it('leaves keys that are not edits to the caller', () => {
    expect(edit(at('a'), '', NONE)).toBeNull()
    expect(edit(at('a'), 'x', { ...NONE, meta: true })).toBeNull()
    expect(edit(at('a'), '\u001B', NONE)).toBeNull()
    expect(edit(at('a'), '\r', NONE)).toBeNull()
  })
})
