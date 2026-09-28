import { writeOut } from './streams.js'
import type { Instance } from 'ink'
import type { ReactElement } from 'react'
import { render } from 'ink'
import { Text } from './components/Text.js'
import { EXIT_CODES } from './exit-codes.js'
import { AutoComplete } from './components/AutoComplete.js'
import type { CalloutType } from './components/Callout.js'
import { Callout, calloutMeasure } from './components/Callout.js'
import { expandTabs, longestToken } from './wrap.js'
import { CHROME, CodeBlock, type CodeBlockState } from './components/CodeBlock.js'
import { MetricChart } from './components/MetricChart.js'
import { layoutWidth, metricLayout, type MetricLayout, type MetricRow } from './sparkline.js'
import stringWidth from 'string-width'
import { Confirm } from './components/Confirm.js'
import type { DetailEntry } from './components/DataList.js'
import { DataList } from './components/DataList.js'
import { DateTime } from './components/DateTime.js'
import type { Columns } from './columns.js'
import type {
  DataTableAction,
  DataTableChoice as RowChoice,
  DataTableFeed as RowFeed,
  DataTableRow,
} from './components/DataTable.js'
import { DataTable } from './components/DataTable.js'
import { Gutter } from './components/Gutter.js'
import { Intro } from './components/Intro.js'
import type { MultiSelectOption } from './components/MultiSelect.js'
import { MultiSelect } from './components/MultiSelect.js'
import { NumberInput } from './components/NumberInput.js'
import type { NoteType } from './components/Note.js'
import { PASSWORD_MASK, Password } from './components/Password.js'
import { Note } from './components/Note.js'
import type { TableRow } from './components/Table.js'
import { Table } from './components/Table.js'
import type { SelectOption } from './components/Select.js'
import { Select } from './components/Select.js'
import { SlideIn, SlideInFrame } from './components/SlideIn.js'
import { Spinner } from './components/Spinner.js'
import { Task, TaskMessages } from './components/Task.js'
import { Textarea } from './components/Textarea.js'
import { TextInput } from './components/TextInput.js'
import { TitledBox } from './components/TitledBox.js'
import type { CalloutContent } from './callout.js'
import { glyph } from './glyphs.js'
import { pieces, relative, toMoment, type Zone } from './moment.js'
import { graphemes } from './keys.js'
import { type Info, infoText } from './options.js'
import type { RequiredOption } from './validate.js'
import type { TaskLogger, TaskMessage } from './task-log.js'
import { createTaskStore, headlessLogger } from './task-log.js'
import { scripting, takeAnswer } from './script.js'
import {
  boxWidth,
  claim,
  close,
  contentColumns,
  measureFor,
  openTimeline,
  release,
  toText,
  usable,
  withScreen,
  writeBlock,
  writeOpener,
} from './screen.js'

/**
 * Everything a command says to a person. One-shot blocks go through `renderToString`, so a static
 * command never mounts a reconciler.
 */

function note(message: string, type: NoteType): void {
  writeBlock(<Note message={message} type={type} width={measureFor(longestToken(message))} />)
}

/** Opens a command. Its own component, not a `note` — see `Intro`. */
export function intro(message: string): void {
  writeBlock(<Intro message={message} />)
}
export const success = (message: string): void => note(message, 'success')
export const info = (message: string): void => note(message, 'info')
export const warning = (message: string): void => note(message, 'warning')
export const error = (message: string): void => note(message, 'error')

/**
 * A titled block for something that needs more than a line: prose, a list, a link. `note` is the
 * one-liner; this is what to reach for when the message has steps in it.
 *
 * Content is a string or a list of parts built with the factories in `callout.ts` (`@laravel/nib/callout`), which hold
 * no Ink and so cost a JSON run nothing to import.
 */
export function callout(
  label: string,
  content: string | readonly CalloutContent[],
  options: { type?: CalloutType; info?: string } = {},
): void {
  const parts = typeof content === 'string' ? [content] : content

  writeBlock(
    <Callout
      label={label}
      content={parts}
      type={options.type}
      info={options.info}
      // The right border, and a column of air before it: a line that runs flush into the frame
      // reads as overflowing it, which is the opposite of what growing the box is for.
      width={measureFor(calloutMeasure(parts) + 2)}
    />,
  )
}

