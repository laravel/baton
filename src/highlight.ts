import ansis from 'ansis'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import diff from 'highlight.js/lib/languages/diff'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import go from 'highlight.js/lib/languages/go'
import ini from 'highlight.js/lib/languages/ini'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import php from 'highlight.js/lib/languages/php'
import python from 'highlight.js/lib/languages/python'
import ruby from 'highlight.js/lib/languages/ruby'
import rust from 'highlight.js/lib/languages/rust'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'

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

// A fixed set rather than a registry a CLI adds to: the languages a CLI prints, and about 8ms to
// load. Every highlight.js language tags with the same `hljs-*` classes, so adding one here is
// the whole job: the palette and the tokenizer below do not change. highlight.js's own aliases
// come along (`js`, `ts`, `sh`, `yml`, `html`, `toml`).
//
// `shell` is left out on purpose. highlight.js means a session transcript by it, `$` prompts and
// all, which colors a script's output as if it were typed.
const LANGUAGES = {
  bash,
  css,
  diff,
  dockerfile,
  go,
  ini,
  javascript,
  json,
  php,
  python,
  ruby,
  rust,
  sql,
  typescript,
  xml,
  yaml,
}

for (const [name, language] of Object.entries(LANGUAGES)) {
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
