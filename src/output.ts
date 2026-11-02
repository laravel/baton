import stringWidth from 'string-width'
import type { CalloutContent } from './callout.js'
import type { Columns } from './columns.js'
import type { Zone } from './moment.js'
import { graphemes } from './keys.js'
import type { RawString } from './printable.js'
import { ask, type Prompt } from './prompt.js'
import type { Lines } from './render/lines.js'
import {
  boxWidth,
  contentColumns,
  contentColumnsAt,
  extendBlock,
  measureFor,
  openTimeline,
  usable,
  writeBlock,
} from './screen.js'
import { scripting } from './script.js'
import { layoutWidth, metricLayout, type MetricLayout, type MetricRow } from './sparkline.js'
import type { TaskLogger, TaskMessage } from './task-log.js'
import { createTaskStore, headlessLogger } from './task-log.js'
import { liveViewShowing, show as showLive } from './terminal/live.js'
import type { View } from './terminal/view.js'
import { callout as calloutBlock, calloutMeasure, type CalloutType } from './views/callout.js'
import { metricChart as chartBlock } from './views/chart.js'
import { CHROME, codeBlock as codeBlockBlock, copyable as copyableBlock } from './views/code.js'
import type { CodeBlockState } from './views/code.js'
import { details as detailsBlock, type DetailEntry } from './views/details.js'
import { intro as introBlock, note, type NoteType } from './views/note.js'
import { autocomplete as autocompletePrompt } from './views/prompts/autocomplete.js'
import { confirm as confirmPrompt } from './views/prompts/confirm.js'
import {
  dataTable as dataTablePrompt,
  type DataTableAction,
  type DataTableChoice as RowChoice,
  type DataTableFeed as RowFeed,
  type DataTableRow,
} from './views/prompts/data-table.js'
import { dateTime as dateTimePrompt } from './views/prompts/date-time.js'
import {
  multiselect as multiselectPrompt,
  type MultiSelectOption,
} from './views/prompts/multi-select.js'
import { numberInput } from './views/prompts/number-input.js'
import type { Info } from './views/prompts/options.js'
import { select as selectPrompt, type SelectOption } from './views/prompts/select.js'
import { textarea as textareaPrompt } from './views/prompts/textarea.js'
import { PASSWORD_MASK, password as passwordPrompt, textInput } from './views/prompts/text-input.js'
import { FRAMES, INTERVAL, spinnerFrame, taskFrame, taskSummary } from './views/spinner.js'
import { table as tableBlock, type TableRow } from './views/table.js'
import { value as valueBlock } from './views/value.js'
import { expandTabs, longestToken } from './wrap.js'
import type { RequiredOption } from './validate.js'

/**
 * Everything a command says to a person: blocks written to the timeline, and views drawn live at
 * the bottom of it until they end.
 */

/** Opens a command. Its own block, not a note — see `intro` in `views/note.ts`. */
export function intro(message: string): void {
  writeBlock(introBlock(message))
}

const noteOf =
  (type: NoteType) =>
  (message: string): void => {
    writeBlock(note(message, type, measureFor(longestToken(message)), usable() + 1))
  }

export const success = noteOf('success')
export const info = noteOf('info')
export const warning = noteOf('warning')
export const error = noteOf('error')

/**
 * A titled block for something that needs more than a line: prose, a list, a link. A note is the
 * one-liner; this is what to reach for when the message has steps in it.
 *
 * Content is a string or a list of parts built with the factories in `@laravel/baton/callout`.
 */
export function callout(
  label: string,
  content: string | readonly CalloutContent[],
  options: { type?: CalloutType; info?: string } = {},
): void {
  const parts = typeof content === 'string' ? [content] : content

  writeBlock(
    calloutBlock({
      label,
      content: parts,
      type: options.type,
      info: options.info,
      // The right border, and a column of air before it: a line that runs flush into the frame
      // reads as overflowing it, which is the opposite of what growing the box is for.
      width: measureFor(calloutMeasure(parts) + 2),
    }),
  )
}

/** A titled box holding one value: what a prompt collapses into, or a value found rather than asked. */
export function value(label: string, shown: string | RawString, info?: string): void {
  writeBlock(valueBlock(label, shown, info, boxWidth()))
}

