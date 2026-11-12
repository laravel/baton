import { codePoint, ctrl, graphemes, type ModifierKey } from './keys.js'

/** Editing a single line of text, shared by `TextInput` and the query line of `Search`. */

export type Edit = { value: string; cursor: number }

export type EditKey = ModifierKey & {
  leftArrow: boolean
  rightArrow: boolean
  home: boolean
  end: boolean
  backspace: boolean
  delete: boolean
}

/** Letters and numbers make a word; punctuation breaks one, so `a.b` deletes in two steps. */
const WORD = /[\p{L}\p{M}\p{N}]+/gu

/** Each word's first grapheme and the one just past its last, since the cursor counts graphemes. */
function words(value: string): { start: number; end: number }[] {
  return [...value.matchAll(WORD)].map((match) => {
    const start = graphemes(value.slice(0, match.index)).length

    return { start, end: start + graphemes(match[0]).length }
  })
}

/** The start of the word the cursor is in or after, as Option-Left and Ctrl-W both want. */
const wordLeft = (value: string, cursor: number): number =>
  words(value).findLast((word) => word.start < cursor)?.start ?? 0

/** The end of the word the cursor is in or before. */
const wordRight = (value: string, cursor: number): number =>
  words(value).find((word) => word.end > cursor)?.end ?? graphemes(value).length

/** The line the cursor is on, which for a single-line field is all of it. */
function line(characters: readonly string[], cursor: number): { start: number; end: number } {
  const start = characters.lastIndexOf('\n', cursor - 1) + 1
  const newline = characters.indexOf('\n', cursor)

  return { start, end: newline === -1 ? characters.length : newline }
}

const without = (
  characters: readonly string[],
  from: number,
  to: number,
  cursor: number,
): Edit => ({
  value: characters.slice(0, from).join('') + characters.slice(to).join(''),
  cursor,
})

/**
 * Applies one keystroke. Returns null when it is not an edit, so a caller can claim it.
 *
 * The keys are the shell's. Terminals disagree on what Option and Cmd send, so each movement
 * takes every form one arrives in: Option-Left is `ESC b` in Terminal.app and `ESC [1;3D` in
 * Ghostty, and Cmd-Left is Ctrl-A in most and Home in some.
 */
export function edit(current: Edit, input: string, key: EditKey): Edit | null {
  const characters = graphemes(current.value)
  const control = codePoint(input)
  const option = key.meta && !key.ctrl
  const { start, end } = line(characters, current.cursor)

  // Ctrl-Left and Ctrl-Right are the word jumps on Linux and Windows.
  if ((key.leftArrow && (key.meta || key.ctrl)) || (option && input === 'b')) {
    return { ...current, cursor: wordLeft(current.value, current.cursor) }
  }

  if ((key.rightArrow && (key.meta || key.ctrl)) || (option && input === 'f')) {
    return { ...current, cursor: wordRight(current.value, current.cursor) }
  }

  if (key.leftArrow || ctrl(input, key, 'b')) {
    return { ...current, cursor: Math.max(0, current.cursor - 1) }
  }

  if (key.rightArrow || ctrl(input, key, 'f')) {
    return { ...current, cursor: Math.min(characters.length, current.cursor + 1) }
  }

  if (key.home || ctrl(input, key, 'a')) {
    return { ...current, cursor: start }
  }

  if (key.end || ctrl(input, key, 'e')) {
    return { ...current, cursor: end }
  }

  if (ctrl(input, key, 'w') || (key.backspace && key.meta)) {
    const from = wordLeft(current.value, current.cursor)

    return without(characters, from, current.cursor, from)
  }

  if ((key.delete && key.meta) || (option && input === 'd')) {
    return without(
      characters,
      current.cursor,
      wordRight(current.value, current.cursor),
      current.cursor,
    )
  }

  // Cmd-Backspace, in the terminals that map it at all.
  if (ctrl(input, key, 'u')) {
    return without(characters, start, current.cursor, start)
  }

  if (ctrl(input, key, 'k')) {
    return without(characters, current.cursor, end, current.cursor)
  }

  if (key.backspace || control === 0x7f || control === 0x08) {
    if (current.cursor === 0) {
      return current
    }

    return {
      value:
        characters.slice(0, current.cursor - 1).join('') +
        characters.slice(current.cursor).join(''),
      cursor: current.cursor - 1,
    }
  }

  if (key.delete) {
    return {
      ...current,
      value:
        characters.slice(0, current.cursor).join('') +
        characters.slice(current.cursor + 1).join(''),
    }
  }

  // A chord that arrives alone comes as its letter with `ctrl` set, so the letter is no text.
  if (input === '' || key.meta || key.ctrl || (control !== undefined && control < 32)) {
    return null
  }

  return {
    value:
      characters.slice(0, current.cursor).join('') +
      input +
      characters.slice(current.cursor).join(''),
    cursor: current.cursor + graphemes(input).length,
  }
}
