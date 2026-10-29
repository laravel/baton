import { headlessLogger } from './task-log.js'
import { run, type View } from './terminal/view.js'

/**
 * The human-output surface, taken straight from the module that implements it rather than
 * restated here — restating it meant every new prompt had to be declared twice, and they drifted.
 *
 * The whole module rather than a list of names on purpose: a new export belongs to the surface by
 * default, and this file stops compiling until it has a no-op.
 */
export type Ui = typeof import('./output.js')

/**
 * A view with nobody watching: whatever it starts still runs to its end, and nothing is drawn.
 * One that waits on a keystroke would wait for ever, so it is refused instead.
 */
function runUnseen<State, Result>(view: View<State, Result>): Promise<Result> {
  if (view.keypress !== undefined) {
    return Promise.reject(
      new Error(
        'A view that takes input cannot be shown with nobody at the terminal. Check `isInteractive` first, or use `ask` with a `headless` answer.',
      ),
    )
  }

  return run(view, { columns: () => 80, draw: () => {} }).result
}

/** Handed back on JSON runs, so human chrome can never leak into machine output. */
export const headlessUi: Ui = {
  callout: () => {},
  intro: () => {},
  success: () => {},
  info: () => {},
  warning: () => {},
  error: () => {},
  value: () => {},
  table: () => {},
  codeBlock: () => {},
  copyable: () => {},
  outputs: () => {},
  metricChart: () => {},
  details: () => {},
  change: () => {},
  block: () => {},
  writeAbove: () => {},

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
  show: runUnseen,
  ask: (prompt) =>
    prompt.headless === undefined
      ? Promise.reject(
          new Error(
            `Cannot ask "${prompt.label}" with nobody at the terminal. Give the prompt a \`headless\` answer, or check \`isInteractive\` first.`,
          ),
        )
      : Promise.resolve(prompt.headless()),
}