/** A cell may hold several lines; everything after the first renders dim with `subtext`. */
export function table(options: {
  headers?: readonly string[]
  rows: readonly TableRow[]
  /** Dim every line of a cell after the first, for a value with a description under it. */
  subtext?: boolean
}): void {
  writeBlock(tableBlock({ ...options, columns: usable() }))
}

/**
 * Output by default, or with `result`. Any other language is code, colored once a CLI has
 * registered it; see `registerLanguage`.
 */
export function codeBlock(
  code: string,
  language = 'output',
  options: {
    title?: string
    footer?: string
    state?: CodeBlockState
    /** Grow to fit the longest line, as far as the terminal allows, rather than wrap it. */
    fit?: boolean
  } = {},
): void {
  const { fit = false, ...rest } = options
  const shown = expandTabs(code)
  const width = fit ? measureFor(outputMeasure(shown, rest.title)) : boxWidth()

  writeBlock(codeBlockBlock({ code: shown, language, ...rest, width }))
}

/**
 * Something to copy and paste somewhere else, like a command or a line for a dotfile. Unlike
 * `codeBlock`, nothing is drawn beside the text and no line is wrapped, so it copies out clean.
 */
export function copyable(code: string, options: { title?: string } = {}): void {
  writeBlock(copyableBlock(expandTabs(code), options.title, boxWidth()))
}

export type OutputStep = {
  title: string
  output: string
  footer?: string
  state: CodeBlockState
}

const SPARK_WIDTH = 60

/**
 * A metric as sparklines, a row per series.
 *
 * Grown past the shared box width until the line has `SPARK_WIDTH` columns, as far as the
 * terminal allows: a day is seventy-odd points, and in the columns a 64-wide box leaves beside the
 * figures a third of them would be folded away. The width comes from the layout, so every chart in
 * a run grows to the same size.
 */
export function metricChart(
  title: string,
  rows: readonly MetricRow[],
  options: { empty: string; footer?: string; layout?: MetricLayout },
): void {
  const layout = options.layout ?? metricLayout(rows)

  writeBlock(
    chartBlock({
      title,
      rows,
      ...options,
      layout,
      width: measureFor(layoutWidth(layout) + SPARK_WIDTH),
    }),
  )
}

/**
 * A sequence of steps, a box each, all at one width: sized per box they would step in and out
 * down the rail, which reads as structure where there is none.
 */
export function outputs(steps: readonly OutputStep[]): void {
  const shown = steps.map((step) => ({ ...step, output: expandTabs(step.output) }))
  const width = measureFor(
    Math.max(0, ...shown.map((step) => outputMeasure(step.output, step.title))),
  )

  for (const { title, output, footer, state } of shown) {
    writeBlock(
      codeBlockBlock({
        code: output,
        language: 'output',
        title,
        state,
        footer,
        // Only a step that ran can have printed nothing. One that never ran gets the dash an absent
        // value takes everywhere else, so its box is not a title pressed onto a footer.
        empty: state === 'idle' ? '—' : 'No output',
        width,
      }),
    )
  }
}

/**
 * The box width output needs to go unwrapped: its longest line with the padding, the border and a
 * column of air a grown callout also keeps — or its title, with the rule and corner beside it.
 */
const outputMeasure = (output: string, title: string | undefined): number =>
  Math.max(
    stringWidth(title ?? '') + 4,
    ...output
      .trim()
      .split('\n')
      .map((line) => stringWidth(line) + CHROME + 1),
  )

export function details(entries: readonly DetailEntry[]): void {
  writeBlock(detailsBlock(entries, contentColumns()))
}

/** What an update is about to change, old side then new, before anything is sent. */
export function change(label: string, was: string | null, now: string): void {
  details([{ label, value: `${was ?? '—'} →`, suffix: now }])
}

/**
 * A block of a CLI's own, built from the pieces in `@laravel/baton/components`, written to the
 * timeline like any of the above.
 */
export function block(lines: Lines): void {
  writeBlock(lines)
}

/**
 * Lines added to the last block rather than a new one, for output that arrives in pieces — a log
 * tail's batches — and should read as one run, with no rail line between each.
 */
export function writeAbove(lines: Lines): void {
  extendBlock(lines)
}

/**
 * A live view on the timeline, drawn until it ends. Opens the timeline first when it will draw, so
 * a view that comes before any block still hangs off the rail.
 */