/** A titled box holding one value: what a prompt collapses into, or a value found rather than asked. */
export function value(label: string, shown: string, info?: string): void {
  writeBlock(
    <Gutter symbol={glyph.success} isBox={true}>
      <TitledBox title={label} footer={info} width={boxWidth()}>
        <Text>{shown}</Text>
      </TitledBox>
    </Gutter>,
  )
}

/** A cell may hold several lines; everything after the first renders dim. */
export function table(options: {
  headers?: readonly string[]
  rows: readonly TableRow[]
  /** Dim every line of a cell after the first, for a value with a description under it. */
  subtext?: boolean
}): void {
  writeBlock(
    <Table
      headers={options.headers}
      rows={options.rows}
      columns={usable()}
      subtext={options.subtext}
    />,
  )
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

  writeBlock(<CodeBlock code={shown} language={language} {...rest} width={width} />)
}

export type OutputStep = {
  title: string
  output: string
  footer?: string
  state: CodeBlockState
}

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
    <MetricChart
      title={title}
      rows={rows}
      {...options}
      layout={layout}
      width={measureFor(layoutWidth(layout) + SPARK_WIDTH)}
    />,
  )
}

const SPARK_WIDTH = 60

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
      <CodeBlock
        code={output}
        language="output"
        title={title}
        state={state}
        {...(footer === undefined ? {} : { footer })}
        // Only a step that ran can have printed nothing. One that never ran gets the dash an absent
        // value takes everywhere else, so its box is not a title pressed onto a footer.
        empty={state === 'idle' ? '—' : 'No output'}
        width={width}
      />,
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
  writeBlock(<DataList entries={entries} width={contentColumns()} />)
}

/** What an update is about to change, old side then new, before anything is sent. */
export function change(label: string, was: string | null, now: string): void {
  details([{ label, value: `${was ?? '—'} →`, suffix: now }])
}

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
 */
type PromptHandlers<Submitted, Canceled> = {
  width: number
  onSubmit: (value: Submitted) => void
  onCancel: (value: Canceled) => void
}

type PromptSpec<Submitted, Canceled> = {
  /** The title of the box, and of the answered and canceled blocks that replace it. */
  label: string
  element: (handlers: PromptHandlers<Submitted, Canceled>) => ReactElement
  /**
   * How the answer reads once the prompt collapses. `null` leaves no block behind, and `label`
   * overrides the prompt's own — a chosen table row names itself.
   */
  describe: (
    value: Submitted,
  ) => { value: string; info?: string | undefined; label?: string | undefined } | null
  /** How the abandoned answer reads in the canceled block. */
  canceled: (value: Canceled) => string
  /** A scripted answer as the prompt would have submitted it; see `@laravel/nib/testing`. */
  fromAnswer?: (answer: unknown) => Submitted
}

/**
 * Mount a prompt, wait for it, and leave the right block on the timeline.
 *
 * Every prompt does exactly this and used to do it in its own copy, which is how a race in
 * `close()` came to need fixing fourteen times.
 */
async function runPrompt<Submitted, Canceled>(
  spec: PromptSpec<Submitted, Canceled>,
): Promise<Submitted> {
  const scripted = takeAnswer(spec.label)

  // Nothing mounts: the answer goes straight to the box a real one collapses into.
  if (scripted !== undefined) {
    const submitted = spec.fromAnswer
      ? spec.fromAnswer(scripted.answer)
      : (scripted.answer as Submitted)
    const described = spec.describe(submitted)

    if (described !== null) {
      value(described.label ?? spec.label, described.value, described.info)
    }

    return submitted
  }

  if (!claim()) {
    release()

    throw new Error(
      `Cannot ask "${spec.label}" while another view is on screen. A prompt inside a \`spin\` or \`task\` cannot be seen or typed into — resolve what you need before the work starts.`,
    )
  }

  try {
    const submitted = await new Promise<Submitted>((resolve) => {
      openTimeline()

      const instance: Instance = render(
        spec.element({
          width: boxWidth(),
          onSubmit: (value) => {
            void close(instance).then(() => resolve(value))
          },
          onCancel: (value) => {
            void close(instance).then(() => cancel(spec.label, spec.canceled(value)))
          },
        }),
        { exitOnCtrlC: false },
      )
    })

    const described = spec.describe(submitted)

    if (described !== null) {
      value(described.label ?? spec.label, described.value, described.info)
    }

    return submitted
  } finally {
    // In a `finally`, not on submit: a prompt that throws would otherwise leave the count up and
    // every later view would quietly decline to draw.
    release()
  }
}

