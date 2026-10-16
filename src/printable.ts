import { stripVTControlCharacters } from 'node:util'

// Everything below U+0020 except tab and newline, DEL, and the C1 range. A lone ESC or a C1 CSI
// that `stripVTControlCharacters` did not recognize as part of a sequence is still a control.
// Then the bidi embeddings, overrides and isolates, which reorder what a name reads as; the marks
// (U+200E, U+200F) and the joiner emoji need are left alone.
// oxlint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g

// oxlint-disable-next-line no-control-regex
const ANY_CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/

/**
 * A string with nothing in it a terminal would act on.
 *
 * Strings from outside reach the screen — a log line any visitor to a web app can put there,
 * command output, names from an API — and a terminal obeys what they carry: OSC 52 writes the clipboard,
 * OSC 8 draws a link that opens somewhere other than it says, a cursor move overwrites what
 * was printed above it, and a bidi override makes one name read as another. Whole sequences go first so their parameters do not linger as text.
 */
export function printable(text: string): string {
  if (!ANY_CONTROL.test(text)) {
    return text
  }

  return stripVTControlCharacters(text).replace(CONTROL, '')
}

/**
 * Text the CLI built itself and means to print as is, escape sequences and all — a colored marker,
 * say. `Text` leaves it alone where it would clean a plain string. Anything from outside that goes
 * into one has to be through `printable` first, since nothing downstream will check again.
 */
export class RawString {
  constructor(readonly value: string) {}

  toString(): string {
    return this.value
  }
}

export const raw = (value: string): RawString => new RawString(value)
