import { lexer, type Token, type Tokens } from 'marked'
import stringWidth from 'string-width'
import supportsHyperlinks from 'supports-hyperlinks'
import { computeColumnWidths } from './column-widths.js'
import { canHighlight, highlight } from './highlight.js'
import { printable, raw } from './printable.js'
import { titledBox, closedContentWidth } from './render/box.js'
import { padEnd, rule, wrap, type Lines } from './render/lines.js'
import { paint, type Color, type Style } from './render/style.js'
import { expandTabs, wrapLines } from './wrap.js'

/**
 * A markdown document drawn for a terminal: a page of docs, release notes, a README.
 *
 * `marked` parses; everything drawn here is Baton's own styling, so a document reads like the rest
 * of the timeline — code spans cyan, links cyan and underlined, code highlighted where the CLI
 * registered the language. Its own entry, so a CLI that never shows markdown never loads a parser.
 *
 * Every string from the document goes through `paint`, so a page from a server can't write escape
 * sequences to the terminal any more than an API value can.
 */
export type MarkdownOptions = {
  /** Every column the document may use. */
  width: number
  /**
   * Where the document's links start, so the URL shown or linked is one that opens. A docs site
   * writes `/compute` meaning its own root, not the host's, so a leading slash joins onto this.
   */
  root?: string | undefined
  /** Whether links are drawn as OSC 8 hyperlinks. Defaults to what the terminal supports. */
  hyperlinks?: boolean | undefined
  /** The link to draw as focused, counted from 0 in document order, as `links` lists them. */
  focus?: number | undefined
}

/**
 * A link in a drawn document: where it goes, what it says, and the line it starts on, or -1 for one
 * that did not land on a line of its own (a word too wide for the line, broken at characters).
 */
export type DocumentLink = { href: string; label: string; line: number }

/** A heading in a drawn document, by the slug an anchor names it with (`#scale-to-zero`). */
export type DocumentHeading = { slug: string; text: string; line: number }

export type MarkdownDocument = {
  lines: Lines
  links: DocumentLink[]
  headings: DocumentHeading[]
}

export const markdown = (source: string, options: MarkdownOptions): Lines =>
  markdownDocument(source, options).lines

/**
 * The document, and where its links and headings landed: what a reader needs to move through it,
 * following a link or jumping to an anchor.
 *
 * Each link and heading is marked with an escape sequence of our own as it is drawn, and the marks
 * are read off the finished lines and taken out. Lists, quotes and tables each move a line, so
 * where something lands is only known once every block is assembled. The page itself can't forge
 * a mark: everything from it goes through `printable`, which drops escape sequences.
 */
export function markdownDocument(source: string, options: MarkdownOptions): MarkdownDocument {
  const context: Context = {
    root: options.root,
    hyperlinks: options.hyperlinks ?? supportsHyperlinks.stdout,
    focus: options.focus,
    links: [],
    slugs: new Map(),
  }

  const drawn = blocks(lexer(printable(source)), Math.max(10, options.width), context)
  const headings: DocumentHeading[] = []

  const lines = drawn.map((text, line) =>
    text.replace(MARK, (_, kind: string, value: string) => {
      if (kind === 'l') {
        const link = context.links[Number(value)]

        if (link !== undefined && link.line === undefined) {
          link.line = line
        }
      } else {
        const [slug = '', ...text] = value.split(' ')

        headings.push({ slug, text: text.join(' '), line })
      }

      return ''
    }),
  )

  // In the order the links were drawn, which is what `focus` counts, rather than the order their
  // lines come in: a table cell's link can wrap below the next cell's.
  const links = context.links.map(({ href, label, line }) => ({ href, label, line: line ?? -1 }))

  return { lines, links, headings }
}

type Context = {
  root: string | undefined
  hyperlinks: boolean
  focus: number | undefined
  /** Every link drawn so far, in document order. */
  links: { href: string; label: string; line?: number }[]
  /** How often each heading slug has been used, so a repeat gets `-1`, `-2` as GitHub's do. */
  slugs: Map<string, number>
}

