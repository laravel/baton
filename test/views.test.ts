import { stripVTControlCharacters } from 'node:util'
import stringWidth from 'string-width'
import { describe, expect, it } from 'vite-plus/test'
import {
  boxWidthAt,
  glyph,
  gutter,
  paint,
  promptFrame,
  selectPrompt,
  titledBox,
  type Prompt,
  type View,
} from '../src/components.js'
import { headlessUi } from '../src/headless.js'
import { KEY, renderView } from '../src/testing.js'

/** The README's examples of a CLI's own views, run as written. */

const rating: Prompt<number, number> = {
  label: 'How was it?',
  state: 3,
  render: (stars) => promptFrame({ label: 'How was it?', body: ['★'.repeat(stars)], width: 40 }),
  keypress: (stars, _input, key, done) => {
    if (key.return) {
      done(stars)
    }

    return key.rightArrow ? Math.min(5, stars + 1) : key.leftArrow ? Math.max(1, stars - 1) : stars
  },
  answer: (stars) => ({ value: `${stars} stars` }),
  headless: () => 3,
}

const countdown = (from: number): View<number, string> => ({
  state: from,
  render: (left) => [`${left} left`],
  start: ({ update, done }) => {
    const timer = setInterval(
      () =>
        update((left) => {
          if (left <= 1) {
            done('liftoff')
          }

          return left - 1
        }),
      1,
    )

    return () => clearInterval(timer)
  },
})

describe('a view of your own', () => {
  it('is pressed and read back with no terminal', async () => {
    const view = renderView(rating, { columns: 60 })

    expect(view.frame()).toContain('★★★')

    await view.press(KEY.right, KEY.enter)

    expect(view.frame()).toContain('★★★★')
    expect(view.result()).toEqual({ answered: 4 })
  })

  it('reports Ctrl-C with the state it was in', async () => {
    const view = renderView(rating)

    await view.press(KEY.left, KEY.ctrl('c'))

    expect(view.result()).toEqual({ canceled: 2 })
  })

  it('runs to its end on a JSON run, drawing nothing', async () => {
    await expect(headlessUi.show(countdown(3))).resolves.toBe('liftoff')
  })

  it('refuses to wait for a key nobody can press', async () => {
    await expect(headlessUi.show(rating)).rejects.toThrow('cannot be shown with nobody')
  })

  it('answers headlessly with what the prompt says, or refuses', async () => {
    await expect(headlessUi.ask(rating)).resolves.toBe(3)

    const { headless: _, ...unanswerable } = rating

    await expect(headlessUi.ask(unanswerable)).rejects.toThrow('Cannot ask "How was it?"')
  })

  it('builds blocks from the same pieces as Baton', () => {
    const block = gutter(
      titledBox([`${paint('1200', { color: 'green' })} of 5000 requests`], {
        title: 'Usage',
        width: boxWidthAt(80),
      }),
      { symbol: glyph.dot, box: true },
    )

    expect(block).toHaveLength(3)
    expect(block[1]).toContain('1200')
  })

  it('keeps a long title inside the box, so its corner stays on the right edge', () => {
    const box = titledBox(['body'], {
      title: 'Add local environment variables to the Cloud environment?',
      width: 40,
    }).map((line) => stripVTControlCharacters(line))

    expect(box.map((line) => stringWidth(line))).toEqual([40, 40, 40])
    expect(box[0]).toBe('Add local environment variables to th… ╮')
  })

  it('cleans what it paints', () => {
    expect(paint('a\u001B]52;c;Zm9v\u0007b')).toBe('ab')
  })

  it('adjusts a built-in prompt rather than starting over', async () => {
    const region: ReturnType<typeof selectPrompt> = {
      ...selectPrompt({
        label: 'Region',
        options: [
          { value: 'us', label: 'US' },
          { value: 'eu', label: 'EU' },
        ],
      }),
      answer: () => null,
    }

    const view = renderView(region)

    await view.press(KEY.down, KEY.enter)

    expect(view.result()).toEqual({ answered: 'eu' })
  })
})
