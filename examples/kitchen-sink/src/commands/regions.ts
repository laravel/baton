import { BaseCommand, listFlags } from '@laravel/nib/oclif'
import { fetchRegions, REGION_COLUMNS } from '../data.js'

export default class Regions extends BaseCommand {
  static override description = 'List the pretend regions, a page at a time'

  static override examples = [
    '<%= config.bin %> regions',
    '<%= config.bin %> regions --limit=25 --json',
  ]

  static override flags = { ...listFlags }

  async run(): Promise<void> {
    const { flags } = await this.parse(Regions)
    const ui = await this.open('Regions', flags)

    await this.browse(ui, fetchRegions, {
      label: 'Region',
      fetching: 'Fetching regions...',
      empty: 'No regions found.',
      id: (region) => region.name,
      columns: REGION_COLUMNS,
      opens: 'region',
      filtersByName: true,
    })
  }
}
