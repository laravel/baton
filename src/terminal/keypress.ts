/**
 * Turning what a terminal sends down stdin into keypresses.
 *
 * A read is rarely one key: a held arrow, a paste or a fast typist all arrive as one chunk, and an
 * escape sequence can be split across two reads. So a chunk is first cut into events — each escape
 * sequence whole, each run of text as it came, each backspace on its own — and each event is then
 * named. A lone ESC is held back briefly in case the rest of a sequence follows.
 *
 * The shape handed to a view is the one Ink's `useInput` used, `(input, key)`, so key handling
 * written against it carries over unchanged.
 */

export type Key = {
  upArrow: boolean
  downArrow: boolean
  leftArrow: boolean
  rightArrow: boolean
  pageUp: boolean
  pageDown: boolean
  home: boolean
  end: boolean
  return: boolean
  escape: boolean
  tab: boolean
  backspace: boolean
  delete: boolean
  ctrl: boolean
  shift: boolean
  meta: boolean
}

export type Keypress = { input: string; key: Key }

const ESCAPE = '\u001B'

/** How long a lone ESC waits for the rest of a sequence before it counts as the Escape key. */
export const ESCAPE_HOLD = 20

const KEY_NAMES: Record<string, string> = {
  OP: 'f1',
  OQ: 'f2',
  OR: 'f3',
  OS: 'f4',
  '[P': 'f1',
  '[Q': 'f2',
  '[R': 'f3',
  '[S': 'f4',
  '[11~': 'f1',
  '[12~': 'f2',
  '[13~': 'f3',
  '[14~': 'f4',
  '[[A': 'f1',
  '[[B': 'f2',
  '[[C': 'f3',
  '[[D': 'f4',
  '[[E': 'f5',
  '[15~': 'f5',
  '[17~': 'f6',
  '[18~': 'f7',
  '[19~': 'f8',
  '[20~': 'f9',
  '[21~': 'f10',
  '[23~': 'f11',
  '[24~': 'f12',
  '[A': 'up',
  '[B': 'down',
  '[C': 'right',
  '[D': 'left',
  '[E': 'clear',
  '[F': 'end',
  '[H': 'home',
  OA: 'up',
  OB: 'down',
  OC: 'right',
  OD: 'left',
  OE: 'clear',
  OF: 'end',
  OH: 'home',
  '[1~': 'home',
  '[2~': 'insert',
  '[3~': 'delete',
  '[4~': 'end',
  '[5~': 'pageup',
  '[6~': 'pagedown',
  '[[5~': 'pageup',
  '[[6~': 'pagedown',
  '[7~': 'home',
  '[8~': 'end',
  '[a': 'up',
  '[b': 'down',
  '[c': 'right',
  '[d': 'left',
  '[e': 'clear',
  '[2$': 'insert',
  '[3$': 'delete',
  '[5$': 'pageup',
  '[6$': 'pagedown',
  '[7$': 'home',
  '[8$': 'end',
  Oa: 'up',
  Ob: 'down',
  Oc: 'right',
  Od: 'left',
  Oe: 'clear',
  '[2^': 'insert',
  '[3^': 'delete',
  '[5^': 'pageup',
  '[6^': 'pagedown',
  '[7^': 'home',
  '[8^': 'end',
  '[Z': 'tab',
}

/** Keys that are not text, so they bring no `input` with them. */
const NOT_TEXT = new Set([...Object.values(KEY_NAMES), 'backspace'])

const SHIFTED = new Set([
  '[a',
  '[b',
  '[c',
  '[d',
  '[e',
  '[2$',
  '[3$',
  '[5$',
  '[6$',
  '[7$',
  '[8$',
  '[Z',
])
const CONTROLLED = new Set(['Oa', 'Ob', 'Oc', 'Od', 'Oe', '[2^', '[3^', '[5^', '[6^', '[7^', '[8^'])

