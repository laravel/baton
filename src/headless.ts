import { headlessLogger } from './task-log.js'

/**
 * The human-output surface, taken straight from the module that implements it rather than
 * restated here — restating it meant every new prompt had to be declared twice, and they drifted.
 *
 * `typeof import` is erased, so naming the module costs nothing at runtime and JSON runs still
 * never load Ink. `Omit` rather than a list of names on purpose: a new export belongs to the
 * surface by default, and this file stops compiling until it has a no-op.
 *
 * `cancel` is left out because it returns `never`: it ends the process, and there is no no-op
 * version of that.
 *
 * A CLI with views of its own extends both halves the same way: its surface re-exports this one,
 * and its headless object spreads `headlessUi`.
 */
export type Ui = Omit<typeof import('./output.js'), 'cancel'>

/** Handed back on JSON runs, so human chrome can never leak into machine output. */
export const headlessUi: Ui = {
  note: () => {},
  callout: () => {},
  intro: () => {},
  success: () => {},
  info: () => {},
  warning: () => {},
  error: () => {},
  answered: () => {},
  table: () => {},
  codeBlock: () => {},
  outputSteps: () => {},
  metricChart: () => {},
  dataList: () => {},
  slideIn: () => Promise.resolve(),

  // A headless run answers nothing, so every prompt reports the absence of an answer rather than
  // a value someone might act on. `confirm` says no: it guards the destructive commands.
  text: () => Promise.resolve(''),
  password: () => Promise.resolve(''),
  textarea: () => Promise.resolve(''),
  autocomplete: () => Promise.resolve(''),
  select: () => Promise.resolve(''),
  multiselect: () => Promise.resolve([]),
  number: () => Promise.resolve(null),
  confirm: () => Promise.resolve(false),
  dataTable: () => Promise.resolve(null),
  // The window's end, which is the default the prompt would have opened on.
  dateTime: (options) => Promise.resolve(options.latest),

  task: (_options, work) => work(headlessLogger),
  spin: (_label, work) => work(),
}
