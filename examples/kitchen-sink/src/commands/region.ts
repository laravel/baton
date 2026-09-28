import { CliError } from '@laravel/nib/contract'
import { BaseCommand } from '@laravel/nib/oclif'
import { Args } from '@oclif/core'
import { REGIONS, wait } from '../data.js'

export default class Region extends BaseCommand {
  static override description = 'Show one pretend region'

  static override examples = [
    '<%= config.bin %> region region-07',
    '<%= config.bin %> region region-07 --json',
  ]

  static override args = { name: Args.string({ description: 'Region name', required: true }) }

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Region)
    const ui = await this.open('Region Details', flags)

    const region = await ui.spin(`Fetching \`${args.name}\`...`, async () => {
      await wait(300)

      return REGIONS.find((candidate) => candidate.name === args.name)
    })

    if (region === undefined) {
      throw new CliError(`No region named \`${args.name}\`.`, { code: 'not_found' })
    }

    this.emitJsonAndExit(region)

    ui.dataList([
      ['Name', region.name],
      ['Area', region.area],
      ['Latency', `${region.latency}ms`],
    ])
  }
}