// oxlint-disable-next-line no-control-regex
const META_KEY = /^\u001B([a-zA-Z0-9])$/
// oxlint-disable-next-line no-control-regex
const FUNCTION_KEY = /^(?:\u001B+)(O|N|\[|\[\[)(?:(\d+)(?:;(\d+))?([~^$])|(?:1;)?(\d+)?([a-zA-Z]))/

type Named = { name: string; ctrl: boolean; meta: boolean; shift: boolean; sequence: string }

function name(sequence: string): Named {
  const named: Named = { name: '', ctrl: false, meta: false, shift: false, sequence }
  let parts: RegExpExecArray | null

  if (sequence === '\r' || sequence === '\u001B\r') {
    named.name = 'return'
    named.meta = sequence.length === 2
  } else if (sequence === '\n') {
    named.name = 'enter'
  } else if (sequence === '\t') {
    named.name = 'tab'
  } else if (
    sequence === '\b' ||
    sequence === '\u001B\b' ||
    sequence === '\u007F' ||
    sequence === '\u001B\u007F'
  ) {
    named.name = 'backspace'
    named.meta = sequence.startsWith(ESCAPE)
  } else if (sequence === ESCAPE || sequence === `${ESCAPE}${ESCAPE}`) {
    named.name = 'escape'
    named.meta = sequence.length === 2
  } else if (sequence === ' ' || sequence === '\u001B ') {
    named.name = 'space'
    named.meta = sequence.length === 2
  } else if (sequence.length === 1 && sequence <= '\u001A') {
    named.name = String.fromCodePoint(sequence.codePointAt(0)! + 96)
    named.ctrl = true
  } else if (sequence.length === 1 && sequence >= '0' && sequence <= '9') {
    named.name = 'number'
  } else if (sequence.length === 1 && sequence >= 'a' && sequence <= 'z') {
    named.name = sequence
  } else if (sequence.length === 1 && sequence >= 'A' && sequence <= 'Z') {
    named.name = sequence.toLowerCase()
    named.shift = true
  } else if ((parts = META_KEY.exec(sequence))) {
    named.name = (parts[1] ?? '').toLowerCase()
    named.meta = true
    named.shift = /^[A-Z]$/.test(parts[1] ?? '')
  } else if ((parts = FUNCTION_KEY.exec(sequence))) {
    const code = [parts[1], parts[2], parts[4], parts[6]].filter(Boolean).join('')
    const modifier = Number(parts[3] || parts[5] || 1) - 1

    named.meta = sequence.startsWith(`${ESCAPE}${ESCAPE}`) || (modifier & 10) !== 0
    named.ctrl = CONTROLLED.has(code) || (modifier & 4) !== 0
    named.shift = SHIFTED.has(code) || (modifier & 1) !== 0
    named.name = KEY_NAMES[code] ?? ''
  }

  return named
}

/** One event, named and turned into the `(input, key)` a view handles. */
export function keypress(sequence: string): Keypress {
  const named = name(sequence)
  const key: Key = {
    upArrow: named.name === 'up',
    downArrow: named.name === 'down',
    leftArrow: named.name === 'left',
    rightArrow: named.name === 'right',
    pageUp: named.name === 'pageup',
    pageDown: named.name === 'pagedown',
    home: named.name === 'home',
    end: named.name === 'end',
    return: named.name === 'return',
    escape: named.name === 'escape',
    tab: named.name === 'tab',
    backspace: named.name === 'backspace',
    delete: named.name === 'delete',
    ctrl: named.ctrl,
    shift: named.shift,
    meta: named.meta,
  }

  let input = named.ctrl ? named.name : named.sequence

  if (NOT_TEXT.has(named.name)) {
    input = ''
  }

  // What is left of a sequence nothing recognized, such as a flushed `ESC [`.
  if (input.startsWith(ESCAPE)) {
    input = input.slice(1)
  }

  if (input.length === 1 && /[A-Z]/.test(input)) {
    key.shift = true
  }

  return { input, key }
}

type Parsed = { sequence: string; next: number } | 'pending' | undefined

const isParameter = (byte: number): boolean => byte >= 0x30 && byte <= 0x3f
const isIntermediate = (byte: number): boolean => byte >= 0x20 && byte <= 0x2f
const isFinal = (byte: number): boolean => byte >= 0x40 && byte <= 0x7e

function csi(input: string, start: number, prefix: number): Parsed {
  const payload = start + prefix + 1

  for (let index = payload; index < input.length; index++) {
    const byte = input.codePointAt(index) ?? 0

    if (isParameter(byte) || isIntermediate(byte) || (byte === 0x5b && index === payload)) {
      continue
    }

    return isFinal(byte) ? { sequence: input.slice(start, index + 1), next: index + 1 } : undefined
  }

  return 'pending'
}

function control(input: string, start: number, prefix: number): Parsed {
  const type = input[start + prefix]

  if (type === undefined) {
    return 'pending'
  }

  if (type === '[') {
    return csi(input, start, prefix)
  }

  if (type === 'O') {
    const next = start + prefix + 2

    if (next > input.length) {
      return 'pending'
    }

    return isFinal(input.codePointAt(next - 1) ?? 0)
      ? { sequence: input.slice(start, next), next }
      : undefined
  }

  return undefined
}

function escapeSequence(input: string, at: number): Parsed {
  if (at === input.length - 1) {
    return 'pending'
  }

  if (input[at + 1] === ESCAPE) {
    if (at + 2 >= input.length) {
      return 'pending'
    }

    const doubled = control(input, at, 2)

    return doubled ?? { sequence: input.slice(at, at + 2), next: at + 2 }
  }

  const sequence = control(input, at, 1)

  if (sequence !== undefined) {
    return sequence
  }

  const point = input.codePointAt(at + 1) ?? 0
  const next = at + 1 + (point > 0xffff ? 2 : 1)

  return { sequence: input.slice(at, next), next }
}

/** Backspace bytes become events of their own: a held backspace arrives as a run of them. */
function splitBackspaces(text: string, events: string[]): void {
  let start = 0

  for (let index = 0; index < text.length; index++) {
    if (text[index] === '\u007F' || text[index] === '\b') {
      if (index > start) {
        events.push(text.slice(start, index))
      }

      events.push(text[index] ?? '')
      start = index + 1
    }
  }

  if (start < text.length) {
    events.push(text.slice(start))
  }
}

/** Cuts reads into events, holding back an escape sequence until the rest of it arrives. */
export function createParser(): {
  push: (chunk: string) => string[]
  /** A lone ESC waiting for more, which `flush` gives up on after `ESCAPE_HOLD`. */
  pending: () => boolean
  flush: () => string | undefined
} {
  let held = ''

  return {
    push: (chunk) => {
      const input = held + chunk
      const events: string[] = []
      let index = 0

      held = ''

      while (index < input.length) {
        const at = input.indexOf(ESCAPE, index)

        if (at === -1) {
          splitBackspaces(input.slice(index), events)

          break
        }

        if (at > index) {
          splitBackspaces(input.slice(index, at), events)
        }

        const parsed = escapeSequence(input, at)

        if (parsed === 'pending' || parsed === undefined) {
          held = input.slice(at)

          break
        }

        events.push(parsed.sequence)
        index = parsed.next
      }

      return events
    },
    pending: () => held.startsWith(ESCAPE),
    flush: () => {
      const flushed = held === '' ? undefined : held

      held = ''

      return flushed
    },
  }
}
