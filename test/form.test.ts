import { describe, expect, it } from 'vite-plus/test'
import { CliError } from '../src/errors.js'
import { createForm } from '../src/form.js'
import { headlessUi } from '../src/headless.js'
import { MASK } from '../src/sensitive.js'

/** What a headless run writes to stderr when `work` ends in `failure`. */
async function stderrOf(
  flags: Record<string, unknown>,
  work: (form: ReturnType<typeof createForm>) => Promise<unknown>,
): Promise<{ written: string; thrown: unknown }> {
  const written: string[] = []
  const original = process.stderr.write.bind(process.stderr)
  let thrown: unknown

  process.stderr.write = ((chunk: string) => {
    written.push(String(chunk))

    return true
  }) as typeof process.stderr.write

  try {
    const form = createForm({ flags, interactive: false, wantsJson: true, ui: headlessUi })

    await form
      .submit(() => work(form))
      .catch((error: unknown) => {
        thrown = error
      })
  } finally {
    process.stderr.write = original
  }

  return { written: written.join(''), thrown }
}

const refuse = (fields: Record<string, string[]>) =>
  new CliError('Rejected.', { rejected: true, fields })

describe('a headless form', () => {
  it('reports a rejection as one JSON error and exits with the validation code', async () => {
    const { written, thrown } = await stderrOf({ name: 'x' }, async (form) => {
      await form.field<string>('name', { prompt: () => Promise.resolve('') })

      throw refuse({ name: ['Too short.'] })
    })

    expect(JSON.parse(written)).toEqual({
      error: true,
      message: 'Name: Too short.',
      code: 'validation_failed',
      errors: { name: ['Too short.'] },
      values: { name: 'x' },
    })
    expect(thrown).toMatchObject({ exitCode: 5 })
  })

  it('does not quote a value marked sensitive', async () => {
    const { written } = await stderrOf({ token: 'hunter2' }, async (form) => {
      await form.field<string>('token', { sensitive: true, prompt: () => Promise.resolve('') })

      throw refuse({ token: ['Invalid.'] })
    })

    expect(written).not.toContain('hunter2')
    expect(written).toContain(MASK)
  })

  it('does not quote a field whose key names a secret, unmarked', async () => {
    const { written } = await stderrOf({ 'api-token': 'hunter2' }, async (form) => {
      await form.field<string>('api_token', { prompt: () => Promise.resolve('') })

      throw refuse({ api_token: ['Invalid.'] })
    })

    expect(written).not.toContain('hunter2')
    expect(written).toContain(MASK)
  })

  it('quotes a secret-looking key marked not sensitive', async () => {
    const { written } = await stderrOf({ 'token-name': 'ci' }, async (form) => {
      await form.field<string>('token_name', {
        sensitive: false,
        prompt: () => Promise.resolve(''),
      })

      throw refuse({ token_name: ['Taken.'] })
    })

    expect(JSON.parse(written)).toMatchObject({ values: { token_name: 'ci' } })
  })

  it('does not quote a declared value that is sensitive', async () => {
    const { written } = await stderrOf({ token: 'hunter2', key: 'k-1' }, async (form) => {
      form.declare('token')
      form.declare('key', { sensitive: true })

      throw refuse({ token: ['Invalid.'], key: ['Invalid.'] })
    })

    expect(written).not.toContain('hunter2')
    expect(written).not.toContain('k-1')
    expect(JSON.parse(written)).toMatchObject({ values: { token: MASK, key: MASK } })
  })

  // Only a rejection is worth asking again for; anything else is the command's to raise.
  it('throws any other error straight through', async () => {
    const failure = new CliError('Server down.')
    const { written, thrown } = await stderrOf({}, () => Promise.reject(failure))

    expect(thrown).toBe(failure)
    expect(written).toBe('')
  })

  it('says which flag is missing when nothing can stand in for it', async () => {
    const { thrown } = await stderrOf({}, (form) =>
      form.field<string>('root_directory', { prompt: () => Promise.resolve('') }),
    )

    expect(thrown).toMatchObject({
      message: 'root-directory is required. Provide --root-directory.',
      code: 'validation_failed',
      exitCode: 5,
    })
  })

  it('takes a repeatable flag as the array it is', async () => {
    let features: string[] | undefined

    await stderrOf({ features: ['tests', 'ci'] }, async (form) => {
      features = await form.field<string[]>('features', { prompt: () => Promise.resolve([]) })
    })

    expect(features).toEqual(['tests', 'ci'])
  })

  // Quietly reading an array as nothing given is the bug this replaced.
  it('refuses to declare a repeatable flag', async () => {
    const { thrown } = await stderrOf({ tags: ['a', 'b'] }, (form) =>
      Promise.resolve(form.declare('tags')),
    )

    expect(thrown).toMatchObject({ message: expect.stringContaining('--tags repeats') })
  })

  it('writes its error without the backticks a person would see', async () => {
    const { written } = await stderrOf({ name: 'x' }, async (form) => {
      await form.field<string>('name', { prompt: () => Promise.resolve('') })

      throw refuse({ name: ['Try `my-app` instead.'] })
    })

    expect(JSON.parse(written)).toMatchObject({ message: 'Name: Try my-app instead.' })
  })
})
