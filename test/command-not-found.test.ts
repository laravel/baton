import { afterEach, describe, expect, it } from 'vite-plus/test'
import { closest, commandNotFound } from '../src/command-not-found.js'

const IDS = ['create', 'delete', 'region', 'regions']

describe('closest', () => {
  it('offers the nearest command', () => {
    expect(closest('crate', IDS)).toBe('create')
    expect(closest('regons', IDS)).toBe('regions')
  })

  // Least unlike is not the same as close: suggesting it would read as a guess.
  it('offers nothing when nothing is near', () => {
    expect(closest('xyzzy', IDS)).toBeNull()
  })
})

describe('the hook, headless', () => {
  const argv = process.argv
  const exit = process.exit.bind(process)
  const write = process.stderr.write.bind(process.stderr)

  afterEach(() => {
    process.argv = argv
    process.exit = exit
    process.stderr.write = write
  })

  async function run(id: string): Promise<{ stderr: string; code: number | undefined }> {
    const written: string[] = []
    let code: number | undefined

    process.argv = [...argv, '--json']
    process.stderr.write = ((chunk: string) => written.push(String(chunk)) > 0) as typeof write
    process.exit = ((value?: number) => {
      code = value

      throw new Error('exited')
    }) as typeof process.exit

    const config = {
      bin: 'kitchen-sink',
      commandIDs: IDS,
      commands: IDS.map((name) => ({ id: name, hidden: false, aliases: [] })),
    }

    await Reflect.apply(commandNotFound, { config }, [{ id, argv: [], config }]).catch(
      () => undefined,
    )

    return { stderr: written.join(''), code }
  }

  it('answers in JSON with the suggestion, and exits 127', async () => {
    const { stderr, code } = await run('crate')

    expect(JSON.parse(stderr)).toEqual({
      error: true,
      message: 'crate is not a kitchen-sink command. Did you mean create?',
      code: 'command_not_found',
    })
    expect(code).toBe(127)
  })

  it('leaves the suggestion out when there is none', async () => {
    const { stderr } = await run('xyzzy')

    expect(JSON.parse(stderr)).toMatchObject({ message: 'xyzzy is not a kitchen-sink command.' })
  })
})