/**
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

  const chosen = await runPrompt<RowChoice | null, void>({
    label: options.title ?? options.label ?? '',
    // The width it is handed goes unused: a table fills the terminal rather than sharing the
    // fixed box rhythm, which is why it draws its own right edge.
    element: ({ onSubmit, onCancel }) => (
      <DataTable
        title={options.title}
        headers={options.columns.headers}
        rows={toRows(options.items)}
        feed={rows}
        scroll={options.scroll ?? 10}
        actions={options.actions}
        columns={usable()}
        onSubmit={onSubmit}
        onCancel={() => onCancel()}
      />
    ),
    describe: (choice) => {
      const item = choice === null ? undefined : drawn.get(choice.row)

      if (choice === null || item === undefined || options.announce === false) {
        return null
      }

      const { value, info, title } = options.describe?.(item) ?? { value: choice.row.join(', ') }

      return { value, info, label: title }
    },
    canceled: () => '',
    fromAnswer: (answer) => {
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
        throw new Error(
          `No row in "${options.title ?? options.label ?? ''}" matches ${String(pick)}.`,
        )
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
 * Renders the canceled block and stops the program.
 *
 * Ctrl-C is not a value a command has to handle, it ends the run. The frame stays gray — the
 * glyph, title and message carry the state, as everywhere else.
 */
function cancel(label: string, value: string): never {
  writeBlock(
    <>
      <Gutter isBox={true} symbol={glyph.failure}>
        <TitledBox title={label} titleColor="red" width={boxWidth()}>
          <Text dimColor strikethrough>
            {value === '' ? ' ' : value}
          </Text>
        </TitledBox>
      </Gutter>
      <Gutter>
        <Text color="red">Canceled.</Text>
      </Gutter>
    </>,
  )

  process.exit(EXIT_CODES.interrupted)
}

/** A password prompt takes no default: a pre-filled secret nobody can read is a trap. */
export type PasswordOptions = Omit<TextOptions, 'defaultValue'>

export type TextOptions = {
  label: string
  placeholder?: string
  defaultValue?: string
  hint?: string
  required?: RequiredOption
  validate?: ((value: string) => string | undefined) | undefined
  transform?: ((value: string) => string) | undefined
}

/**
 * Both text prompts, since they differ only in whether the value is shown. The masked value is
 * what reaches `value()` and the canceled block — the real one is only ever returned.
 */
async function runTextInput(options: TextOptions, masked: boolean): Promise<string> {
  const display = (value: string): string =>
    masked ? PASSWORD_MASK.repeat(graphemes(value).length) : value

  return runPrompt<string, string>({
    label: options.label,
    element: ({ width, onSubmit, onCancel }) => {
      const shared = {
        label: options.label,
        placeholder: options.placeholder ?? '',
        hint: options.hint ?? '',
        required: options.required ?? false,
        validate: options.validate,
        transform: options.transform,
        width,
        onSubmit,
        onCancel,
      }

      return masked ? (
        <Password {...shared} />
      ) : (
        <TextInput {...shared} defaultValue={options.defaultValue ?? ''} />
      )
    },
    describe: (value) => ({ value: display(value) }),
    canceled: display,
  })
}

/** Resolves with the entered value. Collapses into `value()` on submit. */
export const text = (options: TextOptions): Promise<string> => runTextInput(options, false)

/** As `text`, but the value renders as bullets throughout. */
export const password = (options: PasswordOptions): Promise<string> => runTextInput(options, true)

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
  const entered = await runPrompt<string, string>({
    label: options.label,
    element: ({ width, onSubmit, onCancel }) => (
      <NumberInput
        label={options.label}
        placeholder={options.placeholder ?? ''}
        defaultValue={options.defaultValue === undefined ? '' : String(options.defaultValue)}
        hint={options.hint ?? ''}
        min={options.min}
        max={options.max}
        step={options.step ?? 1}
        required={options.required ?? false}
        validate={options.validate}
        width={width}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    ),
    describe: (value) => ({ value }),
    canceled: (value) => value,
    fromAnswer: (answer) =>
      typeof answer === 'number' || typeof answer === 'string' ? String(answer) : '',
  })

  return entered.trim() === '' ? null : Number(entered)
}

