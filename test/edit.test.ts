import { describe, expect, it } from 'vite-plus/test'
import { type Edit, type EditKey, edit } from '../src/edit.js'
import { graphemes } from '../src/keys.js'

const NONE: EditKey = {
  ctrl: false,
  meta: false,
  leftArrow: false,
  rightArrow: false,
  home: false,
  end: false,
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

/** A Ctrl chord, the way one arriving alone is reported. */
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

  // `ctrl` is only set for a control character that arrives alone; coalesced, it comes raw.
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

  // A chord arriving alone is reported as its letter with `ctrl` set, not as the control code.
  it('never types the letter of a chord it has no use for', () => {
    expect(chord(at('ab'), 'g')).toBeNull()
    expect(chord(at('ab'), 'l')).toBeNull()
  })

  it('leaves keys that are not edits to the caller', () => {
    expect(edit(at('a'), '', NONE)).toBeNull()
    expect(edit(at('a'), 'x', { ...NONE, meta: true })).toBeNull()
    expect(edit(at('a'), '\u001B', NONE)).toBeNull()
    expect(edit(at('a'), '\r', NONE)).toBeNull()
  })

  it('jumps a word with Option-arrows in either form, and Ctrl-arrows', () => {
    const value = 'acme/new-app'

    expect(keys(at(value), { leftArrow: true, meta: true })).toEqual(at(value, 9))
    expect(
      keys(at(value), { leftArrow: true, meta: true }, { leftArrow: true, meta: true }),
    ).toEqual(at(value, 5))
    expect(keys(at(value, 0), { rightArrow: true, meta: true })).toEqual(at(value, 4))
    expect(keys(at(value, 4), { rightArrow: true, ctrl: true })).toEqual(at(value, 8))
    expect(keys(at(value), { leftArrow: true, ctrl: true })).toEqual(at(value, 9))

    // `ESC b` and `ESC f`, which reach the editor as the letter with Option held.
    expect(edit(at(value), 'b', { ...NONE, meta: true })).toEqual(at(value, 9))
    expect(edit(at(value, 0), 'f', { ...NONE, meta: true })).toEqual(at(value, 4))
  })

  it('stops a word jump at either end', () => {
    expect(keys(at('  ab', 1), { leftArrow: true, meta: true })).toEqual(at('  ab', 0))
    expect(keys(at('ab  ', 2), { rightArrow: true, meta: true })).toEqual(at('ab  ', 4))
  })

  it('takes Home and End to the ends of the line', () => {
    expect(keys(at('abc'), { home: true })).toEqual(at('abc', 0))
    expect(keys(at('abc', 0), { end: true })).toEqual(at('abc', 3))
  })

  it('keeps line movement to the line the cursor is on', () => {
    expect(chord(at('ab\ncd', 4), 'a')).toEqual(at('ab\ncd', 3))
    expect(chord(at('ab\ncd', 1), 'e')).toEqual(at('ab\ncd', 2))
  })

  it('deletes the word before the cursor with Option-Backspace', () => {
    expect(keys(at('acme/new-app'), { backspace: true, meta: true })).toEqual(at('acme/new-'))
    expect(keys(at('one two', 5), { backspace: true, meta: true })).toEqual(at('one wo', 4))
  })

  it('deletes the word after the cursor with Option-Delete and Alt-D', () => {
    expect(keys(at('one two', 3), { delete: true, meta: true })).toEqual(at('one', 3))
    expect(edit(at('one two', 0), 'd', { ...NONE, meta: true })).toEqual(at(' two', 0))
  })

  it('deletes to either end of the line with Ctrl-U and Ctrl-K', () => {
    expect(chord(at('abcd', 2), 'u')).toEqual(at('cd', 0))
    expect(chord(at('abcd', 2), 'k')).toEqual(at('ab', 2))
    expect(chord(at('ab\ncd\nef', 4), 'u')).toEqual(at('ab\nd\nef', 3))
    expect(chord(at('ab\ncd\nef', 4), 'k')).toEqual(at('ab\nc\nef', 4))
  })
})
