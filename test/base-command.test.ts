import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vite-plus/test'
import { BaseCommand } from '../src/base-command.js'
import { Config, Flags } from '@oclif/core'
import { CliError } from '../src/errors.js'
import { overrideInteractive } from '../src/interactivity.js'
import type { Ui } from '../src/headless.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

class Show extends BaseCommand {
  static override jsonModel = {
    mask: (value: { name: string; secret: string }, reveal: boolean) => ({
      ...value,
      secret: reveal ? value.secret : '*****',
    }),
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Show)

    this.open('Show', flags)

    this.respond({ name: 'baton', secret: 'hunter2' })
  }
}

class Connection extends BaseCommand {
  async run(): Promise<void> {
    const { flags } = await this.parse(Connection)

    this.open('Connection', flags)

    this.respond({ host: 'db.example.com', password: 'hunter2', replicas: [{ api_key: 'k-1' }] })
  }
}

class Watching extends BaseCommand {
  static override flags = { force: Flags.boolean({ char: 'f' }) }

  async run(): Promise<void> {
    const { flags } = await this.parse(Watching)

    this.open('Watching', flags)

    this.respond({ interactive: this.isInteractive })
  }
}

class Stream extends BaseCommand {
  async run(): Promise<void> {
    const { flags } = await this.parse(Stream)

    this.open('Stream', flags)

    this.emitJson({ status: 'building', secret: 'hunter2', at: 1 })
    this.emitJson({ status: 'live', secret: 'hunter2', at: 2 })
    this.emitJson('Watching stopped.')
  }
}

class Configure extends BaseCommand {
  static override flags = {
    port: Flags.integer(),
    region: Flags.custom<string>({
      parse: async (value) => {
        if (value !== 'us-east-2') {
          throw new Error(`No region named ${value}.`)
        }

        return value
      },
    })(),
    broken: Flags.boolean(),
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Configure)

    this.open('Configure', flags)

    if (flags.broken === true) {
      this.error('Something broke.')
    }

    this.respond(flags)
  }
}

class Fail extends BaseCommand {
  async run(): Promise<void> {
    const { flags } = await this.parse(Fail)

    this.open('Fail', flags)

    throw new CliError('No region named `nope`.', { code: 'not_allowed', exitCode: 4 })
  }
}

class Update extends BaseCommand {
  async run(): Promise<void> {}

  pick(ui: Ui, fields: { key: string }[]) {
    return this.fieldsToChange(ui, {}, fields, (field) => field.key)
  }
}

/** Runs a command headlessly, returning what it wrote and the code it ended with. */
async function run(
  command:
    | typeof Show
    | typeof Connection
    | typeof Watching
    | typeof Stream
    | typeof Configure
    | typeof Fail,
  argv: string[],
) {
  const out: string[] = []
  const err: string[] = []
  const stdout = process.stdout.write.bind(process.stdout)
  const stderr = process.stderr.write.bind(process.stderr)
  let exitCode: number | undefined

  process.stdout.write = ((chunk: string) => out.push(String(chunk)) > 0) as typeof stdout
  process.stderr.write = ((chunk: string) => err.push(String(chunk)) > 0) as typeof stderr

  try {
    await command.run(argv, ROOT)
  } catch (error) {
    exitCode = (error as { oclif?: { exit?: number } }).oclif?.exit
  } finally {
    process.stdout.write = stdout
    process.stderr.write = stderr
  }

  return { stdout: out.join(''), stderr: err.join(''), exitCode }
}