// oxlint-disable-next-line no-control-regex
const MARK = /\u001B\]baton;([lh])([^\u001B]*)\u001B\\/g

const mark = (kind: 'l' | 'h', value: string): string => `\u001B]baton;${kind}${value}\u001B\\`

/**
 * A run of text in one style. `atomic` keeps it on one line however many words it holds — a code
 * span, which is copied out whole — unless it is wider than the line itself.
 */
type Segment = {
  text: string
  style: Style
  /** The link this text is the label of, so the spaces between its words join it. */
  link?: string | undefined
  /** Which link, in document order, so its first line can be found once the page is drawn. */
  index?: number | undefined
  /** Set where the terminal takes hyperlinks: the label is drawn as one. */
  href?: string | undefined
  atomic?: boolean
  /** Already drawn: a piece of a word too wide for the line, broken at characters. */
  drawn?: string | undefined
}

/** What a line is filled with: the pieces of one word, each keeping its own style. */
type Word = Segment[]

const BULLET = '•'
const QUOTE = paint('│', { color: 'gray' })

function blocks(tokens: readonly Token[], width: number, context: Context): Lines {
  const drawn = tokens
    .map((token) => block(token, width, context))
    .filter((lines) => lines.length > 0)

  return drawn.flatMap((lines, index) => (index === 0 ? lines : ['', ...lines]))
}

function block(token: Token, width: number, context: Context): Lines {
  switch (token.type) {
    case 'heading':
      return heading(token as Tokens.Heading, width, context)
    case 'paragraph':
    case 'text':
      return paragraph(token as Tokens.Paragraph, width, context)
    case 'code':
      return code(token as Tokens.Code, width)
    case 'list':
      return list(token as Tokens.List, width, context)
    case 'blockquote':
      return quote(token as Tokens.Blockquote, width, context)
    case 'table':
      return table(token as Tokens.Table, width, context)
    case 'hr':
      return [rule(width)]
    case 'html':
      return html(token as Tokens.HTML, width, context)
    default:
      return []
  }
}

/**
 * The page's title is a bar, as the timeline's own title is cyan; sections are bold cyan; anything
 * deeper is bold. Three levels are all a reader can tell apart in one typeface.
 */
function heading(token: Tokens.Heading, width: number, context: Context): Lines {
  const style: Style =
    token.depth === 1
      ? { color: 'black', background: 'cyan', bold: true }
      : token.depth === 2
        ? { color: 'cyan', bold: true }
        : { bold: true }

  const text = plain(token.tokens)
  const anchor = mark('h', `${slugFor(text, context)} ${text}`)

  const lines =
    token.depth === 1
      ? wrap(text, width - 2).map((line) => paint(` ${line} `, style))
      : fill(words(inline(token.tokens, style, context)), width)

  return lines.map((line, index) => (index === 0 ? `${anchor}${line}` : line))
}

/**
 * The anchor a heading answers to, the way GitHub and most docs sites make one: lowercase,
 * punctuation dropped, each space a hyphen, and a repeat numbered.
 */
function slugFor(text: string, context: Context): string {
  const base = text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-')
  const seen = context.slugs.get(base) ?? 0

  context.slugs.set(base, seen + 1)

  return seen === 0 ? base : `${base}-${seen}`
}

function paragraph(token: Tokens.Paragraph | Tokens.Text, width: number, context: Context): Lines {
  const tokens = token.tokens ?? [{ type: 'text', raw: token.text, text: token.text }]

  return fill(words(inline(tokens, {}, context)), width)
}

const ALERTS: Record<string, { label: string; color: Color }> = {
  NOTE: { label: 'Note', color: 'cyan' },
  TIP: { label: 'Tip', color: 'green' },
  IMPORTANT: { label: 'Important', color: 'magenta' },
  WARNING: { label: 'Warning', color: 'yellow' },
  CAUTION: { label: 'Caution', color: 'red' },
}

