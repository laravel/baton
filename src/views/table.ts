import { cell } from '../cell.js'
import { computeColumnWidths } from '../column-widths.js'
import { glyph, RAIL_COLOR } from '../glyphs.js'
import { titledBox } from '../render/box.js'
import { gutter, GUTTER_WIDTH } from '../render/gutter.js'
import { padEnd, rule, width as measure, type Lines } from '../render/lines.js'
import { paint } from '../render/style.js'

/**
 * The static sibling of the data table: no viewport, no keys, just the rows.
 *
 * The box is sized to its content and only clamped by the terminal. The interactive table fills
 * the width on purpose — it has a scrollbar and a footer to hang off the right edge — but a static
 * table has nothing there, and stretching four short columns across 200 columns reads as a rule
 * with words at one end.
 *
 * A cell may hold several lines. With `subtext`, everything after the first renders dim — that is
 * how `usage` hangs a description under a value. Off by default: `cache:types` stacks a list of
 * regions in one cell, and every region there carries the same weight.
 *
 * `computeColumnWidths` never returns more than its budget, header floors included: a truncated
 * header beats a wrapped row.
 */
export type TableRow = readonly string[]

/** Each column costs a space either side, and every column but the first a separator. */
const PER_COLUMN = 3

const bar = paint('│', { color: RAIL_COLOR })

function row(values: readonly string[], widths: readonly number[], dim: boolean): string {
  return widths
    .map(
      (width, column) =>
        `${column > 0 ? bar : ''}${paint(` ${cell(values[column] ?? '', width)} `, { dim })}`,
    )
    .join('')
}

export function table(options: {
  headers?: readonly string[] | undefined
  rows: readonly TableRow[]
  /** The columns the table may draw into, rail included. */
  columns: number
  subtext?: boolean | undefined
}): Lines {
  const { headers = [], rows, columns, subtext = false } = options
  const columnCount =
    headers.length > 0 ? headers.length : Math.max(...rows.map((values) => values.length))
  const available = columns - GUTTER_WIDTH
  const widths = computeColumnWidths(
    headers,
    rows,
    columnCount,
    available - PER_COLUMN * columnCount,
  )

  // Content narrower than the terminal keeps its own width rather than being stretched to fit. `min`
  // still caps it: a header floor can push a shrunken column past its proportional share.
  const natural = widths.reduce((total, columnWidth) => total + columnWidth, 0)
  const width = Math.min(available, natural + PER_COLUMN * columnCount)

  /** A row closed by the right border, wherever the columns happen to end. */
  const closed = (line: string): string => `${padEnd(line, width - 1)}${bar}`

  const head =
    headers.length === 0
      ? []
      : [
          closed(row(headers, widths, true)),
          (() => {
            // The last column is closed by the `┤`, so it draws no `┼` of its own.
            const joints = paint(
              widths
                .map(
                  (columnWidth, index) =>
                    `${'─'.repeat(columnWidth + 2)}${index === widths.length - 1 ? '' : '┼'}`,
                )
                .join(''),
              { color: RAIL_COLOR },
            )

            return `${joints}${rule(width - 1 - measure(joints))}${paint('┤', { color: RAIL_COLOR })}`
          })(),
        ]

  const body = rows.flatMap((values) => {
    const stacked = values.map((value) => value.split('\n'))
    const height = Math.max(1, ...stacked.map((lines) => lines.length))

    return Array.from({ length: height }, (_, line) =>
      closed(
        row(
          stacked.map((lines) => lines[line] ?? ''),
          widths,
          subtext && line > 0,
        ),
      ),
    )
  })

  return gutter(titledBox([...head, ...body], { width, fullBleedX: true }), {
    symbol: glyph.dot,
    box: true,
  })
}
