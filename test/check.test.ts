import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

const CHECK = fileURLToPath(new URL('../bin/check.js', import.meta.url))

/** A CLI on disk: its files by path, with a `package.json` pointing oclif at `target`. */
function cli(files: Record<string, string>, target = './dist/index.js') {
  const root = mkdtempSync(join(tmpdir(), 'nib-check-'))
  const all = {
    'package.json': JSON.stringify({ oclif: { commands: { strategy: 'explicit', target } } }),
    ...files,
  }

  for (const [path, contents] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), contents)
  }

  const run = spawnSync(process.execPath, [CHECK], { cwd: root, encoding: 'utf8' })

  return { status: run.status, out: run.stdout + run.stderr }
}

describe('nib-check', () => {
  it('passes a build that reaches the UI only dynamically', () => {
    const run = cli({
      'dist/index.js': "import './commands.js'\n",
      'dist/commands.js':
        "import { BaseCommand } from '@laravel/nib/oclif'\nconst ui = await import('@laravel/nib')\n",
    })

    expect(run.status).toBe(0)
    expect(run.out).toContain('across 2 files')
  })

  // The entry can be clean and a file it imports not: that is the case a top-level look misses.
  it('finds Ink anywhere the entry reaches, and says how it got there', () => {
    const run = cli({
      'dist/index.js': "export { default } from './commands/deploy.js'\n",
      'dist/commands/deploy.js': "import { Box } from 'ink'\n",
    })

    expect(run.status).toBe(1)
    expect(run.out).toContain('ink is imported statically')
    expect(run.out).toContain('via dist/index.js → dist/commands/deploy.js')
  })

  it('finds nib’s own UI entries too', () => {
    const run = cli({ 'dist/index.js': "import { select } from '@laravel/nib'\n" })

    expect(run.status).toBe(1)
    expect(run.out).toContain('@laravel/nib is imported statically')
  })

  it('follows TypeScript source, and lets a type-only import be', () => {
    const run = cli(
      {
        'src/index.ts': "import Hello from './commands/hello.js'\n",
        'src/commands/hello.ts': "import type { Ui } from '@laravel/nib'\n",
      },
      './src/index.ts',
    )

    expect(run.status).toBe(0)
  })

  it('names the file and line that imports Ink’s Text, across a multi-line import', () => {
    const run = cli({
      'dist/index.js': '',
      'src/views/Monitor.tsx': "// a view\nimport {\n  Box,\n  Text,\n} from 'ink'\n",
    })

    expect(run.status).toBe(1)
    expect(run.out).toContain("src/views/Monitor.tsx:2 imports Ink's `Text`")
  })

  it('says to build first when there is nothing to walk', () => {
    const run = cli({})

    expect(run.status).toBe(1)
    expect(run.out).toContain('./dist/index.js is not there. Build first')
  })
})
