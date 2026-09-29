import { describe, expectTypeOf, it } from 'vite-plus/test'
import { createForm, type Form } from '../src/form.js'
import { headlessUi } from '../src/headless.js'

/**
 * What `field` infers, checked by the type checker rather than at run time: each case is a call
 * the compiler has to accept with the type asserted, so a regression fails `vp check`.
 */

declare const text: (options: { defaultValue: string }) => Promise<string>
declare const multi: (options: {
  defaultValues?: readonly string[] | undefined
}) => Promise<readonly string[]>
declare const number: (options: { defaultValue?: number | undefined }) => Promise<number | null>

/** The shape `this.parse` hands back: the command's flags, then the base flags. */
type Parsed = {
  name: string | undefined
  'root-directory': string | undefined
  features: string[] | undefined
  port: number | undefined
} & { json: boolean | undefined }

const form = (): Form<Parsed & { target: string | undefined }> =>
  createForm({
    flags: {} as Parsed,
    args: {} as { target: string | undefined },
    interactive: false,
    wantsJson: true,
    ui: headlessUi,
  })

describe('the type a field takes', () => {
  it('comes from its flag, even when the prompt is all there is', () => {
    const typed = () =>
      form().field('name', { prompt: (current) => text({ defaultValue: current ?? '' }) })

    expectTypeOf(typed).returns.resolves.toEqualTypeOf<string>()
  })

  it('comes from a flag named with dashes, keyed with underscores', () => {
    const typed = () =>
      form().field('root_directory', {
        prompt: (current) => text({ defaultValue: current ?? '' }),
      })

    expectTypeOf(typed).returns.resolves.toEqualTypeOf<string>()
  })

  it('comes from an argument', () => {
    const typed = () =>
      form().field('target', { prompt: (current) => text({ defaultValue: current ?? '' }) })

    expectTypeOf(typed).returns.resolves.toEqualTypeOf<string>()
  })

  // An empty array from the fallback would otherwise be taken for the field's type.
  it('stays the flag’s when the fallback is an empty list', () => {
    const typed = () =>
      form().field('features', {
        prompt: async (current) => [...(await multi({ defaultValues: current }))],
        fallback: () => [],
      })

    expectTypeOf(typed).returns.resolves.toEqualTypeOf<string[]>()
  })

  it('can still be named, for a prompt that answers with another type', () => {
    const typed = () =>
      form().field<number | null>('port', {
        prompt: (current) => number({ defaultValue: current ?? undefined }),
      })

    expectTypeOf(typed).returns.resolves.toEqualTypeOf<number | null>()
  })

  it('is named for a key with no input of its own', () => {
    const typed = () =>
      form().field<string>('database_name', {
        prompt: (current) => text({ defaultValue: current ?? '' }),
      })

    expectTypeOf(typed).returns.resolves.toEqualTypeOf<string>()
  })

  it('is inferred from the fallback when the form knows no types', () => {
    const untyped = createForm({
      flags: {} as Record<string, unknown>,
      interactive: false,
      wantsJson: true,
      ui: headlessUi,
    })
    const typed = () =>
      untyped.field('name', {
        prompt: (current) => text({ defaultValue: current ?? '' }),
        fallback: () => 'world',
      })

    expectTypeOf(typed).returns.resolves.toEqualTypeOf<string>()
  })
})
