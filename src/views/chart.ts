import stringWidth from 'string-width'
import { glyph } from '../glyphs.js'
import { titledBox } from '../render/box.js'
import { gutter } from '../render/gutter.js'
import type { Lines } from '../render/lines.js'
import { paint } from '../render/style.js'
import {
  figureText,
  GAP,
  layoutWidth,
  metricLayout,
  sparkline,
  type MetricLayout,
  type MetricRow,
} from '../sparkline.js'
import { truncate } from '../truncate.js'

/** One metric: a row per series, each a name, a sparkline and a few figures. */

const SPARK_MIN = 8

export function metricChart(options: {
  title: string
  rows: readonly MetricRow[]
  /** Said in place of the rows when there are none. */
  empty: string
  footer?: string | undefined
  layout?: MetricLayout | undefined
  width: number
}): Lines {
  const { title, rows, empty, footer, width } = options
  const columns = options.layout ?? metricLayout(rows)
  const sparkWidth = Math.max(SPARK_MIN, width - layoutWidth(columns))

  const body =
    rows.length === 0
      ? [paint(empty, { dim: true })]
      : rows.map((row) => {
          const name = paint(truncate(row.name, columns.name).padEnd(columns.name + GAP), {
            dim: true,
          })
          const line = paint(
            sparkline(row.values, sparkWidth, row.ceiling).padEnd(sparkWidth + GAP),
            {
              color: 'green',
            },
          )
          const figures = row.figures
            .map((figure, column) => {
              const [label, value] = figure
              const pad = (columns.figures[column] ?? 0) - stringWidth(figureText(figure))

              return `${column === 0 ? '' : ' '.repeat(GAP)}${paint(`${label} `, { dim: true })}${paint(value, { color: 'green' })}${' '.repeat(Math.max(0, pad))}`
            })
            .join('')

          return `${name}${line}${figures}`
        })

  return gutter(titledBox(body, { title, footer, width }), { symbol: glyph.dot, box: true })
}
