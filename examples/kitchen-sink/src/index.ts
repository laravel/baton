import { BaseHelp, commandNotFound, Completions } from '@laravel/baton/oclif'
import Create from './commands/create.js'
import Delete from './commands/delete.js'
import Region from './commands/region.js'
import Regions from './commands/regions.js'

/**
 * The kitchen sink: every piece of Baton, as a small oclif CLI a real one would look like.
 *
 *   pnpm kitchen-sink create                       every prompt, the task and every block
 *   pnpm kitchen-sink create --name=taken --json   a rejection, as a headless run sees it
 *   pnpm kitchen-sink regions                      a paged table that opens `region`
 *   pnpm kitchen-sink delete demo                  a confirmation, then `--force` headlessly
 *
 * It imports Baton by name, as a real CLI does; Baton's `tsconfig.json` points those names at `src`,
 * so it runs with no build. The command ids here are what `package.json`'s `oclif.commands` names.
 */
export const COMMANDS = {
  completions: Completions,
  create: Create,
  delete: Delete,
  region: Region,
  regions: Regions,
}

/** A mistyped command, answered like every other error. `package.json`'s `oclif.hooks` names it. */
export const COMMAND_NOT_FOUND = commandNotFound

/** `package.json`'s `oclif.helpClass` names it. */
export const HELP = BaseHelp
