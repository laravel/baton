import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'
import CreateBaton from '../create/src/index.js'
import { files } from '../create/src/templates.js'

const ROOT = fileURLToPath(new URL('../create', import.meta.url))

const scratch = (): string => mkdtempSync(join(tmpdir(), 'create-baton-'))

/** Runs the scaffolder headlessly, returning what it wrote and the code it ended with. */
async function create(argv: string[]) {
  const out: string[] = []
  const err: string[] = []
  const stdout = process.stdout.write.bind(process.stdout)
  const stderr = process.stderr.write.bind(process.stderr)
  let exitCode: number | undefined

  process.stdout.write = ((chunk: string) => out.push(String(chunk)) > 0) as typeof stdout
  process.stderr.write = ((chunk: string) => err.push(String(chunk)) > 0) as typeof stderr

  try {
    await CreateBaton.run(['--json', '--no-install', '--no-git', ...argv], ROOT)
  } catch (error) {
    exitCode = (error as { oclif?: { exit?: number } }).oclif?.exit
  } finally {
    process.stdout.write = stdout
    process.stderr.write = stderr
  }

  return { stdout: out.join(''), stderr: err.join(''), exitCode }
}

describe('the templates', () => {
  const pkg = (baton = '^0.0.0', pnpm = true) =>
    JSON.parse(files({ name: 'demo', description: 'A demo', baton, pnpm })['package.json'] ?? '')

  it('declare everything Baton needs from a CLI', () => {
    const { oclif, bin } = pkg()

    expect(bin).toEqual({ demo: './bin/run.js' })
    expect(oclif.commands).toEqual({
      strategy: 'explicit',
      target: './dist/index.js',
      identifier: 'COMMANDS',
    })
    expect(oclif.helpClass.identifier).toBe('HELP')
    expect(oclif.hooks.command_not_found.identifier).toBe('COMMAND_NOT_FOUND')
    expect(oclif.exitCodes).toBeUndefined()
  })

  // A range let 4.23.15 in, and oclif's dev mode cannot register it.
  it('pin tsx exactly', () => {
    expect(pkg().devDependencies.tsx).toMatch(/^\d/)
  })

  it('give pnpm its settings, and a linked Baton its shared peer', () => {
    const published = files({ name: 'demo', description: '', baton: '^0.0.0', pnpm: true })
    const linked = files({ name: 'demo', description: '', baton: 'link:../baton', pnpm: true })
    const npm = files({ name: 'demo', description: '', baton: '^0.0.0', pnpm: false })

    expect(published['pnpm-workspace.yaml']).toBe('allowBuilds:\n  esbuild: true\n')
    expect(linked['pnpm-workspace.yaml']).toContain(
      "'@oclif/core': link:../baton/node_modules/@oclif/core",
    )
    expect(linked['pnpm-workspace.yaml']).not.toContain('react')
    expect(npm['pnpm-workspace.yaml']).toBeUndefined()
  })
})

describe('create-baton, headless', () => {
  it('writes a CLI and says what it wrote', async () => {
    const directory = join(scratch(), 'demo')
    const result = await create(['demo', `--directory=${directory}`])

    expect(JSON.parse(result.stdout)).toMatchObject({
      name: 'demo',
      directory,
      installed: false,
      git: false,
    })
    expect(existsSync(join(directory, 'src/commands/hello.ts'))).toBe(true)
    expect(existsSync(join(directory, 'test/hello.test.ts'))).toBe(true)
    // The rules an agent working on it needs, where Claude Code and the rest look for them.
    expect(readFileSync(join(directory, 'AGENTS.md'), 'utf8')).toContain(
      '# Building a CLI with Baton',
    )
    expect(readFileSync(join(directory, 'CLAUDE.md'), 'utf8')).toBe('@AGENTS.md\n')
    expect(statSync(join(directory, 'bin/run.js')).mode & 0o111).not.toBe(0)
    expect(readFileSync(join(directory, 'package.json'), 'utf8')).toContain(
      '"demo": "./bin/run.js"',
    )
  })

  it('refuses a name that cannot be a command', async () => {
    const result = await create(['Demo CLI', `--directory=${join(scratch(), 'x')}`])

    expect(JSON.parse(result.stderr)).toMatchObject({
      code: 'validation_failed',
      errors: { name: ['Use lowercase letters, numbers and dashes.'] },
    })
    expect(result.exitCode).toBe(5)
  })

  it('refuses a directory that already has files in it', async () => {
    const directory = scratch()

    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, 'keep.txt'), 'mine')

    const result = await create(['demo', `--directory=${directory}`])

    expect(JSON.parse(result.stderr)).toMatchObject({
      code: 'validation_failed',
      errors: { directory: ['Choose an empty or new directory.'] },
    })
    expect(readFileSync(join(directory, 'keep.txt'), 'utf8')).toBe('mine')
  })
})
