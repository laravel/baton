/**
 * The pieces a CLI builds its own views from — the same ones every built-in block and prompt is
 * made of.
 *
 * A block is a function returning `Lines`, written with `ui.block`. A live view is a `View` — a
 * state, a `render` and a `keypress` — shown with `ui.show`; a question is a `Prompt`, asked with
 * `ui.ask`, which also collapses the answer into the timeline. All of it is plain functions over
 * strings, so a test checks a view by comparing what it renders.
 */

// Styling and layout.
export { cyan, dim, gray, paint, type Color, type Style } from './render/style.js'
export {
  beside,
  fit,
  padEnd,
  rule,
  stack,
  widest,
  width,
  wrap,
  type Lines,
} from './render/lines.js'
export { gutter, GUTTER_WIDTH, type GutterOptions } from './render/gutter.js'
export { closedContentWidth, contentWidth, titledBox, type BoxOptions } from './render/box.js'
export { codeSpans, prose } from './render/spans.js'
export { glyph, RAIL_COLOR } from './glyphs.js'
export { wrapProse } from './wrap.js'
export { truncate } from './truncate.js'

// The timeline's widths, at the terminal's width now or at one given.
export {
  BOX_WIDTH,
  boxWidth,
  boxWidthAt,
  columns,
  contentColumns,
  contentColumnsAt,
  measureFor,
  usable,
  usableAt,
} from './screen.js'

// Views and prompts.
export { Interrupted, run, type Control, type Host, type View } from './terminal/view.js'
export type { Key } from './terminal/keypress.js'
export type { Prompt } from './prompt.js'
export { graphemes, isCancel, isEnter, keystrokes } from './keys.js'
export { edit, type Edit } from './edit.js'
export { promptFrame } from './views/prompts/frame.js'
export { valueWithCursor } from './views/prompts/text-input.js'
export { FRAMES, INTERVAL, spinnerFrame } from './views/spinner.js'

// The built-in prompts as values, to adjust before asking: `ui.ask({ ...selectPrompt(…), answer })`.
export { textInput as textPrompt, password as passwordPrompt } from './views/prompts/text-input.js'
export { confirm as confirmPrompt } from './views/prompts/confirm.js'
export { select as selectPrompt } from './views/prompts/select.js'
export { multiselect as multiselectPrompt } from './views/prompts/multi-select.js'
export { autocomplete as autocompletePrompt } from './views/prompts/autocomplete.js'
export { numberInput as numberPrompt } from './views/prompts/number-input.js'
export { textarea as textareaPrompt } from './views/prompts/textarea.js'
export { dateTime as dateTimePrompt } from './views/prompts/date-time.js'
export { dataTable as dataTablePrompt } from './views/prompts/data-table.js'

export type { DetailEntry, DetailItem } from './views/details.js'
