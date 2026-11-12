import stringWidth from 'string-width'
import supportsHyperlinks from 'supports-hyperlinks'
import type { CalloutContent, CalloutElement, CalloutLink } from '../callout.js'
import { glyph } from '../glyphs.js'
import { printable } from '../printable.js'
import { contentWidth, titledBox } from '../render/box.js'
import { gutter } from '../render/gutter.js'
import { stack, width as measure, wrap, type Lines } from '../render/lines.js'
import { prose } from '../render/spans.js'
import { paint, type Color } from '../render/style.js'
import { longestToken } from '../wrap.js'

/**
 * A titled block of prose, lists and links — the long-form sibling of a note, which is one line.
 *
 * No `⚠` in the title. Status is the rail glyph, the way a note does it, and the border stays the
 * rail's color — it belongs to the timeline, not to the block. The title carries the color
 * instead.
 */
export type CalloutType = 'info' | 'success' | 'warning' | 'error'

const BULLET = '· '
const BULLET_WIDTH = stringWidth(BULLET)

/** The same four the glyph table gives a note, so a box and a line mean the same thing. */
const TYPES: Record<CalloutType, { symbol: string; color: Color }> = {
  info: { symbol: glyph.dot, color: 'cyan' },
  success: { symbol: glyph.success, color: 'green' },
  warning: { symbol: glyph.warning, color: 'yellow' },
  error: { symbol: glyph.failure, color: 'red' },
}

/** A marker in a fixed column and the text beside it, so a wrapped line lands under the text. */
function item(marker: string, text: string, width: number): Lines {
  const indent = measure(marker)

  return prose(text, width - indent, { columns: width - indent }).map(
    (line, index) => `${index === 0 ? paint(marker, { dim: true }) : ' '.repeat(indent)}${line}`,
  )
}

/** As `item`, with a link in place of the text. */
function linkItem(marker: string, value: CalloutLink, width: number): Lines {
  const indent = measure(marker)

  return link(value.url, value.label, width - indent).map(
    (line, index) => `${index === 0 ? paint(marker, { dim: true }) : ' '.repeat(indent)}${line}`,
  )
}

function list(
  items: readonly string[],
  spaced: boolean,
  marker: (index: number) => string,
  width: number,
): Lines {
  return stack(
    items.map((text, index) => item(marker(index), text, width)),
    spaced ? 1 : 0,
  )
}

function element(part: CalloutElement, width: number): Lines {
  if (part.kind === 'heading') {
    return wrap(paint(part.text, { bold: true }), width)
  }

  if (part.kind === 'bullets') {
    return list(part.items, part.spaced, () => BULLET, width)
  }

  if (part.kind === 'steps') {
    const markerWidth = stringWidth(`${part.items.length}.`)

    return list(
      part.items,
      part.spaced,
      (index) => `${`${index + 1}.`.padStart(markerWidth)} `,
      width,
    )
  }

  if (part.kind === 'pairs') {
    const widest = Math.max(0, ...part.items.map(([key]) => stringWidth(key)))

    return part.items.flatMap(([key, value]) => {
      const marker = `${key.padEnd(widest)}  `

      return typeof value === 'string' ? item(marker, value, width) : linkItem(marker, value, width)
    })
  }

  return link(part.url, part.label, width)
}

/**
 * Underlined as well as cyan. A bare URL announces itself; a label like `Release notes` does
 * not, and a terminal that hangs a hyperlink off it gives no hint of its own — so the text has to
 * say it is one.
 */
function link(url: string, label: string | undefined, width: number): Lines {
  if (supportsHyperlinks.stdout) {
    // OSC 8 around each line once it is wrapped, so its bytes never count towards the width and a
    // label that wraps becomes one link per line rather than a broken one. An ESC or BEL in the
    // URL would end the sequence early and print the rest as text.
    return wrap(paint(label ?? url, { color: 'cyan', underline: true }), width).map(
      (line) => `\u001B]8;;${printable(url)}\u001B\\${line}\u001B]8;;\u001B\\`,
    )
  }

  // `label url` on one line only while it fits; given a line to itself the URL breaks only if it is
  // genuinely longer than the box, since half a URL cannot be copied.
  const together = label === undefined ? url : `${label} ${url}`

  if (label !== undefined && stringWidth(together) > width) {
    return [
      ...wrap(paint(label, { color: 'cyan', underline: true }), width),
      ...wrap(paint(url, { color: 'cyan', dim: true }), width),
    ]
  }

  const shown =
    label === undefined
      ? paint(url, { color: 'cyan', underline: true })
      : `${paint(label, { color: 'cyan', underline: true })}${paint(' ', { color: 'cyan' })}${paint(url, { color: 'cyan', dim: true })}`

  return wrap(shown, width)
}

/**
 * The content width this callout needs if nothing in it is to be cut — the widest unbreakable
 * token, plus whatever marker sits in front of it. The caller grows the box to it when the
 * terminal has room.
 */
export function calloutMeasure(content: readonly CalloutContent[]): number {
  const needed = content.map((part) => {
    if (typeof part === 'string') {
      return longestToken(part)
    }

    if (part.kind === 'heading') {
      return longestToken(part.text)
    }

    if (part.kind === 'bullets') {
      return Math.max(0, ...part.items.map((text) => longestToken(text) + BULLET_WIDTH))
    }

    if (part.kind === 'steps') {
      const marker = stringWidth(`${part.items.length}.`) + 1

      return Math.max(0, ...part.items.map((text) => longestToken(text) + marker))
    }

    if (part.kind === 'pairs') {
      const keys = Math.max(0, ...part.items.map(([key]) => stringWidth(key))) + 2

      return Math.max(
        0,
        ...part.items.map(
          ([, value]) =>
            (typeof value === 'string' ? longestToken(value) : stringWidth(value.url)) + keys,
        ),
      )
    }

    // The URL gets a line of its own when the label will not fit beside it, so the URL alone is
    // what has to be accommodated.
    return stringWidth(part.url)
  })

  return Math.max(0, ...needed)
}

export function callout(options: {
  label: string
  content: readonly CalloutContent[]
  type?: CalloutType | undefined
  info?: string | undefined
  width: number
}): Lines {
  const { symbol, color } = TYPES[options.type ?? 'info']
  const inner = contentWidth(options.width)

  const parts = options.content.map((part) =>
    typeof part === 'string' ? prose(part, inner, { columns: inner }) : element(part, inner),
  )

  return gutter(
    titledBox(stack(parts, 1), {
      title: options.label,
      titleColor: color,
      footer: options.info,
      width: options.width,
    }),
    { symbol, box: true },
  )
}
