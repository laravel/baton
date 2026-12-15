import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vite-plus/test'
import { markdown, markdownDocument } from '../src/markdown.js'

const text = (source: string, width = 40, options: { root?: string; hyperlinks?: boolean } = {}) =>
  markdown(source, { width, hyperlinks: false, ...options }).map((line) =>
    stripVTControlCharacters(line).trimEnd(),
  )

describe('markdown', () => {
  it('wraps paragraphs to the width, with a blank line between blocks', () => {
    expect(text('# Title\n\nThe quick brown fox jumps over the lazy dog.\n\nSecond.', 20)).toEqual([
      ' Title',
      '',
      'The quick brown fox',
      'jumps over the lazy',
      'dog.',
      '',
      'Second.',
    ])
  })

  it('keeps a code span on one line, and punctuation with what it follows', () => {
    expect(text('Run `npm run build:ssr`, then deploy.', 20)).toEqual([
      'Run',
      'npm run build:ssr,',
      'then deploy.',
    ])
  })

  it('follows a link with its URL, resolved, where the terminal takes no hyperlinks', () => {
    expect(
      text('See [Workers](/workers) for more.', 60, { root: 'https://example.com/docs' }),
    ).toEqual(['See Workers https://example.com/docs/workers for more.'])
  })

  it('hangs the link off the label alone where the terminal takes hyperlinks', () => {
    const [line] = markdown('See [Workers](https://example.com/w).', {
      width: 60,
      hyperlinks: true,
    })

    expect(line).toContain('\u001B]8;;https://example.com/w\u001B\\')
    expect(stripVTControlCharacters(line ?? '')).toBe('See Workers.')
  })

  it('draws a link of several words as one hyperlink, spaces included', () => {
    const [line] = markdown('Read [the queue docs](https://example.com/q) now.', {
      width: 60,
      hyperlinks: true,
    })

    // oxlint-disable-next-line no-control-regex
    const opens = (line ?? '').match(/\u001B\]8;;https:\/\/example\.com\/q\u001B\\/g) ?? []
    // oxlint-disable-next-line no-control-regex
    const linked = /\u001B\]8;;https:\/\/example\.com\/q\u001B\\(.*?)\u001B\]8;;\u001B\\/.exec(
      line ?? '',
    )

    expect(opens).toHaveLength(1)
    expect(stripVTControlCharacters(linked?.[1] ?? '')).toBe('the queue docs')
  })

  it('starts the link again on the next line when it wraps, rather than leaving it open', () => {
    const lines = markdown('Read [the queue docs](https://example.com/q) now.', {
      width: 13,
      hyperlinks: true,
    })

    expect(lines.map((line) => stripVTControlCharacters(line))).toEqual([
      'Read the',
      'queue docs',
      'now.',
    ])
    expect(lines.filter((line) => line.includes('\u001B]8;;https'))).toHaveLength(2)
    expect(
      lines.every(
        (line) => !line.includes('\u001B]8;;https') || line.includes('\u001B]8;;\u001B\\'),
      ),
    ).toBe(true)
  })

  it('indents list items under their marker', () => {
    expect(text('- one two three four\n- five\n\n1. six\n2. seven', 14)).toEqual([
      '• one two',
      '  three four',
      '• five',
      '',
      '1. six',
      '2. seven',
    ])
  })

  it('boxes code with its language as the title', () => {
    expect(text('```bash\nnpm start\n```', 20)).toEqual([
      '╭─ bash ───────────╮',
      '│ npm start        │',
      '╰──────────────────╯',
    ])
  })

  it('draws a table with a divider under its header', () => {
    expect(text('| A | B |\n|---|---|\n| one | two |', 40)).toEqual([
      'A   │ B',
      '────┼────',
      'one │ two',
    ])
  })

  it('turns an alert into a labeled note', () => {
    expect(text('> [!WARNING]\n> Mind the gap.', 40)).toEqual(['│ Warning', '│ Mind the gap.'])
  })

  it('keeps what an MDX component wraps, without its tags', () => {
    expect(text('<Note>\nCheck the region.\n</Note>', 40)).toEqual(['Check the region.'])
  })

  it('decodes entities and drops control sequences from the page', () => {
    expect(text('Tom &amp; Jerry \u001B[31mred\u001B[0m', 40)).toEqual(['Tom & Jerry red'])
  })
})

describe('markdown document', () => {
  const source = [
    '# Compute',
    '',
    'See [Workers](/workers) first.',
    '',
    '## Scale to zero',
    '',
    '- One [anchor](#scale-to-zero)',
    '- Two',
    '',
    '| Name | Link |',
    '|---|---|',
    '| a | [Queues](https://example.com/queues) |',
    '',
    '## Scale to zero',
  ].join('\n')

  const document = markdownDocument(source, {
    width: 60,
    hyperlinks: false,
    root: 'https://example.com/docs',
  })
  const plain = document.lines.map((line) => stripVTControlCharacters(line))

  it('says where each link starts, in document order, wherever the block put it', () => {
    expect(document.links.map(({ href, label }) => ({ href, label }))).toEqual([
      { href: 'https://example.com/docs/workers', label: 'Workers' },
      { href: '#scale-to-zero', label: 'anchor' },
      { href: 'https://example.com/queues', label: 'Queues' },
    ])

    for (const link of document.links) {
      expect(plain[link.line]).toContain(link.label)
    }
  })

  it('names each heading by its anchor, numbering a repeat', () => {
    expect(document.headings.map(({ slug, text }) => ({ slug, text }))).toEqual([
      { slug: 'compute', text: 'Compute' },
      { slug: 'scale-to-zero', text: 'Scale to zero' },
      { slug: 'scale-to-zero-1', text: 'Scale to zero' },
    ])
    expect(plain[document.headings[1]?.line ?? -1]).toBe('Scale to zero')
  })

  it('leaves none of its marks in the lines', () => {
    expect(document.lines.join('\n')).not.toContain('baton;')
  })

  it('draws the focused link inverted, and only that one', () => {
    const focused = markdownDocument(source, { width: 60, hyperlinks: false, focus: 1 })
    const inverted = focused.lines.filter((line) => line.includes('\u001B[7m'))

    expect(inverted).toHaveLength(1)
    expect(stripVTControlCharacters(inverted[0] ?? '')).toContain('anchor')
  })

  it('lists links in the order focus counts them, even where a table wraps one below the next', () => {
    const table =
      '| a | b |\n|---|---|\n| words words words words words [A](https://a.com) | [B](https://b.com) |'
    const { lines, links } = markdownDocument(table, { width: 30, hyperlinks: true, focus: 0 })
    const focusedRow = lines.findIndex((line) => line.includes('\u001B[7m'))

    expect(links.map((link) => link.label)).toEqual(['A', 'B'])
    expect(links[0]?.line).toBe(focusedRow)
  })

  it('keeps entities in a code span as written', () => {
    expect(text('Escape it as `&amp;`.')).toEqual(['Escape it as &amp;.'])
  })

  it('leaves a link to another host without a scheme alone', () => {
    const { links } = markdownDocument('[cdn](//cdn.example.com/a.js)', {
      width: 40,
      root: 'https://example.com/docs',
    })

    expect(links[0]?.href).toBe('//cdn.example.com/a.js')
  })

  it('sizes a table column for the URL that follows a link without hyperlinks', () => {
    const table = '| Page | Link |\n|---|---|\n| Docs | [here](https://example.com/x) |'
    const lines = text(table, 60)

    expect(lines.at(-1)).toContain('here https://example.com/x')
  })
})
