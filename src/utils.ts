/** Measuring, wrapping and keyboard helpers. None of it loads Ink, so a JSON path may import it. */
export * from './keys.js'
export { printable } from './printable.js'
export { clampIndex, thumbRow, windowFor, wrapIndex, type Window } from './scroll.js'
export {
  layoutWidth,
  metricLayout,
  sparkline,
  type MetricLayout,
  type MetricRow,
} from './sparkline.js'
export { relativeTime } from './time.js'
export { truncate } from './truncate.js'
export { expandTabs, longestToken, tokenize, wrapLines, wrapProse } from './wrap.js'
export type { TaskLogger, TaskMessage } from './task-log.js'
