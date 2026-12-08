import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const BASE = fileURLToPath(new URL('../src/base-command.ts', import.meta.url))

/** A command whose answer is far bigger than a pipe holds, run and ended the way oclif's `execute` does. */
const SCRIPT = `
const { Config } = await import('@oclif/core')
const { handle } = await import('@oclif/core/errors')
const { BaseCommand } = await import(${JSON.stringify(BASE)})

class Deployments extends BaseCommand {
  async run() {
    const { flags } = await this.parse(Deployments)

    this.open('Deployments', flags)
    this.respond(Array.from({ length: 5000 }, (_, id) => ({ id, commit: 'a'.repeat(120) })))
  }
}

await Deployments.run(['--json'], await Config.load(${JSON.stringify(ROOT)})).catch(handle)
`

/** Runs the script with a reader that starts late, so the pipe is full when the command ends. */
function piped(): Promise<{ stdout: string; code: number | null }> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', SCRIPT],
      {
        cwd: ROOT,
        stdio: ['ignore', 'pipe', 'inherit'],
      },
    )
    let stdout = ''

    child.on('error', reject)
    child.on('close', (code) => resolve({ stdout, code }))
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()))
    child.stdout.pause()
    setTimeout(() => child.stdout.resume(), 1500)
  })
}

describe('ending a JSON run', () => {
  it('writes the whole payload to a slow pipe before exiting', async () => {
    const { stdout, code } = await piped()

    expect(JSON.parse(stdout)).toHaveLength(5000)
    expect(code).toBe(0)
  }, 20_000)
})
