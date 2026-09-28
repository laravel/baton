import { Box } from 'ink'
import { Text } from './Text.js'
import { glyph } from '../glyphs.js'
import { Gutter } from './Gutter.js'

/**
 * Label/value pairs down the timeline.
 *
 * A value may be a string, a list of strings, or `[value, suffix]` pairs — the suffix renders dim
 * after the value, which is how ids trail their names.
 *
 * Wrapping is Ink's (`<Text wrap="wrap">`), which is right here and not in a note: a value is
 * often machine text — command output, a connection string, a stack trace — where the spacing is
 * part of what is being shown. `wrapProse` rejoins tokens with single spaces, so it would
 * silently reflow a migration listing into a paragraph. What this does need is a **width**: left
 * to the gutter's `flexGrow` the value runs to the terminal's last cell, and the line below then
 * carries the remainder indented back under the rail, reading as a new value.
 */

/** One item of a list value, with dim text after it when there is any: a name and its id. */
export type DetailItem = string | { value: string; suffix?: string | undefined }

export type DetailEntry = {
  label: string
  /** `null`, a blank string or an empty list is drawn as a dim dash. */
  value: string | null | readonly DetailItem[]
  /** Dim text after a single value, the way an id trails a name. */
  suffix?: string | undefined
}

const EM_DASH = '—'

/** Every value as a list of items, so one loop draws a single value and a list alike. */
function itemsOf({ value, suffix }: DetailEntry): { value: string; suffix?: string | undefined }[] {
  if (value === null || (typeof value === 'string' && value.trim() === '')) {
    return []
  }

  if (typeof value === 'string') {
    return [{ value, suffix }]
  }

  return value.map((item) => (typeof item === 'string' ? { value: item } : item))
}

function Value({ entry }: { entry: DetailEntry }) {
  const items = itemsOf(entry)

  // Dim, not green: green is the color of a value and this is the absence of one.
  if (items.length === 0) {
    return <Text dimColor>{EM_DASH}</Text>
  }

  return (
    <>
      {items.map((item, index) => (
        <Text key={`${index}-${item.value}`} color="green" wrap="wrap">
          {item.value}
          {item.suffix ? <Text dimColor> {item.suffix}</Text> : null}
        </Text>
      ))}
    </>
  )
}

export function DataList({ entries, width }: { entries: readonly DetailEntry[]; width: number }) {
  return (
    <Gutter symbol={glyph.dot}>
      <Box flexDirection="column" width={width}>
        {entries.map((entry, index) => (
          <Box
            key={entry.label}
            flexDirection="column"
            marginBottom={index === entries.length - 1 ? 0 : 1}
          >
            <Text dimColor>{entry.label}</Text>
            <Value entry={entry} />
          </Box>
        ))}
      </Box>
    </Gutter>
  )
}
