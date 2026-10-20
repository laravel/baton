import { RAIL_COLOR } from '../../glyphs.js'
import { contentWidth } from '../../render/box.js'
import { padEnd, rule } from '../../render/lines.js'
import { paint } from '../../render/style.js'
import { ctrl } from '../../keys.js'
import type { Key } from '../../terminal/keypress.js'
import { clampIndex, type Window, windowFor, wrapIndex } from '../../scroll.js'

/** What `select` and `multiselect` share: a scrolling list of options and how to move through it. */

export type Option = { value: string; label: string }

/**
 * The box's footer. A function is passed whatever is currently highlighted or ticked, so a
 * prompt can count, price or describe the selection as it changes.
 */
export type Info<T> = string | undefined | ((current: T) => string | undefined)

export const infoText = <T>(info: Info<T>, current: T): string | undefined =>
  typeof info === 'function' ? info(current) : info

/**
 * Filtering a list the prompt already holds. Options fetched per keystroke are a different thing
 * and would make this view sometimes async.
 */
export const filterOptions = (options: readonly Option[], query: string): readonly Option[] =>
  query === ''
    ? options
    : options.filter((option) => option.label.toLowerCase().includes(query.toLowerCase()))

/**
 * Always drawn when a prompt is searchable, so entering search costs no vertical shift. The rule
 * below it is part of the row — the query is chrome, not one of the things being chosen.
 */
export function searchRow(query: string, active: boolean, width: number): string[] {
  const slash = active ? paint('/ ', { color: 'cyan' }) : paint('/ ', { dim: true })
  const text =
    query === ''
      ? paint(active ? '█' : 'Search', { dim: true })
      : paint(`${query}${active ? '█' : ''}`)

  return [`${slash}${text}`, rule(contentWidth(width), RAIL_COLOR)]
}

/** `› ◻ ` before the label, then the box's padding and right border after it. */
const CHROME = 6

export const optionLabelWidth = (width: number, scrollable: boolean): number =>
  width - CHROME - (scrollable ? 1 : 0)

/**
 * Moving the highlight, which both prompts do identically. Returns null when the keystroke is not
 * navigation, leaving the caller to handle its own keys.
 *
 * Stepping wraps — pressing up on the first option lands on the last — while paging clamps.
 */
export function navigate(
  current: Window,
  input: string,
  key: Key,
  count: number,
  scroll: number,
): Window | null {
  const step = (delta: number): Window =>
    windowFor(wrapIndex(current.highlighted + delta, count), current.firstVisible, scroll)

  const page = (delta: number): Window =>
    windowFor(clampIndex(current.highlighted + delta, count), current.firstVisible, scroll)

  if (
    key.upArrow ||
    key.leftArrow ||
    (key.tab && key.shift) ||
    ctrl(input, key, 'p') ||
    ctrl(input, key, 'b') ||
    input === 'k' ||
    input === 'h'
  ) {
    return step(-1)
  }

  if (
    key.downArrow ||
    key.rightArrow ||
    key.tab ||
    ctrl(input, key, 'n') ||
    ctrl(input, key, 'f') ||
    input === 'j' ||
    input === 'l'
  ) {
    return step(1)
  }

  if (key.pageUp) {
    return page(-scroll)
  }

  if (key.pageDown) {
    return page(scroll)
  }

  return null
}

/**
 * One option, with the scrollbar at the right: its own line, inset from the border by the box's
 * padding — never the border itself.
 */
export function optionRow(content: string, row: number, thumb: number, width: number): string {
  if (thumb < 0) {
    return content
  }

  const bar = row === thumb ? paint('┃', { color: 'cyan' }) : paint('│', { color: RAIL_COLOR })

  return `${padEnd(content, contentWidth(width) - 2)}${bar}`
}
