import type { Config } from '@oclif/core'
import { describe, expect, it } from 'vite-plus/test'
import { BaseHelp } from '../src/help.js'

/** Only what the constructor reads; a whole oclif config is not needed to test the theme. */
const configWith = (theme: Config['theme'], disabled = false) =>
  ({ theme, scopedEnvVarTrue: () => disabled }) as unknown as Config

describe('BaseHelp', () => {
  it('colors oclif help without the CLI saying how', () => {
    const config = configWith(undefined)

    new BaseHelp(config)

    expect(config.theme).toMatchObject({ bin: 'cyan', flag: 'cyan', dollarSign: 'dim' })
  })

  // `oclif.theme` and a user's `theme.json` arrive already merged in `config.theme`.
  it('lets the CLI or the user change any color', () => {
    const config = configWith({ bin: 'red' })

    new BaseHelp(config)

    expect(config.theme).toMatchObject({ bin: 'red', flag: 'cyan' })
  })

  it('leaves help uncolored when the theme is turned off', () => {
    const config = configWith(undefined, true)

    new BaseHelp(config)

    expect(config.theme).toBeUndefined()
  })
})