export function show<State, Result>(view: View<State, Result>): Promise<Result> {
  if (process.stdout.isTTY && (view.keypress !== undefined || !liveViewShowing())) {
    openTimeline()
  }

  return showLive(view)
}

/**
 * Asks a question of a CLI's own and leaves the answer on the timeline, the way every built-in
 * prompt does. See `Prompt`.
 */
export { ask }

/** Where the items after `items` come from, for a table over a paged list, and how to search it. */
export type DataTableFeed<T> = {
  /** Every item there is to reach, when known — what the footer counts and the thumb spans. */
  total: number | null
  /** `items` was already everything. */
  done: boolean
  /** The next page, to append. `capped` when it stopped at a limit with more behind it. */
  more: () => Promise<{ items: readonly T[]; done: boolean; capped?: boolean }>
  /**
   * Search on the server. Without it, searching loads whatever is left and filters that — correct,
   * and slow only for a list nobody could search on the server anyway.
   */
  search?: ((query: string) => Promise<readonly T[]>) | undefined
}

export type DataTableOptions<T> = {
  title?: string | undefined
  /**
   * What the table chooses, for a table drawn without a title: it names the box a cancel leaves,
   * and it is the key a scripted answer goes under. Defaults to `title`.
   */
  label?: string | undefined
  items: readonly T[]
  columns: Columns<T>
  feed?: DataTableFeed<T> | undefined
  scroll?: number
  /** Extra keys that act on the highlighted row. Enter always selects. */
  actions?: readonly DataTableAction[]
  /** As `select`'s: false leaves nothing behind when the table collapses. */
  announce?: boolean
  /** How the chosen item reads once the table collapses. Defaults to joining its cells. */
  describe?:
    | ((item: T) => {
        value: string
        info?: string | undefined
        title?: string | undefined
      })
    | undefined
}

/**
 * The interactive table, the way `details` is the static list. On selection it collapses into
 * the box `value()` draws, so a resolved value reads the same however it was chosen.
 *
 * With `actions`, the answer says which key was pressed as well as which item — the caller has to
 * know whether Enter or `r` was hit. Without them there is only ever one answer: the item.
 */
export async function dataTable<T>(
  options: DataTableOptions<T> & { actions: readonly DataTableAction[] },
): Promise<{ item: T; action: string } | null>
export async function dataTable<T>(options: DataTableOptions<T>): Promise<T | null>
export async function dataTable<T>(
  options: DataTableOptions<T>,
): Promise<{ item: T; action: string } | T | null> {
  if (!process.stdout.isTTY && !scripting()) {
    return null
  }

  // The table deals in rows of text. Each row remembers the item it was drawn from, so what comes
  // back is the item itself — a search result included, though the table never loaded it.
  const drawn = new WeakMap<DataTableRow, T>()

  const toRows = (items: readonly T[]): DataTableRow[] =>
    items.map((item) => {
      const row = [...options.columns.row(item)]

      drawn.set(row, item)

      return row
    })

  const feed = options.feed
  const search = feed?.search

  const rows: RowFeed | undefined =
    feed === undefined
      ? undefined
      : {
          total: feed.total,
          done: feed.done,
          more: async () => {
            const page = await feed.more()

            return {
              rows: toRows(page.items),
              done: page.done,
              ...(page.capped === undefined ? {} : { capped: page.capped }),
            }
          },
          search: search === undefined ? undefined : async (query) => toRows(await search(query)),
        }

  const label = options.title ?? options.label ?? ''

  const chosen = await ask<unknown, RowChoice | null>({
    ...(dataTablePrompt({
      title: options.title,
      headers: options.columns.headers,
      rows: toRows(options.items),
      feed: rows,
      scroll: options.scroll ?? 10,
      actions: options.actions,
    }) as Prompt<unknown, RowChoice | null>),
    label,
    answer: (choice) => {
      const item = choice === null ? undefined : drawn.get(choice.row)

      if (choice === null || item === undefined || options.announce === false) {
        return null
      }

      const { value, info, title } = options.describe?.(item) ?? { value: choice.row.join(', ') }

      return { value, info, label: title }
    },
    canceled: () => '',
    fromScript: (answer) => {
      const { pick, action } =
        typeof answer === 'object' && answer !== null && 'pick' in answer
          ? (answer as { pick: unknown; action: string })
          : { pick: answer, action: 'select' }
      const all = toRows(options.items)
      const index =
        typeof pick === 'number'
          ? pick
          : all.findIndex((row) =>
              typeof pick === 'function' ? pick(drawn.get(row)) === true : row[0] === pick,
            )
      const row = all[index]

      if (row === undefined) {
        throw new Error(`No row in "${label}" matches ${String(pick)}.`)
      }

      return { index, row, action }
    },
  })

  const item = chosen === null ? undefined : drawn.get(chosen.row)

  if (chosen === null || item === undefined) {
    return null
  }

  return options.actions === undefined ? item : { item, action: chosen.action }
}

