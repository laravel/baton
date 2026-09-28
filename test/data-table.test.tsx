import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import {
  DataTable,
  type DataTableChoice,
  type DataTableFeed,
  type DataTableRow,
} from '../src/components/DataTable.js'
import { KEY, type Mounted, mount, outcome } from './support/keyboard.js'

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

const HEADERS = ['Name', 'Region']

const servers = (from: number, to: number): DataTableRow[] =>
  Array.from({ length: to - from + 1 }, (_, i) => [
    `srv-${String(from + i).padStart(2, '0')}`,
    i % 2 === 0 ? 'us-east' : 'eu-west',
  ])

async function table(props: Partial<Parameters<typeof DataTable>[0]> = {}) {
  const result = outcome<DataTableChoice | null>()

  mounted = await mount(
    <DataTable
      headers={HEADERS}
      rows={servers(1, 5)}
      columns={80}
      scroll={3}
      onSubmit={result.onSubmit}
      onCancel={() => result.onCancel(undefined)}
      {...props}
    />,
  )

  return { ...mounted, result: result.result }
}

/** A promise the test resolves by hand, so each page or search lands exactly when asked. */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

type Page = Awaited<ReturnType<DataTableFeed['more']>>

/** Pages handed out one at a time, with a count of how many have been asked for. */
function pager() {
  const pages: ReturnType<typeof deferred<Page>>[] = []

  return {
    more: vi.fn(() => {
      const page = deferred<Page>()

      pages.push(page)

      return page.promise
    }),
    page: (index: number) => pages[index]!,
  }
}

/** Every visible cell in the Name column, top to bottom. */
const names = (frame: string): string[] => [...frame.matchAll(/srv-\d+/g)].map((match) => match[0])

