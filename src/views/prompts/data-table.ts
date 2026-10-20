import stringWidth from 'string-width'
import { cell } from '../../cell.js'
import { computeColumnWidths } from '../../column-widths.js'
import { RAIL_COLOR } from '../../glyphs.js'
import { ctrl, graphemes, isEnter, keystrokes } from '../../keys.js'
import type { Prompt } from '../../prompt.js'
import { GUTTER_WIDTH } from '../../render/gutter.js'
import { padEnd, rule, width as measure } from '../../render/lines.js'
import { paint } from '../../render/style.js'
import { usableAt } from '../../screen.js'
import { clampIndex, thumbRow, windowFor } from '../../scroll.js'
import type { Key } from '../../terminal/keypress.js'
import type { Control } from '../../terminal/view.js'
import { promptFrame } from './frame.js'

/** A scrolling viewport, not pages: no `Page 1 of 1`, no keybinding footer. */

export type DataTableRow = readonly string[]

/** A key that does something to the highlighted row. Enter is always there and always selects. */
export type DataTableAction = { key: string; label: string }

/**
 * Which row, and what was asked of it. `select` is Enter.
 *
 * `index` is the row's position among `rows` and whatever the feed appended, or -1 for a row only
 * a search turned up. A caller with a feed should find the row by its id rather than its place.
 */
export type DataTableChoice = { index: number; row: DataTableRow; action: string }

/**
 * Where more rows come from, for a table over a paged list.
 *
 * The view owns the viewport and decides when it needs more; the caller owns the fetching, which
 * is what keeps this testable with nothing to fetch from.
 */
export type DataTableFeed = {
  /** Every row there is to reach, when known — what the footer counts and the thumb spans. */
  total: number | null
  /** `rows` was already everything. */
  done: boolean
  /** The next page's rows, to append. `capped` when it stopped at a limit with more behind it. */
  more: () => Promise<{ rows: readonly DataTableRow[]; done: boolean; capped?: boolean }>
  /**
   * Search on the server. Without it, searching loads whatever is left and filters that — correct,
   * and slow only for a list nobody could search on the server anyway.
   */
  search?: ((query: string) => Promise<readonly DataTableRow[]>) | undefined
}

export type DataTableOptions = {
  /** What the table chooses: the box's title, the scripted answer's key. */
  label?: string | undefined
  title?: string | undefined
  headers: readonly string[]
  rows: readonly DataTableRow[]
  feed?: DataTableFeed | undefined
  scroll?: number | undefined
  /** The columns the table may draw into, rail included. Defaults to the terminal's. */
  columns?: number | undefined
  /**
   * Extra keys, shown in a hint line under the table. Nothing else in the design carries one —
   * a shortcut nobody can see is not a feature, and these are the only ones that exist.
   */
  actions?: readonly DataTableAction[] | undefined
}

export const SELECT = 'select'

/** `/ Search` plus somewhere to type, so the box never narrows behind its own search line. */
const SEARCH_FLOOR = 24

/** The scrollbar column and the padding that keeps it clear of the right border. */
const SCROLLBAR = 2

/** How long typing has to pause before a search goes to the server. */
const SEARCH_DELAY = 250

export type DataTableState = {
  mode: 'browse' | 'search'
  query: string
  highlighted: number
  firstVisible: number
  loaded: readonly DataTableRow[]
  done: boolean
  loading: boolean
  failed: boolean
  /** Stopped at a limit, so a search covers only what loaded. */
  capped: boolean
  /** The query a server search is out for. */
  looking: string | null
  /** What the server answered, and for which query — an answer to an older one is ignored. */
  found: { query: string; rows: readonly DataTableRow[] } | null
}

const matches = (row: DataTableRow, query: string): boolean =>
  row.join(' ').toLowerCase().includes(query.toLowerCase())

const filterRows = (rows: readonly DataTableRow[], query: string): readonly DataTableRow[] =>
  query === '' ? rows : rows.filter((row) => matches(row, query))

/**
 * What is on offer. A search is the loaded rows that match plus whatever the server found beyond
 * them, filtered the same way: the server only matches on name, and a region typed into the box
 * should not lose the loaded rows it matched.
 */
function shownRows(state: DataTableState): readonly DataTableRow[] {
  const found = state.found?.query === state.query ? state.found.rows : []
  const loaded = new Set(state.loaded.map((row) => row[0]))
  const extra = found.filter((row) => !loaded.has(row[0]))

  return filterRows([...state.loaded, ...extra], state.query)
}

function cells(
  values: readonly string[],
  widths: readonly number[],
  inverse = false,
  dim = false,
): string {
  const separator = inverse ? paint('│', { inverse: true }) : paint('│', { color: RAIL_COLOR })

  return widths
    .map(
      (width, column) =>
        `${column > 0 ? separator : ''}${paint(
          ` ${cell((values[column] ?? '').split('\n')[0] ?? '', width)} `,
          { inverse, dim },
        )}`,
    )
    .join('')
}

