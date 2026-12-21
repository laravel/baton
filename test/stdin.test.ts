import { spawn } from 'node:child_process'
import { mkdtempSync, openSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

const STDIN = fileURLToPath(new URL('../src/stdin.ts', import.meta.url))

/** Prints what `readPipedInput` read, and when the process ended, measured from inside it. */
const SCRIPT = `
const started = Date.now()
process.on('exit', () => process.stderr.write(String(Date.now() - started)))
const { readPipedInput } = await import(${JSON.stringify(STDIN)})
process.stdout.write(JSON.stringify(await readPipedInput({ wait: process.env.WAIT === '1' })))
`

type Reading = { read: unknown; exitedAfter: number }

/** Runs the script with `feed` driving its stdin, which is a pipe unless a file is given. */
function reading(
  feed: (stdin: NodeJS.WritableStream) => void,
  options: { wait?: boolean; file?: string } = {},
): Promise<Reading> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', SCRIPT],
      {
        env: { ...process.env, WAIT: options.wait === true ? '1' : '0' },
        stdio: [options.file === undefined ? 'pipe' : openSync(options.file, 'r'), 'pipe', 'pipe'],
      },
    )
    let stdout = ''
    let stderr = ''

    child.stdout?.on('data', (chunk: Buffer) => (stdout += chunk.toString()))
    child.stderr?.on('data', (chunk: Buffer) => (stderr += chunk.toString()))
    child.on('error', reject)
    child.on('close', () => resolve({ read: JSON.parse(stdout), exitedAfter: Number(stderr) }))

    if (child.stdin !== null) {
      feed(child.stdin)
    }
  })
}

describe('reading piped input', () => {
  it('reads what a pipe writes straight away', async () => {
    const { read } = await reading((stdin) => stdin.end('hunter2\n'))

    expect(read).toBe('hunter2')
  })

  it('reads a file, however it got there', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'baton-stdin-')), 'token')

    writeFileSync(file, 'from-a-file\n')

    expect((await reading(() => {}, { file })).read).toBe('from-a-file')
  })

  it('reads a writer slower than a moment without being told to expect input', async () => {
    const { read } = await reading((stdin) => setTimeout(() => stdin.end('from-op'), 500))

    expect(read).toBe('from-op')
  })

  it('does not wait out the timeout for a pipe that closes empty', async () => {
    const { read, exitedAfter } = await reading((stdin) => stdin.end())

    expect(read).toBeNull()
    expect(exitedAfter).toBeLessThan(1000)
  })

  it('waits for a slow writer when told to expect input', async () => {
    const { read } = await reading((stdin) => setTimeout(() => stdin.end('slow'), 3000), {
      wait: true,
    })

    expect(read).toBe('slow')
  }, 10_000)

  // The timeout alone did not stop the hang: still reading, stdin kept the process alive until
  // the writer closed, which for an agent's harness may be never.
  it('lets the process exit when a pipe nobody writes to is given up on', async () => {
    let close = (): void => {}
    const run = reading((stdin) => {
      close = () => stdin.end()
    })
    const timer = setTimeout(() => close(), 6000)
    const { read, exitedAfter } = await run

    clearTimeout(timer)
    expect(read).toBeNull()
    expect(exitedAfter).toBeLessThan(4000)
  }, 10_000)

  it('reads an empty pipe as nothing', async () => {
    expect((await reading((stdin) => stdin.end(''))).read).toBeNull()
  })
})