/**
 * Below this, a search box is chrome for nothing: the whole list is already on screen, and the
 * `/ Search` row costs a line and a keybinding to filter four items.
 *
 * Applied here so the threshold is written once rather than at every call site, and so the two
 * prompts agree on it. The component draws what it is told.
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
  const chosen = (value: string): SelectOption | undefined =>
    options.options.find((option) => option.value === value)

  return runPrompt<string, string>({
    label: options.label,
    element: ({ width, onSubmit, onCancel }) => (
      <Select
        label={options.label}
        options={options.options}
        defaultValue={options.defaultValue ?? ''}
        hint={options.hint ?? ''}
        info={options.info}
        scroll={options.scroll ?? 5}
        searchable={searchable(options)}
        validate={options.validate}
        width={width}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    ),
    describe: (value) =>
      options.announce === false
        ? null
        : {
            value: chosen(value)?.label ?? value,
            info: infoText(options.info, chosen(value)),
          },
    canceled: (label) => label,
  })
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

/** A moment in time, a field at a time. Resolves with a `Date`; see `DateTime`. */
export async function dateTime(options: DateTimeOptions): Promise<Date> {
  const zone: Zone = options.utc === true ? 'utc' : 'local'

  return runPrompt<Date, Date>({
    label: options.label,
    element: ({ width, onSubmit, onCancel }) => (
      <DateTime
        label={options.label}
        defaultValue={options.defaultValue}
        earliest={options.earliest}
        latest={options.latest}
        {...(options.hint === undefined ? {} : { hint: options.hint })}
        zone={zone}
        width={width}
        onSubmit={onSubmit}
        onCancel={() => onCancel(options.defaultValue ?? options.latest)}
      />
    ),
    describe: (value) => ({
      value: stamp(value, zone),
      info: relative(toMoment(value, zone), new Date(), zone),
    }),
    canceled: (value) => stamp(value, zone),
    fromAnswer: (answer) => (answer instanceof Date ? answer : new Date(String(answer))),
  })
}

/** `2026-09-15 14:30 UTC` — what the prompt showed, not the ISO a caller sends on. */
const stamp = (value: Date, zone: Zone): string =>
  pieces(toMoment(value, zone), zone)
    .map((piece) => piece.text + piece.after)
    .join('')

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
export async function confirm(options: ConfirmOptions): Promise<boolean> {
  const yes = options.yes ?? 'Yes'
  const no = options.no ?? 'No'

  return runPrompt<boolean, string>({
    label: options.label,
    element: ({ width, onSubmit, onCancel }) => (
      <Confirm
        label={options.label}
        defaultValue={options.defaultValue ?? true}
        yes={yes}
        no={no}
        hint={options.hint ?? ''}
        info={options.info}
        required={options.required ?? false}
        validate={options.validate}
        width={width}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    ),
    describe: (value) => ({ value: value ? yes : no, info: infoText(options.info, value) }),
    canceled: (chosen) => chosen,
  })
}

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
export async function multiselect(options: MultiSelectOptions): Promise<readonly string[]> {
  const picked = (values: readonly string[]): readonly MultiSelectOption[] =>
    options.options.filter((option) => values.includes(option.value))

  return runPrompt<readonly string[], readonly string[]>({
    label: options.label,
    element: ({ width, onSubmit, onCancel }) => (
      <MultiSelect
        label={options.label}
        options={options.options}
        defaultValues={options.defaultValues ?? []}
        hint={options.hint ?? ''}
        info={options.info}
        scroll={options.scroll ?? 5}
        searchable={searchable(options)}
        required={options.required ?? false}
        validate={options.validate}
        width={width}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    ),
    describe: (values) => ({
      value:
        values.length === 0
          ? 'None'
          : picked(values)
              .map((option) => option.label)
              .join('\n'),
      info: infoText(options.info, picked(values)) ?? `${values.length} selected`,
    }),
    canceled: (labels) => labels.join(', '),
  })
}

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
export async function autocomplete(options: AutoCompleteOptions): Promise<string> {
  return runPrompt<string, string>({
    label: options.label,
    element: ({ width, onSubmit, onCancel }) => (
      <AutoComplete
        label={options.label}
        options={options.options}
        placeholder={options.placeholder ?? ''}
        defaultValue={options.defaultValue ?? ''}
        hint={options.hint ?? ''}
        required={options.required ?? false}
        validate={options.validate}
        transform={options.transform}
        width={width}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    ),
    describe: (value) => ({ value }),
    canceled: (value) => value,
  })
}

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
export async function textarea(options: TextareaOptions): Promise<string> {
  return runPrompt<string, string>({
    label: options.label,
    element: ({ width, onSubmit, onCancel }) => (
      <Textarea
        label={options.label}
        placeholder={options.placeholder ?? ''}
        defaultValue={options.defaultValue ?? ''}
        hint={options.hint ?? ''}
        required={options.required ?? false}
        rows={options.rows ?? 5}
        validate={options.validate}
        transform={options.transform}
        width={width}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    ),
    describe: (value) => ({ value }),
    canceled: (value) => value,
  })
}