/**
 * A quote hangs off a gray bar. GitHub's alerts (`> [!NOTE]`) are quotes by syntax only: the
 * marker becomes a label and the bar takes its color, so a warning reads as one.
 */
function quote(token: Tokens.Blockquote, width: number, context: Context): Lines {
  const marker = /^\s*\[!(\w+)\]\s*(?:\n|$)/.exec(token.text)
  const alert = marker === null ? undefined : ALERTS[marker[1]?.toUpperCase() ?? '']

  if (marker === null || alert === undefined) {
    return blocks(token.tokens, width - 2, context).map((line) => `${QUOTE} ${line}`)
  }

  const body = blocks(lexer(token.text.slice(marker[0].length)), width - 2, context)
  const bar = paint('│', { color: alert.color })

  return [paint(alert.label, { color: alert.color, bold: true }), ...body].map(
    (line) => `${bar} ${line}`,
  )
}

/**
 * In a closed box with the language as its title, since a page has no rail to hang one from.
 * Wrapped before highlighting, as `codeBlock` does, or the escapes would count as width.
 */
function code(token: Tokens.Code, width: number): Lines {
  const inner = closedContentWidth(width)
  const source = expandTabs(token.text).replace(/\n+$/, '')
  const wrapped = wrapLines(source, inner)
    .map((line) => line.text)
    .join('\n')

  const language = token.lang?.split(/\s/)[0] ?? ''
  const colored = language !== '' && canHighlight(language) ? highlight(wrapped, language) : wrapped

  return titledBox(
    colored.split('\n').map((line) => paint(raw(line))),
    { title: language, width, closed: true },
  )
}

function list(token: Tokens.List, width: number, context: Context): Lines {
  const start = typeof token.start === 'number' ? token.start : 1
  const markers = token.items.map((_, index) => (token.ordered ? `${start + index}.` : BULLET))
  const indent = Math.max(...markers.map((marker) => stringWidth(marker))) + 1

  const items = token.items.map((item, index) => {
    const checkbox = item.task ? (item.checked === true ? '[x] ' : '[ ] ') : ''
    const body = blocks(item.tokens, width - indent - checkbox.length, context)
    const marker = paint(padEnd(markers[index] ?? '', indent), { color: 'cyan' })

    return body.map((line, row) =>
      row === 0 ? `${marker}${checkbox}${line}` : `${' '.repeat(indent + checkbox.length)}${line}`,
    )
  })

  return items.flatMap((lines, index) => (index === 0 || !token.loose ? lines : ['', ...lines]))
}

/**
 * Columns sized the way a data table's are, then each cell wrapped within its column rather than
 * cut, since a docs table is read, not scanned.
 */
function table(token: Tokens.Table, width: number, context: Context): Lines {
  const count = token.header.length
  const separator = paint(' │ ', { color: 'gray' })
  const available = width - (count - 1) * 3

  // Measured as drawn: without hyperlinks a link's URL follows its label and needs the room.
  const measure = (cell: Tokens.TableCell): string => plain(cell.tokens, context.hyperlinks)
  const headers = token.header.map(measure)
  const rows = token.rows.map((row) => row.map(measure))
  const widths = computeColumnWidths(headers, rows, count, available).map((column) =>
    Math.max(1, column),
  )

  const draw = (cells: readonly Tokens.TableCell[], style: Style): Lines => {
    const columns = cells.map((cell, index) =>
      fill(words(inline(cell.tokens, style, context)), widths[index] ?? 1),
    )
    const height = Math.max(1, ...columns.map((lines) => lines.length))

    return Array.from({ length: height }, (_, row) =>
      columns
        .map((lines, index) => {
          const line = lines[row] ?? ''

          return index === columns.length - 1 ? line : padEnd(line, widths[index] ?? 1)
        })
        .join(separator)
        .trimEnd(),
    )
  }

  const divider = widths
    .map((column) => paint('─'.repeat(column), { color: 'gray' }))
    .join(paint('─┼─', { color: 'gray' }))

  return [
    ...draw(token.header, { bold: true }),
    divider,
    ...token.rows.flatMap((row) => draw(row, {})),
  ]
}

