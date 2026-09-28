/**
 * The pieces a CLI builds its own views from. Everything here loads Ink, so reach it through a
 * dynamic import, as the surface is.
 */
export {
  boxWidth,
  close,
  columns,
  contentColumns,
  measureFor,
  screenInUse,
  toText,
  usable,
  withScreen,
  writeBlock,
  writeOpener,
} from './screen.js'
export { glyph, RAIL_COLOR } from './glyphs.js'
export { graphemes, isCancel, isEnter, keystrokes } from './keys.js'
export { wrapProse } from './wrap.js'
export { CodeSpans } from './components/Code.js'
export { Gutter, type GutterProps } from './components/Gutter.js'
export { Prose } from './components/Prose.js'
export { FRAMES, INTERVAL, Spinner } from './components/Spinner.js'
export { Text } from './components/Text.js'
export {
  closedContentWidth,
  contentWidth,
  Rule,
  TitledBox,
  type TitledBoxProps,
} from './components/TitledBox.js'
export type { DetailEntry, DetailItem } from './components/DataList.js'