export type TaskOptions = {
  label: string
  /** The dim line under the label, for what is happening right now. */
  status?: string
  /** How many log lines stay on screen. */
  limit?: number
  /** Leave the messages on the timeline once it finishes. */
  keepSummary?: boolean
}

/** What a finished task leaves behind: the label and everything it asked to be remembered. */
function TaskSummary({ label, messages }: { label: string; messages: readonly TaskMessage[] }) {
  return (
    <Gutter symbol={glyph.dot}>
      <Text>{label}</Text>
      <TaskMessages messages={messages} width={contentColumns()} />
    </Gutter>
  )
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

  if (!process.stdout.isTTY) {
    if (!scripting()) {
      return work(headlessLogger)
    }

    // A render with no terminal: nothing live to draw, but the summary it leaves behind is real.
    const result = await work(store.logger)

    summarize(options, store.snapshot().messages)

    return result
  }

  return withScreen(
    () =>
      render(<Task label={options.label} store={store} limit={limit} width={contentColumns()} />, {
        exitOnCtrlC: false,
      }),
    () => work(store.logger),
    () => summarize(options, store.snapshot().messages),
  )
}

function summarize(options: TaskOptions, messages: readonly TaskMessage[]): void {
  if (options.keepSummary === true && messages.length > 0) {
    writeBlock(<TaskSummary label={options.label} messages={messages} />)
  }
}

/**
 * Announces a command in ASCII. `*` marks the loud part of the message.
 *
 * It sits **under** the intro, not above it: the banner is what names the command, and art with no
 * title over it is a riddle. The rail line above it is written before the animation mounts rather
 * than after, so the art arrives in its final place instead of shifting down a line once it
 * settles — which is why this goes through `writeOpener` like every other block.
 */
export async function slideIn(message: string): Promise<void> {
  if (!process.stdout.isTTY) {
    return
  }

  const { fontFor } = await import('./font.js')
  const font = fontFor(message, contentColumns())

  // Too narrow for even the smallest face. See `fontFor`.
  if (font === null) {
    return
  }

  let signal = (): void => {}

  const finished = new Promise<void>((resolve) => {
    signal = resolve
  })

  writeOpener()

  const instance = render(<SlideIn message={message} font={font} onDone={signal} />, {
    exitOnCtrlC: false,
  })

  await finished
  await close(instance)

  writeOut(`${toText(<SlideInFrame message={message} font={font} />)}\n`)
}

/** A label and the work it stands for. `task` is the same idea when the work has more to say. */
export async function spin<T>(label: string, work: () => Promise<T>): Promise<T> {
  if (!process.stdout.isTTY) {
    return work()
  }

  return withScreen(() => render(<Spinner label={label} />, { exitOnCtrlC: false }), work)
}

export type {
  Columns,
  DataTableAction,
  DetailEntry,
  Info,
  MultiSelectOption,
  SelectOption,
  TableRow,
}