describe('DataTable', () => {
  it('selects the first row with Enter', async () => {
    const { press, result } = await table()

    await press(KEY.enter)

    expect(result()).toEqual({
      submitted: { index: 0, row: ['srv-01', 'us-east'], action: 'select' },
    })
  })

  it('moves the highlight down and up before selecting', async () => {
    const { press, result } = await table()

    await press(KEY.down, KEY.down, KEY.down, KEY.up, KEY.enter)

    expect(result()).toEqual({
      submitted: { index: 2, row: ['srv-03', 'us-east'], action: 'select' },
    })
  })

  it('moves with Ctrl-N and Ctrl-P too', async () => {
    const { press, result } = await table()

    await press(KEY.ctrl('n'), KEY.ctrl('n'), KEY.ctrl('p'), KEY.enter)

    expect(result()?.submitted?.row).toEqual(['srv-02', 'eu-west'])
  })

  it('stops at the first and last rows rather than wrapping', async () => {
    const { press, result } = await table()

    await press(KEY.up, KEY.enter)
    expect(result()?.submitted?.index).toBe(0)

    await press(...Array.from({ length: 8 }, () => KEY.down), KEY.enter)
    expect(result()?.submitted?.index).toBe(4)
  })

  it('scrolls the rows into view as the highlight passes the bottom', async () => {
    const { press, frame } = await table()

    expect(names(frame())).toEqual(['srv-01', 'srv-02', 'srv-03'])
    expect(frame()).toContain('Viewing 1-3 of 5')

    await press(KEY.down, KEY.down, KEY.down)

    expect(names(frame())).toEqual(['srv-02', 'srv-03', 'srv-04'])
    expect(frame()).toContain('Viewing 2-4 of 5')
  })

  it('pages with Page Down and Page Up', async () => {
    const { press, frame, result } = await table()

    await press(KEY.pageDown)
    expect(names(frame())).toEqual(['srv-02', 'srv-03', 'srv-04'])

    await press(KEY.pageUp, KEY.enter)
    expect(result()?.submitted?.index).toBe(0)
  })

  it('jumps to the last row with Ctrl-E and back to the first with Ctrl-A', async () => {
    const { press, frame, result } = await table()

    await press(KEY.ctrl('e'))
    expect(names(frame())).toEqual(['srv-03', 'srv-04', 'srv-05'])
    expect(frame()).toContain('Viewing 3-5 of 5')

    await press(KEY.ctrl('a'), KEY.enter)
    expect(result()?.submitted?.index).toBe(0)
  })

  it('leaves the footer off when every row fits', async () => {
    const { frame } = await table({ scroll: 10 })

    expect(names(frame())).toEqual(['srv-01', 'srv-02', 'srv-03', 'srv-04', 'srv-05'])
    expect(frame()).not.toContain('Viewing')
  })

  it('shows the title', async () => {
    const { frame } = await table({ title: 'Servers' })

    expect(frame()).toContain('Servers')
  })

  it('says so when there are no rows, and Enter submits nothing', async () => {
    const { press, frame, result } = await table({ rows: [] })

    expect(frame()).toContain('No rows.')

    await press(KEY.enter)
    expect(result()).toBeUndefined()
  })

  it('lists the actions and submits the key pressed on the highlighted row', async () => {
    const { press, frame, result } = await table({
      actions: [
        { key: 'd', label: 'delete' },
        { key: 'r', label: 'restart' },
      ],
    })

    expect(frame()).toContain('d delete  ·  r restart')

    await press(KEY.down, 'r')

    expect(result()).toEqual({
      submitted: { index: 1, row: ['srv-02', 'eu-west'], action: 'r' },
    })
  })

  it('ignores a key that is not one of the actions', async () => {
    const { press, result } = await table({ actions: [{ key: 'd', label: 'delete' }] })

    await press('x')

    expect(result()).toBeUndefined()
  })

  it('submits null on q', async () => {
    const { press, result } = await table()

    await press('q')

    expect(result()).toEqual({ submitted: null })
  })

  it('cancels with Ctrl-C without submitting', async () => {
    const onSubmit = vi.fn()
    const onCancel = vi.fn()

    mounted = await mount(
      <DataTable
        headers={HEADERS}
        rows={servers(1, 5)}
        columns={80}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    )

    await mounted.press(KEY.ctrl('c'))

    expect(onCancel).toHaveBeenCalledOnce()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  describe('searching the rows it has', () => {
    it('filters as you type, across every column', async () => {
      const { press, frame } = await table()

      await press('/', 'e', 'u')

      expect(frame()).toContain('/ eu')
      expect(names(frame())).toEqual(['srv-02', 'srv-04'])
    })

    it('matches without regard to case', async () => {
      const { press, frame } = await table()

      await press('/', 'S', 'R', 'V', '-', '0', '3')

      expect(names(frame())).toEqual(['srv-03'])
    })

    it('selects from the results, by their place among all the rows', async () => {
      const { press, result } = await table()

      await press('/', 'e', 'u', KEY.enter, KEY.down, KEY.enter)

      expect(result()).toEqual({
        submitted: { index: 3, row: ['srv-04', 'eu-west'], action: 'select' },
      })
    })

    it('counts results in the footer once they outnumber the screen', async () => {
      const { press, frame } = await table({ rows: servers(1, 10) })

      await press('/', 'u', 's')

      expect(frame()).toContain('Viewing 1-3 of 5 results')
    })

    it('says when nothing matches', async () => {
      const { press, frame } = await table()

      await press('/', 'z', 'z')

      expect(frame()).toContain('No results found.')
    })

    it('takes back a character with Backspace', async () => {
      const { press, frame } = await table()

      await press('/', 'e', 'u', 'z', KEY.backspace)

      expect(names(frame())).toEqual(['srv-02', 'srv-04'])
    })

    // In browse mode these keys quit or act; while searching they are only letters.
    it('types q and action keys into the search instead of acting on them', async () => {
      const { press, frame, result } = await table({ actions: [{ key: 'd', label: 'delete' }] })

      await press('/', 'q', 'd')

      expect(frame()).toContain('/ qd')
      expect(result()).toBeUndefined()
    })

    it('starts the highlight over at the top of the results', async () => {
      const { press, result } = await table()

      await press(KEY.down, KEY.down, KEY.down, '/', 'e', 'u', KEY.enter, KEY.enter)

      expect(result()?.submitted?.row).toEqual(['srv-02', 'eu-west'])
    })

    it('clears the search with Escape', async () => {
      const { press, frame } = await table()

      await press('/', 'e', 'u')
      expect(names(frame())).toEqual(['srv-02', 'srv-04'])

      await press(KEY.escape)
      await vi.waitFor(() => expect(names(frame())).toEqual(['srv-01', 'srv-02', 'srv-03']))
      expect(frame()).toContain('/ Search')
    })
  })

  describe('with a feed', () => {
    it('counts the whole list in the footer, not just what has loaded', async () => {
      const { frame } = await table({ feed: { total: 40, done: false, more: pager().more } })

      expect(frame()).toContain('Viewing 1-3 of 40')
    })

    it('asks for more once the highlight is within a screen of the end', async () => {
      const feed = pager()
      const { press, frame, result } = await table({
        feed: { total: 9, done: false, more: feed.more },
      })

      await press(KEY.down)
      expect(feed.more).not.toHaveBeenCalled()

      await press(KEY.down)
      expect(feed.more).toHaveBeenCalledOnce()
      expect(frame()).toContain('Loading...')

      feed.page(0).resolve({ rows: servers(6, 9), done: true })
      await vi.waitFor(() => expect(frame()).not.toContain('Loading...'))

      await press(KEY.ctrl('e'))
      expect(names(frame())).toEqual(['srv-07', 'srv-08', 'srv-09'])

      await press(KEY.enter)
      expect(result()).toEqual({
        submitted: { index: 8, row: ['srv-09', 'eu-west'], action: 'select' },
      })
      expect(feed.more).toHaveBeenCalledOnce()
    })

    it('keeps asking, one page at a time, until the feed is done', async () => {
      const feed = pager()
      const { press, frame } = await table({ feed: { total: 11, done: false, more: feed.more } })

      await press(KEY.down, KEY.down)
      feed.page(0).resolve({ rows: servers(6, 8), done: false })
      await vi.waitFor(() => expect(frame()).not.toContain('Loading...'))
      expect(feed.more).toHaveBeenCalledOnce()

      await press(KEY.ctrl('e'))
      expect(feed.more).toHaveBeenCalledTimes(2)

      feed.page(1).resolve({ rows: servers(9, 11), done: true })
      await vi.waitFor(() => expect(frame()).not.toContain('Loading...'))

      await press(KEY.ctrl('e'))
      expect(names(frame())).toEqual(['srv-09', 'srv-10', 'srv-11'])
      expect(feed.more).toHaveBeenCalledTimes(2)
    })

    it('never asks when the rows were already everything', async () => {
      const feed = pager()
      const { press } = await table({ feed: { total: 5, done: true, more: feed.more } })

      await press(KEY.ctrl('e'))

      expect(feed.more).not.toHaveBeenCalled()
    })

    it('says a page failed, stops asking, and still lets you pick what loaded', async () => {
      const feed = pager()
      const { press, frame, result } = await table({
        feed: { total: 9, done: false, more: feed.more },
      })

      await press(KEY.down, KEY.down)
      feed.page(0).reject(new Error('offline'))
      await vi.waitFor(() => expect(frame()).toContain('Could not load more'))

      await press(KEY.ctrl('e'), KEY.enter)
      expect(result()?.submitted?.row).toEqual(['srv-05', 'us-east'])
      expect(feed.more).toHaveBeenCalledOnce()
    })

    it('loads everything left to search it when there is no server search', async () => {
      const feed = pager()
      const { press, frame, result } = await table({
        feed: { total: 11, done: false, more: feed.more },
      })

      await press('/', '1', '1')
      expect(feed.more).toHaveBeenCalledOnce()

      feed.page(0).resolve({ rows: servers(6, 8), done: false })
      await vi.waitFor(() => expect(feed.more).toHaveBeenCalledTimes(2))

      feed.page(1).resolve({ rows: servers(9, 11), done: true })
      await vi.waitFor(() => expect(names(frame())).toEqual(['srv-11']))

      await press(KEY.enter, KEY.enter)
      expect(result()).toEqual({
        submitted: { index: 10, row: ['srv-11', 'us-east'], action: 'select' },
      })
    })

    it('says a search covered only the first rows when the feed stopped at its cap', async () => {
      const feed = pager()
      const { press, frame } = await table({ feed: { total: 500, done: false, more: feed.more } })

      await press('/', 's', 'r', 'v')
      feed.page(0).resolve({ rows: servers(6, 8), done: true, capped: true })

      await vi.waitFor(() => expect(frame()).toContain('Searched the first 8'))
      // One line, ending in the box's corner.
      expect(frame()).toMatch(/Viewing 1-3 of 8 results · Searched the first 8.*╯/)
    })
  })

  describe('with a server search', () => {
    function searcher() {
      const answers: Record<string, ReturnType<typeof deferred<DataTableRow[]>>> = {}

      return {
        search: vi.fn((query: string) => {
          answers[query] = deferred<DataTableRow[]>()

          return answers[query].promise
        }),
        answer: (query: string) => answers[query]!,
      }
    }

    it('asks the server once typing pauses, and offers what it found', async () => {
      const feed = pager()
      const server = searcher()
      const { press, frame, result } = await table({
        feed: { total: 100, done: false, more: feed.more, search: server.search },
      })

      await press('/', 'a', 'p')
      expect(server.search).not.toHaveBeenCalled()

      await vi.waitFor(() => expect(server.search).toHaveBeenCalledWith('ap'))
      expect(server.search).toHaveBeenCalledOnce()
      await vi.waitFor(() => expect(frame()).toContain('Searching...'))

      server.answer('ap').resolve([['srv-77', 'ap-south']])
      await vi.waitFor(() => expect(names(frame())).toEqual(['srv-77']))
      expect(frame()).not.toContain('Searching...')

      await press(KEY.enter, KEY.enter)

      // Never loaded, so it has no place among the rows.
      expect(result()).toEqual({
        submitted: { index: -1, row: ['srv-77', 'ap-south'], action: 'select' },
      })
    })

    it('does not page through the feed to search', async () => {
      const feed = pager()
      const server = searcher()
      const { press } = await table({
        feed: { total: 100, done: false, more: feed.more, search: server.search },
      })

      await press('/', 'a', 'p')
      await vi.waitFor(() => expect(server.search).toHaveBeenCalled())

      expect(feed.more).not.toHaveBeenCalled()
    })

    it('keeps the loaded rows that match alongside what the server found', async () => {
      const server = searcher()
      const { press, frame } = await table({
        feed: { total: 100, done: false, more: pager().more, search: server.search },
      })

      await press('/', 'e', 'u')
      expect(names(frame())).toEqual(['srv-02', 'srv-04'])

      await vi.waitFor(() => expect(server.search).toHaveBeenCalledWith('eu'))
      server.answer('eu').resolve([
        ['srv-04', 'eu-west'],
        ['srv-90', 'eu-north'],
      ])

      await vi.waitFor(() => expect(names(frame())).toEqual(['srv-02', 'srv-04', 'srv-90']))
    })

    it('shows the loaded matches when the server search fails', async () => {
      const server = searcher()
      const { press, frame } = await table({
        feed: { total: 100, done: false, more: pager().more, search: server.search },
      })

      await press('/', 'e', 'u')
      await vi.waitFor(() => expect(server.search).toHaveBeenCalledWith('eu'))
      server.answer('eu').reject(new Error('offline'))

      await vi.waitFor(() => expect(frame()).not.toContain('Searching...'))
      expect(names(frame())).toEqual(['srv-02', 'srv-04'])
    })

    it('drops what the server found once the query changes', async () => {
      const server = searcher()
      const { press, frame } = await table({
        feed: { total: 100, done: false, more: pager().more, search: server.search },
      })

      await press('/', 'a', 'p')
      await vi.waitFor(() => expect(server.search).toHaveBeenCalledWith('ap'))
      server.answer('ap').resolve([['srv-77', 'ap-south']])
      await vi.waitFor(() => expect(names(frame())).toEqual(['srv-77']))

      await press(KEY.backspace)

      expect(names(frame())).not.toContain('srv-77')
    })

    it('ignores an answer to an older query that lands after the newer one', async () => {
      const server = searcher()
      const { press, frame } = await table({
        feed: { total: 100, done: false, more: pager().more, search: server.search },
      })

      await press('/', 'x')
      await vi.waitFor(() => expect(server.search).toHaveBeenCalledWith('x'))
      await press('y')
      await vi.waitFor(() => expect(server.search).toHaveBeenCalledWith('xy'))

      server.answer('xy').resolve([['srv-8', 'xy-2']])
      await vi.waitFor(() => expect(names(frame())).toEqual(['srv-8']))

      server.answer('x').resolve([['srv-7', 'xy-1']])
      await server.answer('x').promise
      // Past the stale answer's own render, so a wrong one would be on screen by now.
      await new Promise((resolve) => setTimeout(resolve, 50))

      expect(names(frame())).toEqual(['srv-8'])
    })

    // Once everything is loaded the filter already has every answer.
    it('skips the server when the rows were already everything', async () => {
      const server = searcher()
      const { press, frame } = await table({
        feed: { total: 5, done: true, more: pager().more, search: server.search },
      })

      await press('/', 'e', 'u')
      // Past the search delay, so a search would have gone out by now.
      await new Promise((resolve) => setTimeout(resolve, 300))

      expect(server.search).not.toHaveBeenCalled()
      expect(names(frame())).toEqual(['srv-02', 'srv-04'])
    })
  })
})
