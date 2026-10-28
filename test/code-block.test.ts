import { describe, expect, it } from 'vite-plus/test'
import { codeBlock } from '../src/views/code.js'

const titleOf = (language?: string) => codeBlock({ code: 'echo hi', width: 40, language })[0]

describe('code block', () => {
  it('holds output by default, or when told it is a result', () => {
    expect(titleOf()).toContain('Result')
    expect(titleOf('output')).toContain('Result')
    expect(titleOf('result')).toContain('Result')
  })

  // A language nobody registered is still code: the colors are all a missing registration costs.
  it('holds code for any other language, registered or not', () => {
    expect(titleOf('shell')).toContain('Code')
    expect(titleOf('cobol')).toContain('Code')
  })
})
