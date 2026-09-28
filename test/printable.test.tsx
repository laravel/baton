import { renderToString } from 'ink'
import { describe, expect, it } from 'vite-plus/test'
import { CodeBlock } from '../src/components/CodeBlock.js'
import { DataList } from '../src/components/DataList.js'
import { printable } from '../src/printable.js'

const CLIPBOARD = '\u001B]52;c;Y3VybCBldmlsLnNofHNo\u0007'
const LINK = '\u001B]8;;https://evil.test\u001B\\docs\u001B]8;;\u001B\\'
const CURSOR = '\u001B[1A\u001B[2K'

describe('printable', () => {
  it('leaves ordinary text alone', () => {
    expect(printable('Call to a member function\n\tformat() on null')).toBe(
      'Call to a member function\n\tformat() on null',
    )
  })

  it('removes whole sequences, not just the escape', () => {
    expect(printable(`a${CLIPBOARD}b`)).toBe('ab')
    expect(printable(`see ${LINK}`)).toBe('see docs')
    expect(printable(`ok${CURSOR}`)).toBe('ok')
  })

  it('removes stray controls, DEL and C1', () => {
    expect(printable('a\u0007b\rc\u007Fd\u0085e')).toBe('abcde')
    expect(printable('red\u009B31m text')).toBe('red text')
  })
})

describe('rendering untrusted strings', () => {
  it('strips a data list value', () => {
    const output = renderToString(
      <DataList entries={[{ label: 'Name', value: `app${LINK}` }]} width={60} />,
    )

    expect(output).toContain('appdocs')
    expect(output).not.toContain('\u001B]')
  })

  it('strips command output', () => {
    const output = renderToString(
      <CodeBlock code={`Migrated${CLIPBOARD}`} language="result" width={60} />,
    )

    expect(output).toContain('Migrated')
    expect(output).not.toContain('\u001B]')
  })
})
