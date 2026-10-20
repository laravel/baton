import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vite-plus/test'
import { copyable } from '../src/views/code.js'

const render = (code: string, title?: string) =>
  copyable(code, title, 40).map((line) => stripVTControlCharacters(line))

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