/** Tags are dropped and what they wrapped is kept: MDX components carry prose of their own. */
function html(token: Tokens.HTML, width: number, context: Context): Lines {
  const text = token.text.replace(/<[^>]*>/g, '').trim()

  if (text === '') {
    return []
  }

  return blocks(lexer(text), width, context)
}

function inline(tokens: readonly Token[], style: Style, context: Context): Segment[] {
  return tokens.flatMap((token): Segment[] => {
    switch (token.type) {
      case 'strong':
        return inline((token as Tokens.Strong).tokens, { ...style, bold: true }, context)
      case 'em':
        return inline((token as Tokens.Em).tokens, { ...style, italic: true }, context)
      case 'del':
        return inline((token as Tokens.Del).tokens, { ...style, strikethrough: true }, context)
      case 'codespan':
        // Entities in code are literal: `&amp;` in a code span means those five characters.
        return [
          {
            text: (token as Tokens.Codespan).text,
            style: { ...style, color: 'cyan' },
            atomic: true,
          },
        ]
      case 'link':
        return link(token as Tokens.Link, style, context)
      case 'image': {
        const alt = (token as Tokens.Image).text

        return [{ text: alt === '' ? '[image]' : `[${alt}]`, style: { ...style, dim: true } }]
      }
      case 'br':
        return [{ text: '\n', style }]
      case 'html':
        return []
      case 'text':
      case 'escape': {
        const text = token as Tokens.Text

        return text.tokens === undefined
          ? [{ text: decode(text.text), style }]
          : inline(text.tokens, style, context)
      }
      default:
        return 'text' in token && typeof token.text === 'string'
          ? [{ text: decode(token.text), style }]
          : []
    }
  })
}

/**
 * Cyan and underlined, and an OSC 8 hyperlink where the terminal takes one. Where it can't, the
 * URL follows the label dim, as a callout's link does, so it can still be copied.
 */
function link(token: Tokens.Link, style: Style, context: Context): Segment[] {
  const href = resolve(token.href, context.root)
  const index = context.links.length
  const focused = index === context.focus

  context.links.push({ href, label: '' })

  const label = inline(
    token.tokens,
    { ...style, color: 'cyan', underline: true, inverse: focused || style.inverse },
    context,
  ).map((segment) => ({
    ...segment,
    link: href,
    index,
    href: context.hyperlinks ? href : undefined,
  }))

  const entry = context.links[index]

  if (entry !== undefined) {
    entry.label = plainSegments(label)
  }

  if (context.hyperlinks || token.autolink === true || plainSegments(label) === token.href) {
    return label
  }

  return [
    ...label,
    { text: ' ', style },
    { text: href, style: { color: 'cyan', dim: true }, atomic: true },
  ]
}

const resolve = (href: string, root: string | undefined): string => {
  // A scheme, an anchor, or `//host/path`, which keeps the page's scheme: none of them is a path.
  if (
    root === undefined ||
    /^[a-z][a-z0-9+.-]*:/i.test(href) ||
    href.startsWith('#') ||
    href.startsWith('//')
  ) {
    return href
  }

  const base = root.replace(/\/+$/, '')

  try {
    return href.startsWith('/') ? `${base}${href}` : new URL(href, `${base}/`).toString()
  } catch {
    return href
  }
}