describe('a command on BaseCommand', () => {
  it('emits one masked, compact JSON line and exits 0', async () => {
    const result = await run(Show, ['--json'])

    expect(result.stdout).toBe('{"name":"baton","secret":"*****"}\n')
    expect(result.exitCode).toBe(0)
  })

  it('filters with --fields and reveals with --show-sensitive', async () => {
    const result = await run(Show, ['--json', '--fields=secret', '--show-sensitive'])

    expect(JSON.parse(result.stdout)).toEqual({ secret: 'hunter2' })
  })

  it('masks secret-looking keys when the command has no jsonModel', async () => {
    const masked = await run(Connection, ['--json'])
    const revealed = await run(Connection, ['--json', '--show-sensitive'])

    expect(JSON.parse(masked.stdout)).toEqual({
      host: 'db.example.com',
      password: '*****',
      replicas: [{ api_key: '*****' }],
    })
    expect(JSON.parse(revealed.stdout)).toMatchObject({ password: 'hunter2' })
  })

  // Raw argv cannot read a bundle; the parse can, and once there is one it decides.
  it('reads -n inside a bundle of short flags', async () => {
    overrideInteractive(true)

    try {
      const result = await run(Watching, ['-fn'])

      expect(JSON.parse(result.stdout)).toEqual({ interactive: false })
    } finally {
      overrideInteractive(undefined)
    }
  })

  it('answers in JSON, asking nothing, when <BIN>_CONTENT_TYPE is json', async () => {
    const config = await Config.load(ROOT)

    overrideInteractive(true)
    vi.stubEnv(config.scopedEnvVarKey('CONTENT_TYPE'), 'json')

    try {
      const result = await run(Watching, [])

      expect(JSON.parse(result.stdout)).toEqual({ interactive: false })
    } finally {
      vi.unstubAllEnvs()
      overrideInteractive(undefined)
    }
  })

  it('filters and masks every streamed line the way it does an answer', async () => {
    const result = await run(Stream, ['--json', '--fields=status,secret'])

    expect(
      result.stdout
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    ).toEqual([
      { status: 'building', secret: '*****' },
      { status: 'live', secret: '*****' },
      { message: 'Watching stopped.' },
    ])
  })

  it('reports a CliError on stderr, plain, with its code and its exit code', async () => {
    const result = await run(Fail, ['--json'])

    expect(result.stdout).toBe('')
    expect(JSON.parse(result.stderr)).toEqual({
      error: true,
      message: 'No region named nope.',
      code: 'not_allowed',
    })
    expect(result.exitCode).toBe(4)
  })

  it('reports a flag the parser refused as invalid usage', async () => {
    const result = await run(Show, ['--json', '--nope'])

    expect(JSON.parse(result.stderr)).toMatchObject({ error: true, code: 'invalid_usage' })
    expect(result.exitCode).toBe(2)
  })

  // Baton's own package.json sets no `oclif.exitCodes`, which is what these rely on not needing.
  describe('with no exitCodes configured', () => {
    it('reports a flag value its own parse refused as invalid usage', async () => {
      const typed = await run(Configure, ['--json', '--port=abc'])
      const custom = await run(Configure, ['--json', '--region=mars'])

      expect(JSON.parse(typed.stderr)).toMatchObject({ code: 'invalid_usage' })
      expect(typed.exitCode).toBe(2)
      expect(JSON.parse(custom.stderr)).toMatchObject({
        code: 'invalid_usage',
        message: expect.stringContaining('No region named mars.'),
      })
      expect(custom.exitCode).toBe(2)
    })

    it('reports this.error as a failure, not as usage', async () => {
      const result = await run(Configure, ['--json', '--broken'])

      expect(JSON.parse(result.stderr)).toMatchObject({
        code: 'command_failed',
        message: 'Something broke.',
      })
      expect(result.exitCode).toBe(1)
    })

    it('still runs a command whose flags parse', async () => {
      const result = await run(Configure, ['--json', '--port=8080', '--region=us-east-2'])

      expect(JSON.parse(result.stdout)).toMatchObject({ port: 8080, region: 'us-east-2' })
      expect(result.exitCode).toBe(0)
    })
  })

  // `multiselect` turns search on only from ten options, so asking costs a short list nothing.
  it('asks which fields to update with a searchable multiselect', async () => {
    const asked: unknown[] = []
    const ui = {
      multiselect: async (options: unknown) => {
        asked.push(options)

        return ['name']
      },
    } as unknown as Ui

    overrideInteractive(true)

    try {
      const command = new Update([], await Config.load(ROOT))
      const result = await command.pick(ui, [{ key: 'name' }, { key: 'branch' }])

      expect(result).toEqual({ fields: [{ key: 'name' }], fromFlags: false })
      expect(asked).toEqual([expect.objectContaining({ searchable: true })])
    } finally {
      overrideInteractive(undefined)
    }
  })
})
