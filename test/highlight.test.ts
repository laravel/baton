import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vite-plus/test'
import { canHighlight, highlight } from '../src/highlight.js'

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

  it('knows the languages a CLI prints, by highlight.js aliases too', () => {
    for (const language of [
      'php',
      'ts',
      'js',
      'json',
      'sh',
      'yml',
      'html',
      'toml',
      'sql',
      'diff',
    ]) {
      expect(canHighlight(language), language).toBe(true)
    }
  })

  // A code block titles anything it cannot highlight as output, which is what these are.
  it('leaves output, results and shell sessions alone', () => {
    for (const language of ['output', 'result', 'shell']) {
      expect(canHighlight(language), language).toBe(false)
    }
  })
})
