import { Box } from 'ink'
import stringWidth from 'string-width'
import { Text } from './Text.js'
import { CodeSpans } from './Code.js'
import { glyph, RAIL_COLOR } from '../glyphs.js'
import { printable } from '../printable.js'
import { Rule } from './TitledBox.js'

/**
 * Something to copy out of the terminal and paste somewhere else: a command, a line for a dotfile.
 *
 * No rail and no side borders beside the text, since a selection across lines picks up whatever
 * sits left of them — a `│` pasted into a shell is a pipe. The rules above and below keep it
 * reading as one of the timeline's boxes, and the bottom one rejoins the rail.
 *
 * Never wrapped either: a wrapped line copies out as two. Each line gets a box as wide as itself,
 * so Yoga leaves it whole and the terminal soft-wraps it, which copies back as one.
 */

const INDENT = '   '

export function Copyable({
  code,
  title,
  width,
}: {
  code: string
  title?: string | undefined
  width: number
}) {
  const lines = printable(code).trim().split('\n')
  const hasTitle = title !== undefined && title !== ''

  return (
    <Box flexDirection="column">
      <Box width={INDENT.length + width}>
        <Box flexShrink={0}>
          {glyph.dot}
          <Text>{INDENT.slice(1)}</Text>
          {hasTitle ? (
            <Text>
              <CodeSpans text={title} dim={true} />
            </Text>
          ) : null}
        </Box>
        {hasTitle ? (
          <Box flexShrink={0}>
            <Text> </Text>
          </Box>
        ) : null}
        <Rule color={RAIL_COLOR} />
      </Box>

      {lines.map((line, index) => (
        // oxlint-disable-next-line no-array-index-key
        <Box
          key={`line-${index}`}
          flexShrink={0}
          width={INDENT.length + Math.max(1, stringWidth(line))}
        >
          <Text color="cyan">{`${INDENT}${line}`}</Text>
        </Box>
      ))}

      <Box width={INDENT.length + width}>
        <Text color={RAIL_COLOR}>├</Text>
        <Rule color={RAIL_COLOR} />
      </Box>
    </Box>
  )
}
