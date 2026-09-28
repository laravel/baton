import ansis from 'ansis'
import type { LanguageFn } from 'highlight.js'
import hljs from 'highlight.js/lib/core'

/**
 * Code, colored for a terminal.
 *
 * highlight.js directly, with no wrapper between it and us. `cli-highlight` was unmaintained and
 * pinned highlight.js 10; lowlight, the obvious replacement, has not been published since 2024
 * and pins `~11.11`. shiki is maintained but installs every grammar it has — 24 MB beside 9 — and
 * its PHP grammar opens in HTML mode, so a snippet without `<?php` comes back uncolored.
 *
 * highlight.js answers in HTML, but only ever nested `<span class="hljs-…">` and five escapes, so
 * turning that into escape codes is a small tokenizer rather than an HTML parser. The palette is
 * `cli-highlight`'s default, keyed on the first class name of each span.
 */
const STYLES: Record<string, (text: string) => string> = {
  keyword: ansis.blue,
  built_in: ansis.cyan,
  type: ansis.cyan.dim,
  literal: ansis.blue,
  number: ansis.green,
  regexp: ansis.red,
  string: ansis.red,
  class: ansis.blue,
  function: ansis.yellow,
  comment: ansis.green,
  doctag: ansis.green,
  meta: ansis.gray,
  tag: ansis.gray,
  name: ansis.blue,
  attr: ansis.cyan,
  emphasis: ansis.italic,
  strong: ansis.bold,
  link: ansis.underline,
  addition: ansis.green,
  deletion: ansis.red,
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
}

const TOKEN = /<span class="([^"]*)">|<\/span>|&(?:amp|lt|gt|quot|#x27);|[^<&]+/g

/**
 * Makes a language highlightable. nib registers none of its own: a CLI names the languages it
 * prints, so it pays only for those and a bundler can drop the rest. `language` is a highlight.js
 * module (`highlight.js/lib/languages/php`), whose aliases come with it. Call it before the first
 * code block that needs it.
 */
export function registerLanguage(name: string, language: LanguageFn): void {
  hljs.registerLanguage(name, language)
}

export const canHighlight = (language: string): boolean => hljs.getLanguage(language) !== undefined

export function highlight(code: string, language: string): string {
  const html = hljs.highlight(code, { language, ignoreIllegals: true }).value
  // One frame per open span: the style it applies, and the text gathered inside it so far.
  const stack: { style: ((text: string) => string) | undefined; text: string }[] = [
    { style: undefined, text: '' },
  ]

  for (const [token, classes] of html.matchAll(TOKEN)) {
    const top = stack.at(-1)

    if (top === undefined) {
      break
    }

    if (classes !== undefined) {
      const first = classes.split(' ')[0]?.replace(/^hljs-/, '') ?? ''

      stack.push({ style: STYLES[first], text: '' })

      continue
    }

    if (token === '</span>') {
      const closed = stack.pop()
      const parent = stack.at(-1)

      if (closed !== undefined && parent !== undefined) {
        parent.text += closed.style === undefined ? closed.text : closed.style(closed.text)
      }

      continue
    }

    top.text += ENTITIES[token] ?? token
  }

  return stack[0]?.text ?? ''
}
