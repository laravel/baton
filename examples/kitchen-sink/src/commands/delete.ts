import { BaseCommand } from '@laravel/nib/oclif'
import { Args, Flags } from '@oclif/core'
import { wait } from '../data.js'

export default class Delete extends BaseCommand {
  static override description = 'Delete a pretend project'

  static override examples = [
    '<%= config.bin %> delete demo',
    '<%= config.bin %> delete demo --force --json',
  ]

  static override args = { name: Args.string({ description: 'Project name', required: true }) }

  static override flags = {
    force: Flags.boolean({ description: 'Skip the confirmation' }),
  }

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Delete)
    const ui = await this.open('Delete Project', flags)

    await this.destroy(
      ui,
      {
        confirm: `Delete project \`${args.name}\`?`,
        spinner: 'Deleting project...',
        json: `Project ${args.name} deleted.`,
        done: `Project \`${args.name}\` deleted.`,
      },
      () => wait(600),
    )
  }
}
