import { describe, expect, it } from 'vite-plus/test'
import { ctrl, graphemes, isCancel, isEnter, keystrokes } from '../src/keys.js'
import { clampIndex, thumbRow, windowFor, wrapIndex } from '../src/scroll.js'
import { blankAnswer, blankList, blankText, STOCK_REQUIRED, validator } from '../src/validate.js'

const PLAIN = { ctrl: false, meta: false }

describe('reading a stdin chunk', () => {
  it('splits a paste into graphemes, keeping emoji whole', () => {
    expect(keystrokes('ab👍🏽', PLAIN)).toEqual(['a', 'b', '👍🏽'])
    expect(graphemes('👨‍👩‍👧x')).toEqual(['👨‍👩‍👧', 'x'])
  })

  it('keeps a chord or a single key as one keystroke', () => {
    expect(keystrokes('a', PLAIN)).toEqual(['a'])
    expect(keystrokes('ab', { ctrl: true, meta: false })).toEqual(['ab'])
    expect(keystrokes('ab', { ctrl: false, meta: true })).toEqual(['ab'])
  })

  it('matches a Ctrl chord whether Ink parsed it or passed it raw', () => {
    expect(ctrl('w', { ctrl: true, meta: false }, 'w')).toBe(true)
    expect(ctrl('\u0017', PLAIN, 'w')).toBe(true)
    expect(ctrl('w', PLAIN, 'w')).toBe(false)
    expect(ctrl('\u0017', PLAIN, 'e')).toBe(false)
  })

  it('sees Ctrl-C even inside a longer chunk', () => {
    expect(isCancel('c', { ctrl: true, meta: false })).toBe(true)
    expect(isCancel('ab\u0003', PLAIN)).toBe(true)
    expect(isCancel('c', PLAIN)).toBe(false)
  })

  // A pty turns CR into CR+LF, and Ink reports that pair with no `return` flag.
  it('sees Enter as the flag, a CR or an LF', () => {
    expect(isEnter('', { return: true })).toBe(true)
    expect(isEnter('\r\n', { return: false })).toBe(true)
    expect(isEnter('\n', { return: false })).toBe(true)
    expect(isEnter('x', { return: false })).toBe(false)
  })
})

describe('a window onto a list', () => {
  it('wraps a step past either end and clamps a jump', () => {
    expect(wrapIndex(-1, 5)).toBe(4)
    expect(wrapIndex(5, 5)).toBe(0)
    expect(wrapIndex(3, 0)).toBe(0)
    expect(clampIndex(-3, 5)).toBe(0)
    expect(clampIndex(9, 5)).toBe(4)
  })

  it('scrolls by the least that brings the highlight into view', () => {
    expect(windowFor(2, 0, 5)).toEqual({ highlighted: 2, firstVisible: 0 })
    expect(windowFor(5, 0, 5)).toEqual({ highlighted: 5, firstVisible: 1 })
    expect(windowFor(1, 3, 5)).toEqual({ highlighted: 1, firstVisible: 1 })
  })

  it('puts the thumb at the ends only when the window is at them', () => {
    expect(thumbRow(5, 5, 0)).toBe(-1)
    expect(thumbRow(20, 5, 0)).toBe(0)
    expect(thumbRow(20, 5, 15)).toBe(4)
    expect(thumbRow(20, 5, 1)).toBeGreaterThan(0)
    expect(thumbRow(20, 5, 14)).toBeLessThan(4)
  })
})

describe('deciding whether an answer can be submitted', () => {
  it('allows a blank answer unless one is required', () => {
    expect(validator({ blank: blankText })('')).toBe('')
    expect(validator({ required: true, blank: blankText })('  ')).toBe(STOCK_REQUIRED)
    expect(validator({ required: 'Name it.', blank: blankText })('')).toBe('Name it.')
    expect(validator({ required: '', blank: blankText })('')).toBe(STOCK_REQUIRED)
  })

  it('checks the transformed value, so both rules see what is submitted', () => {
    const check = validator({
      required: true,
      blank: blankText,
      transform: (value: string) => value.trim(),
      validate: (value) => (value.includes(' ') ? 'No spaces.' : undefined),
    })

    expect(check(' ok ')).toBe('')
    expect(check('a b')).toBe('No spaces.')
  })

  it('knows what blank means for each kind of answer', () => {
    expect(blankList([])).toBe(true)
    expect(blankList(['a'])).toBe(false)
    expect(blankAnswer(false)).toBe(true)
    expect(blankAnswer(true)).toBe(false)
  })
})
