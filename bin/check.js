#!/usr/bin/env node
/**
 * The two mistakes in a nib CLI that no test and no type error will catch.
 *
 * 1. The UI on the static path. Ink pulls in React, the reconciler and yoga's wasm: about 120ms,
 *    most of a JSON run's startup. A command reaches the UI through `this.open()`, which loads it
 *    only when a person is watching; one static `import { Box } from 'ink'` anywhere the entry
 *    reaches undoes that, and every agent and CI run quietly gets slower. This walks the build the
 *    CLI ships — its `oclif.commands.target` and every file that imports statically — whether
 *    `tsc` or a bundler made it. Dynamic imports are where the walk stops, which is their point.
 *
 * 2. Ink's own `Text`. nib's strips the control sequences a hostile string could use to rewrite
 *    the user's terminal or clipboard; Ink's prints them.
 *
 * Run it from the CLI's root, after a build: `nib-check`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

const FORBIDDEN = new Map([
  ['ink', 'the terminal renderer'],
  ['react', 'pulled in by Ink'],
  ['react/jsx-runtime', 'what compiled JSX imports'],
  ['react-reconciler', "Ink's reconciler"],
  ['yoga-layout', "Ink's layout engine (wasm)"],
  ['@laravel/nib', "nib's prompts and blocks, which load Ink"],
  ['@laravel/nib/components', "nib's view pieces, which load Ink"],
  ['@laravel/nib/testing', 'test helpers, which load Ink'],
])

const root = process.cwd()
const problems = []

/**
 * Static `import … from "x"`, bare `import "x"` and `export … from "x"`, at the top of a line. A
 * type-only import is erased by the build, so it is no import at all.
 */
const importsOf = (file) =>
  [
    ...readFileSync(file, 'utf8').matchAll(
      /^(?:import|export)\s+(?!type\s)(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/gm,
    ),
  ].map((match) => match[1])

/** The file a relative import names: as written in a build, or its TypeScript source in `src`. */
function resolve(from, specifier) {
  const path = join(dirname(from), specifier)

  return [path, path.replace(/\.js$/, '.ts'), path.replace(/\.js$/, '.tsx')].find((candidate) =>
    existsSync(candidate),
  )
}

function entry() {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const target = manifest.oclif?.commands?.target ?? manifest.oclif?.commands

  if (typeof target !== 'string') {
    problems.push('package.json has no `oclif.commands.target` to start from.')

    return null
  }

  const file = join(root, target)

  if (!existsSync(file)) {
    problems.push(`${target} is not there. Build first, then run this.`)

    return null
  }

  return file
}

function checkLazy(start) {
  const chains = new Map([[start, [start]]])
  const queue = [start]

  while (queue.length > 0) {
    const file = queue.shift()

    for (const specifier of importsOf(file)) {
      if (FORBIDDEN.has(specifier)) {
        const via = chains
          .get(file)
          .map((step) => relative(root, step))
          .join(' → ')

        problems.push(
          `${specifier} is imported statically — ${FORBIDDEN.get(specifier)}.\n    via ${via}\n    Reach it through \`this.open()\` or a dynamic \`await import(…)\`.`,
        )

        continue
      }

      if (!specifier.startsWith('.')) {
        continue
      }

      const next = resolve(file, specifier)

      if (next !== undefined && !chains.has(next)) {
        chains.set(next, [...chains.get(file), next])
        queue.push(next)
      }
    }
  }

  return chains.size
}

function sources(directory) {
  if (!existsSync(directory)) {
    return []
  }

  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name)

    if (statSync(path).isDirectory()) {
      return sources(path)
    }

    return /\.(ts|tsx|js|jsx|mts)$/.test(name) ? [path] : []
  })
}

function checkText() {
  // Across lines, for an import block that lists one name a line; `import type` is erased.
  const inkText = /^import\s+\{[^}]*\bText\b[^}]*\}\s*from\s*["']ink["']/gm

  for (const file of sources(join(root, 'src'))) {
    const text = readFileSync(file, 'utf8')

    for (const match of text.matchAll(inkText)) {
      const line = text.slice(0, match.index).split('\n').length

      problems.push(
        `${relative(root, file)}:${line} imports Ink's \`Text\`. Import it from \`@laravel/nib/components\`, which cleans what it prints.`,
      )
    }
  }
}

const start = entry()
const reached = start === null ? 0 : checkLazy(start)

checkText()

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(`✘ ${problem}\n`)
  }

  process.exit(1)
}

console.log(`✔ The UI stays off the static path across ${reached} files, and every Text is nib's.`)