/**
 * A password prompt takes no default: a pre-filled secret nobody can read is a trap. Nor a prefix
 * or suffix, which would print beside the bullets part of what they are there to hide.
 */
export type PasswordOptions = Omit<TextOptions, 'defaultValue' | 'prefix' | 'suffix'>

export type TextOptions = {
  label: string
  placeholder?: string
  defaultValue?: string
  hint?: string
  /** Dim text before the value, outside it. The collapsed answer reads all three together. */
  prefix?: string
  /** Dim text after the value, outside it. */
  suffix?: string
  required?: RequiredOption
  validate?: ((value: string) => string | undefined) | undefined
  transform?: ((value: string) => string) | undefined
}

/** Resolves with the entered value. Collapses into `value()` on submit. */
export const text = (options: TextOptions): Promise<string> =>
  ask({
    ...textInput(options),
    answer: (entered) => ({
      value: (options.prefix ?? '') + entered + (options.suffix ?? ''),
    }),
  })

/**
 * As `text`, but the value renders as bullets throughout. Only the bullets reach the answered and
 * canceled blocks — the real value is only ever returned.
 */
export const password = (options: PasswordOptions): Promise<string> =>
  ask({
    ...passwordPrompt(options),
    answer: (entered) => ({ value: PASSWORD_MASK.repeat(graphemes(entered).length) }),
  })

export type NumberOptions = {
  label: string
  placeholder?: string
  defaultValue?: number
  hint?: string
  min?: number
  max?: number
  step?: number
  required?: RequiredOption
  validate?: ((value: number) => string | undefined) | undefined
}

/** Resolves with the number, or null when left blank and not required. */
export async function number(options: NumberOptions): Promise<number | null> {
  const entered = await ask({
    ...numberInput({
      ...options,
      defaultValue: options.defaultValue === undefined ? '' : String(options.defaultValue),
    }),
    fromScript: (answer) =>
      typeof answer === 'number' || typeof answer === 'string' ? String(answer) : '',
  })

  return entered.trim() === '' ? null : Number(entered)
}

/**
 * Below this, a search box is chrome for nothing: the whole list is already on screen, and the
 * `/ Search` row costs a line and a keybinding to filter four items.
 *
 * Applied here so the threshold is written once rather than at every call site, and so the two
 * prompts agree on it. The view draws what it is told.
 */
const SEARCHABLE_FROM = 10

const searchable = (options: { searchable?: boolean; options: readonly unknown[] }): boolean =>
  options.searchable === true && options.options.length >= SEARCHABLE_FROM

export type SelectOptions = {
  label: string
  options: readonly SelectOption[]
  defaultValue?: string
  hint?: string
  info?: Info<SelectOption | undefined>
  scroll?: number
  searchable?: boolean
  validate?: ((value: string) => string | undefined) | undefined
  /**
   * Whether the answer stays on screen. A picker collapses into `value()` by default, so a
   * value reads the same however it was arrived at — but a caller that is about to print the
   * same thing in full does not want it said twice.
   */
  announce?: boolean
}

/** Resolves with the chosen option's value. Collapses into `value()` on submit. */
export async function select(options: SelectOptions): Promise<string> {
  const prompt = selectPrompt({ ...options, searchable: searchable(options) })

  return ask(options.announce === false ? { ...prompt, answer: () => null } : prompt)
}

export type DateTimeOptions = {
  label: string
  /** Defaults to `latest`. */
  defaultValue?: Date
  /** The window. Nothing outside it can be submitted, so there is nothing to validate. */
  earliest: Date
  latest: Date
  hint?: string
  /** Show and take UTC rather than the machine's local time, for a CLI whose timestamps are UTC. */
  utc?: boolean
}

