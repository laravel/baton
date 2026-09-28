import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vite-plus/test'
import lua from 'highlight.js/lib/languages/lua'
import php from 'highlight.js/lib/languages/php'
import { canHighlight, highlight, registerLanguage } from '../src/highlight.js'

registerLanguage('php', php)

// highlight.js answers in HTML; what comes back must be the code itself, escapes decoded.
describe('highlight', () => {
  it('gives back exactly the code it was handed, once the color is gone', () => {
    const code = [
      '$user = User::where(\'email\', "a&b@<x>.test")->first();',
      '/* spans',
      '   two lines */',
      'fn () => $x < 2 && $y > 1;',
      'echo <<<EOT',
      'heredoc & "quotes"',
      'EOT;',
    ].join('\n')

    expect(stripVTControlCharacters(highlight(code, 'php'))).toBe(code)
  })

  it('knows no language until one is registered', () => {
    expect(canHighlight('lua')).toBe(false)
  })

  it('highlights a language a CLI registers, by its aliases too', () => {
    registerLanguage('lua', lua)

    const code = 'local greeting = "hello" -- say it'

    expect(canHighlight('lua')).toBe(true)
    expect(canHighlight('pluto')).toBe(true)
    expect(highlight(code, 'lua')).not.toBe(code)
    expect(stripVTControlCharacters(highlight(code, 'lua'))).toBe(code)
  })
})