/** Segments cut into words. Punctuation after a bold word or a link stays with it. */
function words(segments: readonly Segment[]): Word[] {
  const result: Word[] = []
  let current: Word = []
  /** Whether the next piece joins the current word or starts after a space. */
  let open = false

  const finish = (): void => {
    if (current.length > 0) {
      result.push(current)
    }

    current = []
    open = false
  }

  for (const segment of segments) {
    if (segment.text === '\n') {
      finish()
      result.push([{ text: '\n', style: {} }])

      continue
    }

    if (segment.atomic === true) {
      if (!open) {
        finish()
      }

      current.push(segment)
      open = true

      continue
    }

    const parts = segment.text.split(/(\s+)/)

    for (const part of parts) {
      if (part === '') {
        continue
      }

      if (/^\s+$/.test(part)) {
        finish()

        continue
      }

      if (!open) {
        finish()
      }

      current.push({ ...segment, text: part })
      open = true
    }
  }

  finish()

  return result
}

/**
 * Greedy fill. Each piece is painted on its own, so no style runs past a line's end, and then a
 * link's words on one line are joined back into one link: the space between two words of the same
 * label is underlined with them, and the whole run is one hyperlink rather than one per word.
 */
function fill(all: readonly Word[], width: number): Lines {
  const lines: Segment[][] = []
  let line: Segment[] = []
  let used = 0

  const flush = (): void => {
    lines.push(line)
    line = []
    used = 0
  }

  const space = (next: Segment | undefined): Segment => {
    const previous = line.at(-1)
    const joins = previous?.link !== undefined && previous.link === next?.link

    return joins ? { ...previous, text: ' ', drawn: undefined } : { text: ' ', style: {} }
  }

  for (const word of all) {
    if (word[0]?.text === '\n') {
      flush()

      continue
    }

    const size = word.reduce((total, piece) => total + stringWidth(piece.text), 0)

    if (used > 0 && used + 1 + size > width) {
      flush()
    }

    if (size > width) {
      // Only something wider than the whole line is broken, and then at characters.
      for (const piece of wrap(drawLine(word), width)) {
        if (used > 0) {
          flush()
        }

        line = [{ text: '', style: {}, drawn: piece }]
        used = stringWidth(piece)
      }

      continue
    }

    if (used > 0) {
      line.push(space(word[0]))
    }

    line.push(...word)
    used += (used > 0 ? 1 : 0) + size
  }

  if (line.length > 0 || lines.length === 0) {
    flush()
  }

  return lines.map((pieces) => drawLine(pieces))
}

/** Pieces in a row, with each run that shares a hyperlink wrapped in one. */
function drawLine(pieces: readonly Segment[]): string {
  let out = ''
  let index = 0

  while (index < pieces.length) {
    const href = pieces[index]?.href
    let end = index + 1

    while (href !== undefined && end < pieces.length && pieces[end]?.href === href) {
      end += 1
    }

    const run = pieces
      .slice(index, end)
      .map((piece, offset) => {
        const before = pieces[index + offset - 1]
        const starts = piece.index !== undefined && before?.index !== piece.index

        return `${starts ? mark('l', String(piece.index)) : ''}${piece.drawn ?? paint(piece.text, piece.style)}`
      })
      .join('')

    out += href === undefined ? run : `\u001B]8;;${printable(href)}\u001B\\${run}\u001B]8;;\u001B\\`
    index = end
  }

  return out
}

/** The text alone, for measuring and for places that take no styling. */
const plain = (tokens: readonly Token[], hyperlinks = true): string =>
  inline(
    tokens,
    {},
    {
      root: undefined,
      hyperlinks,
      focus: undefined,
      links: [],
      slugs: new Map(),
    },
  )
    .map((segment) => segment.text)
    .join('')

const plainSegments = (segments: readonly Segment[]): string =>
  segments.map((segment) => segment.text).join('')

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

/** `marked` hands text back as written, entities included. */
const decode = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith('#')) {
      const point = /^#x/i.test(entity)
        ? Number.parseInt(entity.slice(2), 16)
        : Number.parseInt(entity.slice(1), 10)

      // `fromCodePoint` throws past the last code point, and a page is no reason to crash.
      return point <= 0x10ffff ? String.fromCodePoint(point) : match
    }

    return ENTITIES[entity.toLowerCase()] ?? match
  })
