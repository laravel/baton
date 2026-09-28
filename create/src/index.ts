import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { CliError } from '@laravel/nib/contract'
import { heading, numbered } from '@laravel/nib/elements'
import type { Ui } from '@laravel/nib/headless'
import { BaseCommand } from '@laravel/nib/oclif'
import type { TaskLogger } from '@laravel/nib/utils'
import { Args, Flags } from '@oclif/core'
import { DEFAULT_NIB, files } from './templates.js'

type Created = {
  name: string
  directory: string
  files: string[]
  installed: boolean
  git: boolean
}

/** npm's rules for a package name, as far as a bin name has to follow them too. */
const NAME = /^[a-z0-9][a-z0-9-]*$/

export default class CreateNib extends BaseCommand {
  static override description = 'Create a CLI built on nib'

  static override examples = [
    '<%= config.bin %>',
    '<%= config.bin %> my-cli',
    '<%= config.bin %> my-cli --install --git --json',
    '<%= config.bin %> my-cli --link=../nib',
  ]

  static override args = {
    name: Args.string({ description: 'The CLI’s name, which is also its command' }),
  }

  static override flags = {
    directory: Flags.string({ description: 'Where to create it. Default: ./<name>' }),
    description: Flags.string({ description: 'One line on what it does' }),
    install: Flags.boolean({ description: 'Install dependencies', allowNo: true }),
    git: Flags.boolean({ description: 'Initialize a git repository', allowNo: true }),
    link: Flags.string({ description: 'Link a local nib checkout instead of installing one' }),
  }

  async run(): Promise<void> {
    const { args, flags } = await this.parse(CreateNib)
    const ui = await this.open('Create CLI', flags)
    const form = this.form(ui, { flags, args })

    const { name, directory, description } = await form.submit(async () => {
      const name = await form.field<string>('name', {
        prompt: (current) =>
          ui.text({
            label: 'Name',
            placeholder: 'my-cli',
            defaultValue: current ?? '',
            hint: 'Also the command people type.',
            required: true,
            validate: (value) =>
              NAME.test(value) ? undefined : 'Use lowercase letters, numbers and dashes.',
          }),
      })

      if (!NAME.test(name)) {
        throw new CliError(`\`${name}\` can't be a command name.`, {
          rejected: true,
          fields: { name: ['Use lowercase letters, numbers and dashes.'] },
        })
      }

      const directory = await form.field<string>('directory', {
        prompt: (current) =>
          ui.text({ label: 'Directory', defaultValue: current ?? `./${name}`, required: true }),
        fallback: () => `./${name}`,
      })

      if (!isEmpty(resolve(directory))) {
        throw new CliError(`\`${directory}\` already has files in it.`, {
          rejected: true,
          fields: { directory: ['Choose an empty or new directory.'] },
        })
      }

      const description = await form.field<string>('description', {
        prompt: (current) =>
          ui.text({
            label: 'Description',
            defaultValue: current ?? 'A CLI built on nib',
            required: true,
          }),
        fallback: () => 'A CLI built on nib',
      })

      return { name, directory, description }
    })

    const linked = flags.link !== undefined
    const nib = flags.link === undefined ? DEFAULT_NIB : `link:${linkFrom(directory, flags.link)}`
    const install = await this.decide(ui, flags.install, 'Install dependencies?')
    const git = await this.decide(ui, flags.git, 'Initialize a git repository?')
    const root = resolve(directory)
    const pm = packageManager(linked)
    const written = files({ name, description, nib, pnpm: pm === 'pnpm' })

    await ui.task({ label: `Creating \`${name}\`` }, async (log) => {
      for (const [path, contents] of Object.entries(written)) {
        const file = join(root, path)

        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, contents)
        log.line(`created ${path}`)
      }

      chmodSync(join(root, 'bin/run.js'), 0o755)
      chmodSync(join(root, 'bin/dev.ts'), 0o755)
    })

    if (install) {
      await ui.task({ label: 'Installing dependencies', limit: 6 }, (log) =>
        run(pm, ['install'], root, log),
      )
    }

    if (git) {
      await ui.spin('Initializing git...', () => run('git', ['init', '--quiet'], root))
    }

    this.emitJsonAndExit({
      name,
      directory: root,
      files: Object.keys(written),
      installed: install,
      git,
    } satisfies Created)

    this.nextSteps(ui, { name, directory, install, pm })

    ui.success(`CLI \`${name}\` created.`)
  }

  /** A flag answers it; otherwise someone is asked, and nobody there means no. */
  private async decide(ui: Ui, flag: boolean | undefined, label: string): Promise<boolean> {
    if (flag !== undefined) {
      return flag
    }

    return this.isInteractive && (await ui.confirm({ label }))
  }

  private nextSteps(
    ui: Ui,
    {
      name,
      directory,
      install,
      pm,
    }: { name: string; directory: string; install: boolean; pm: string },
  ): void {
    ui.callout(
      'Your CLI is ready',
      [
        `It's in \`${directory}\`, with one command, \`hello\`.`,
        heading('Try it'),
        numbered([
          `Run \`cd ${directory}\`.`,
          ...(install ? [] : [`Run \`${pm} install\`.`]),
          `Run \`${pm} run dev hello\`, then \`${pm} run dev hello --json\`.`,
        ]),
        heading('Add a command'),
        `Write it in \`src/commands/\`, extending \`BaseCommand\`, and add it to \`COMMANDS\` in \`src/index.ts\`.`,
      ],
      { info: name },
    )
  }
}

const isEmpty = (path: string): boolean => !existsSync(path) || readdirSync(path).length === 0

/**
 * The path from the new CLI to nib, since `link:` resolves from the CLI's own directory. Relative
 * when they sit near each other, as sibling checkouts do; absolute when the climb would read as
 * noise.
 */
function linkFrom(directory: string, nib: string): string {
  const path = relative(resolve(directory), resolve(nib)) || '.'

  return path.split('/').filter((segment) => segment === '..').length > 2 ? resolve(nib) : path
}

/**
 * Whichever one ran this, so the new CLI installs the way its author already does — except that
 * a linked nib is a `link:` dependency, which only pnpm understands.
 */
function packageManager(linked: boolean): string {
  if (linked) {
    return 'pnpm'
  }

  const agent = process.env.npm_config_user_agent ?? ''

  return ['pnpm', 'yarn', 'bun'].find((name) => agent.startsWith(name)) ?? 'npm'
}

/** Runs to the end, streaming what it prints into `log` when there is one. */
function run(command: string, args: string[], cwd: string, log?: TaskLogger): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    const output: string[] = []

    const collect = (chunk: Buffer): void => {
      output.push(chunk.toString())
      log?.write(chunk.toString())
    }

    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    child.on('error', (error) => reject(new CliError(`Could not run ${command}: ${error.message}`)))
    child.on('close', (code) => {
      if (code === 0) {
        resolve()

        return
      }

      const tail = output.join('').trim().split('\n').slice(-5).join('\n')

      reject(new CliError(`Could not run \`${command} ${args.join(' ')}\`:\n${tail}`))
    })
  })
}
