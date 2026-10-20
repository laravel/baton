import { renderToString } from 'ink'
import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vite-plus/test'
import { Copyable } from '../src/components/Copyable.js'

const render = (code: string, title?: string) =>
  stripVTControlCharacters(
    renderToString(<Copyable code={code} title={title} width={40} />, { columns: 60 }),
  ).split('\n')

describe('copyable', () => {
  it('draws nothing beside the text', () => {
    const lines = render('cd app\nnpm install', 'Run this')

    expect(lines[0]).toMatch(/^• {2}Run this ─+$/)
    expect(lines.slice(1, -1)).toEqual(['   cd app', '   npm install'])
    expect(lines.at(-1)).toMatch(/^├─+$/)
  })

  // A wrapped line copies out as two.
  it('never wraps a line, however long', () => {
    const long = `echo ${'x'.repeat(100)}`

    expect(render(long)[1]).toBe(`   ${long}`)
  })
})
