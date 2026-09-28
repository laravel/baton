/**
 * Fails if an entry that promises not to load Ink reaches it, through any chunk.
 *
 * A CLI imports `contract`, `headless`, `elements`, `highlight`, `oclif` and `utils` statically on
 * its JSON paths. Ink pulls in React, the reconciler and yoga's wasm, which is most of a CLI's startup
 * cost, and a shared chunk that gains one Ink import would bring all of it along with no test
 * noticing.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const INK_FREE = [
  'dist/contract.js',
  'dist/headless.js',
  'dist/elements.js',
  'dist/highlighting.js',
  'dist/oclif.js',
  'dist/utils.js',
]
const FORBIDDEN = new Set(['ink', 'react', 'react/jsx-runtime', 'react-reconciler', 'yoga-layout'])

const importsOf = (file) =>
  [
    ...readFileSync(file, 'utf8').matchAll(
      /^(?:import|export)\s+(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/gm,
    ),
  ].map((match) => match[1])

function reached(entry) {
  const seen = new Set()
  const bare = new Set()
  const queue = [entry]

  while (queue.length > 0) {
    const file = queue.pop()

    if (seen.has(file)) {
      continue
    }

    seen.add(file)

    for (const specifier of importsOf(file)) {
      if (specifier.startsWith('.')) {
        queue.push(join(dirname(file), specifier))
      } else {
        bare.add(specifier)
      }
    }
  }

  return bare
}

let failed = false

for (const entry of INK_FREE) {
  const violations = [...reached(entry)].filter((specifier) => FORBIDDEN.has(specifier))

  if (violations.length > 0) {
    failed = true
    console.error(`${entry} reaches the terminal UI stack: ${violations.join(', ')}`)
  }
}

if (failed) {
  process.exit(1)
}

console.log(`${INK_FREE.join(', ')} stay free of Ink.`)