/** A moment in time, a field at a time. Resolves with a `Date`. */
export async function dateTime(options: DateTimeOptions): Promise<Date> {
  const zone: Zone = options.utc === true ? 'utc' : 'local'

  return ask(dateTimePrompt({ ...options, zone }))
}

export type ConfirmOptions = {
  label: string
  defaultValue?: boolean
  yes?: string
  no?: string
  hint?: string
  info?: Info<boolean>
  required?: RequiredOption
  validate?: ((value: boolean) => string | undefined) | undefined
}

/** Resolves with the answer. Collapses into `value()` with the yes/no label. */
export const confirm = (options: ConfirmOptions): Promise<boolean> => ask(confirmPrompt(options))

export type MultiSelectOptions = {
  label: string
  options: readonly MultiSelectOption[]
  defaultValues?: readonly string[]
  hint?: string
  info?: Info<readonly MultiSelectOption[]>
  scroll?: number
  searchable?: boolean
  required?: RequiredOption
  validate?: ((values: readonly string[]) => string | undefined) | undefined
}

/** Resolves with the chosen values, in the order the options were offered. */
export const multiselect = (options: MultiSelectOptions): Promise<readonly string[]> =>
  ask(multiselectPrompt({ ...options, searchable: searchable(options) }))

export type AutoCompleteOptions = {
  label: string
  options: readonly string[] | ((value: string) => readonly string[])
  placeholder?: string
  defaultValue?: string
  hint?: string
  required?: RequiredOption
  validate?: ((value: string) => string | undefined) | undefined
  transform?: ((value: string) => string) | undefined
}

/** A text input that suggests the rest of its best match. The value need not be one of them. */
export const autocomplete = (options: AutoCompleteOptions): Promise<string> =>
  ask(autocompletePrompt(options))

export type TextareaOptions = {
  label: string
  placeholder?: string
  defaultValue?: string
  hint?: string
  required?: RequiredOption
  rows?: number
  validate?: ((value: string) => string | undefined) | undefined
  transform?: ((value: string) => string) | undefined
}

/** Enter starts a new line, so Ctrl-D is what submits. */
export const textarea = (options: TextareaOptions): Promise<string> => ask(textareaPrompt(options))

export type TaskOptions = {
  label: string
  /** The dim line under the label, for what is happening right now. */
  status?: string
  /** How many log lines stay on screen. */
  limit?: number
  /** Leave the messages on the timeline once it finishes. */
  keepSummary?: boolean
}

/**
 * Runs `work` while showing what it reports. The logger is always safe to call — headless runs
 * get a no-op one — so a task never has to ask whether anyone is watching.
 */
export async function task<T>(
  options: TaskOptions,
  work: (log: TaskLogger) => Promise<T>,
): Promise<T> {
  const limit = options.limit ?? 10
  const store = createTaskStore(limit, options.status ?? '')

  if (!process.stdout.isTTY && !scripting()) {
    return work(headlessLogger)
  }

  const result = await show<number, T>({
    state: 0,
    render: (frame, columns) =>
      taskFrame({
        label: options.label,
        snapshot: store.snapshot(),
        frame,
        limit,
        width: contentColumnsAt(columns),
        columns,
      }),
    start: ({ update, done, fail }) => {
      const timer = setInterval(() => update((frame) => frame + 1), INTERVAL)
      const unsubscribe = store.subscribe(() => update((frame) => frame))

      work(store.logger).then(done, fail)

      return () => {
        clearInterval(timer)
        unsubscribe()
      }
    },
  })

  summarize(options, store.snapshot().messages)

  return result
}

function summarize(options: TaskOptions, messages: readonly TaskMessage[]): void {
  if (options.keepSummary === true && messages.length > 0) {
    writeBlock(taskSummary(options.label, messages, contentColumns()))
  }
}

/** A label and the work it stands for. `task` is the same idea when the work has more to say. */
export function spin<T>(label: string, work: () => Promise<T>): Promise<T> {
  return show<number, T>({
    state: 0,
    render: (frame, columns) => spinnerFrame(label, frame, columns),
    start: ({ update, done, fail }) => {
      const timer = setInterval(() => update((frame) => (frame + 1) % FRAMES.length), INTERVAL)

      work().then(done, fail)

      return () => clearInterval(timer)
    },
  })
}

export type {
  Columns,
  DataTableAction,
  DetailEntry,
  Info,
  MultiSelectOption,
  Prompt,
  SelectOption,
  TableRow,
  View,
}