export function dataTable(
  options: DataTableOptions,
): Prompt<DataTableState, DataTableChoice | null> {
  const { title, headers, rows, feed, scroll = 10, actions = [] } = options
  const bar = paint('│', { color: RAIL_COLOR })

  const columnCount = headers.length > 0 ? headers.length : Math.max(...rows.map((r) => r.length))

  /** Everything but the cells: borders, padding, dividers and the scrollbar. */
  const frame = 1 + columnCount * 2 + (columnCount - 1) + 1 + SCROLLBAR

  /** From all rows, never the filtered ones, so the table doesn't reflow while searching. */
  const layout = (terminal: number): { widths: number[]; width: number } => {
    const available = (options.columns ?? usableAt(terminal)) - GUTTER_WIDTH
    const widths = computeColumnWidths(headers, rows, columnCount, available - frame)
    const content = widths.reduce((total, columnWidth) => total + columnWidth, 0) + frame

    // The widest footer these rows could ever produce, not the one showing: the text gains
    // " results" while you filter, and sizing to it would reflow the box as you type.
    const most = Math.max(rows.length, feed?.total ?? 0)

    // Without a server search, a capped feed's message is the longest one the footer can show.
    const activity =
      feed !== undefined && feed.search === undefined
        ? `Searched the first ${most.toLocaleString('en-US')}`
        : 'Searching...'

    const footerFloor =
      most > scroll ? stringWidth(`Viewing 1-${scroll} of ${most} results · ${activity}`) + 4 : 0

    // The floors stop it collapsing behind its own chrome: the title and the footer live in the
    // borders, and the search line sits inside.
    const floors = [content, stringWidth(title ?? '') + 4, footerFloor, SEARCH_FLOOR]

    return { widths, width: Math.min(available, Math.max(...floors)) }
  }

  const reduce = (
    current: DataTableState,
    input: string,
    key: Key,
    done: (choice: DataTableChoice | null) => void,
  ): DataTableState => {
    const visibleRows = shownRows(current)
    const count = visibleRows.length

    const moveTo = (target: number): DataTableState => ({
      ...current,
      ...windowFor(clampIndex(target, count), current.firstVisible, scroll),
    })

    const atTop = { ...current, highlighted: 0, firstVisible: 0 }

    if (current.mode === 'search') {
      if (isEnter(input, key)) {
        return { ...atTop, mode: 'browse' }
      }

      if (key.escape) {
        return { ...atTop, mode: 'browse', query: '' }
      }

      if (key.backspace || key.delete) {
        return { ...atTop, query: graphemes(current.query).slice(0, -1).join('') }
      }

      if (input && !key.ctrl && !key.meta) {
        return { ...atTop, query: current.query + input }
      }

      return current
    }

    if (key.upArrow || ctrl(input, key, 'p')) {
      return moveTo(current.highlighted - 1)
    }

    if (key.downArrow || ctrl(input, key, 'n')) {
      return moveTo(current.highlighted + 1)
    }

    if (key.pageUp) {
      return moveTo(current.highlighted - scroll)
    }

    if (key.pageDown) {
      return moveTo(current.highlighted + scroll)
    }

    if (ctrl(input, key, 'a')) {
      return moveTo(0)
    }

    if (ctrl(input, key, 'e')) {
      return moveTo(count - 1)
    }

    if (input.includes('/')) {
      return { ...atTop, mode: 'search', query: '' }
    }

    const chosen = isEnter(input, key)
      ? SELECT
      : actions.find((action) => input.includes(action.key))?.key

    if (chosen !== undefined && count > 0) {
      const row = visibleRows[current.highlighted]

      if (row !== undefined) {
        done({ index: current.loaded.indexOf(row), row, action: chosen })
      }

      return current
    }

    if (key.escape || input.includes('q')) {
      done(null)
    }

    return current
  }

  let control: Control<DataTableState, DataTableChoice | null> | undefined
  let searchTimer: NodeJS.Timeout | undefined
  /** What the search was last scheduled for, so only a new query or a finished feed resets it. */
  let searchedFor: string | undefined

  /**
   * The table's side effects, run after every change of state the way an effect runs after a
   * render: the next page once the highlight nears the end, and a server search once typing pauses.
   */
  const sync = (): void => {
    if (control === undefined || feed === undefined) {
      return
    }

    const state = control.state()
    const { mode, query, highlighted, loaded, done, loading, failed } = state

    // Within a screen of the end, the next page. Searching without a server search needs all of it.
    const wantsMore =
      query === '' && mode === 'browse'
        ? highlighted >= loaded.length - scroll
        : feed.search === undefined

    if (!done && !loading && !failed && wantsMore) {
      const update = control.update

      update((current) => ({ ...current, loading: true }))

      feed.more().then(
        (page) =>
          update((current) => ({
            ...current,
            loaded: [...current.loaded, ...page.rows],
            done: page.done,
            capped: page.capped === true,
            loading: false,
          })),
        // Not fatal: what is loaded can still be picked from, and the footer says why it stopped.
        () => update((current) => ({ ...current, loading: false, failed: true })),
      )
    }

    const scheduled = `${query}\u0000${done}`

    if (scheduled === searchedFor) {
      return
    }

    searchedFor = scheduled
    clearTimeout(searchTimer)

    const search = feed.search

    // Once everything is loaded the rows already hold every answer the server could give.
    if (search === undefined || query === '' || done) {
      return
    }

    const update = control.update

    searchTimer = setTimeout(() => {
      update((current) => ({ ...current, looking: query }))

      const settle = (found: readonly DataTableRow[] | null): void =>
        update((current) => ({
          ...current,
          looking: current.looking === query ? null : current.looking,
          found: found === null || current.query !== query ? current.found : { query, rows: found },
        }))

      search(query).then(settle, () => settle(null))
    }, SEARCH_DELAY)
  }

  return {
    label: title ?? options.label ?? '',
    state: {
      mode: 'browse',
      query: '',
      highlighted: 0,
      firstVisible: 0,
      loaded: rows,
      done: feed?.done ?? true,
      loading: false,
      failed: false,
      capped: false,
      looking: null,
      found: null,
    },
    start: (given) => {
      const update = given.update

      // Every change from outside a keystroke runs the effects again, as a keystroke does.
      control = {
        ...given,
        update: (change) => {
          update(change)
          sync()
        },
      }

      sync()

      return () => {
        clearTimeout(searchTimer)
        control = undefined
      }
    },
    keypress: (current, input, key, done) => {
      // The state is applied once this returns, so the effects look at it a moment later.
      queueMicrotask(sync)

      return keystrokes(input, key).reduce(
        (next, keystroke) => reduce(next, keystroke, key, done),
        current,
      )
    },
    render: (state, terminal) => {
      const { widths, width } = layout(terminal)
      const { mode, query, highlighted, firstVisible, loaded, loading, failed, capped, looking } =
        state
      const filtered = shownRows(state)
      const total = filtered.length

      /** What the footer counts and the thumb spans: the whole list, not the part loaded. */
      const reachable = query === '' ? Math.max(total, feed?.total ?? 0) : total
      const visible = filtered.slice(firstVisible, firstVisible + scroll)
      const searching = mode === 'search'
      const thumb = thumbRow(reachable, scroll, firstVisible)

      const activity = failed
        ? 'Could not load more'
        : capped && query !== '' && feed?.search === undefined
          ? `Searched the first ${loaded.length.toLocaleString('en-US')}`
          : looking !== null
            ? 'Searching...'
            : loading
              ? 'Loading...'
              : null

      const position =
        reachable > scroll
          ? `Viewing ${firstVisible + 1}-${Math.min(firstVisible + scroll, total)} of ${reachable}${query === '' ? '' : ' results'}`
          : null

      const footer = [position, activity].filter((part) => part !== null).join(' · ')

      /** A row closed by the right border, wherever the columns happen to end. */
      const closed = (line: string): string => `${padEnd(line, width - 1)}${bar}`

      const joints = (joint: string): string => {
        const drawn = paint(
          widths
            .map(
              (columnWidth, i) =>
                `${'─'.repeat(columnWidth + 2)}${i === widths.length - 1 ? '─' : joint}`,
            )
            .join(''),
          { color: RAIL_COLOR },
        )

        return `${drawn}${rule(width - 1 - measure(drawn))}${paint('┤', { color: RAIL_COLOR })}`
      }

      // Always drawn, so entering search costs no vertical shift.
      const searchLine = `${searching ? paint('/', { color: 'cyan' }) : paint('/', { dim: true })} ${
        query === ''
          ? paint(searching ? '█' : 'Search', { dim: true })
          : paint(`${query}${searching ? '█' : ''}`)
      }`

      const body =
        total === 0
          ? [
              paint(
                activity !== null && !failed
                  ? activity
                  : query === ''
                    ? 'No rows.'
                    : 'No results found.',
                { dim: true },
              ),
            ]
          : Array.from({ length: scroll }, (_, row) => {
              const isHighlighted = !searching && firstVisible + row === highlighted
              const scrollbar =
                thumb < 0
                  ? ''
                  : row === thumb
                    ? paint('┃', { color: 'cyan' })
                    : paint('│', { color: RAIL_COLOR })

              // The scrollbar is its own line, inset one column from the right border, never the
              // border itself; any slack between the columns and it collects before it.
              return `${padEnd(cells(visible[row] ?? [], widths, isHighlighted, searching), width - 2 - measure(scrollbar))}${scrollbar} ${bar}`
            })

      return promptFrame({
        label: title ?? '',
        width,
        fullBleedX: true,
        footer: footer === '' ? undefined : footer,
        body: [
          closed(searchLine),
          joints('┬'),
          closed(cells(headers, widths, false, true)),
          joints('┼'),
          ...body,
          ...(actions.length === 0
            ? []
            : [
                closed(
                  paint(actions.map((action) => `${action.key} ${action.label}`).join('  ·  '), {
                    dim: true,
                  }),
                ),
              ]),
        ],
      })
    },
    canceled: () => '',
  }
}
