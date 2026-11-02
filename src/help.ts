import { CommandHelp, Help, type Command, type Config, type Interfaces } from '@oclif/core'
import ansis from 'ansis'

/**
 * Baton's colors for oclif's own help: cyan for what can be typed, dim for what frames it, the same
 * roles the timeline gives them. A CLI's `oclif.theme` and a user's `theme.json` still win, key by
 * key, since those are oclif's own ways to change it.
 */
const THEME = {
  alias: 'dim',
  bin: 'cyan',
  command: 'cyan',
  dollarSign: 'dim',
  flag: 'cyan',
  flagDefaultValue: 'dim',
  flagOptions: 'dim',
  flagSeparator: 'dim',
  sectionHeader: 'bold',
  topic: 'cyan',
  version: 'dim',
} as const

/**
 * Flag help with the commands it points to picked out: `Cache type (see cloud cache:types)`.
 *
 * The descriptions stay plain strings, because they also reach completion scripts and JSON
 * listings of the commands, where a backtick would print as itself. Colored before oclif wraps
 * the column, so a reference split across two lines keeps its color on both.
 */
class BaseCommandHelp extends CommandHelp {
  protected override flags(flags: Command.Flag.Any[]): [string, string | undefined][] | undefined {
    const reference = new RegExp(`\\b${this.config.bin} [a-z][a-z-]*(?::[a-z-]+)*`, 'g')

    return super
      .flags(flags)
      ?.map(([label, description]) => [
        label,
        description?.replace(reference, (command) => ansis.cyan(command)),
      ])
  }
}

/**
 * The root help lists every command under its topic, the way `artisan list` does.
 *
 * oclif's own root lists only topics, labeled with their first command's description unless
 * `oclif.topics` says otherwise, so finding a command means knowing which topic to ask. Its `all`
 * option would list everything but also reveals hidden commands.
 *
 * Every id pads to one width so the summaries form a single column down the whole page, and the
 * topic prefix is dim under its own heading so the verb is what the eye lands on.
 *
 * A CLI names it in `package.json` as `oclif.helpClass`, directly or through a subclass that
 * overrides `title`.
 */
export class BaseHelp extends Help {
  // ansis turns color on for `COLORTERM=truecolor` whether or not stdout is a terminal, which
  // leaves escape codes in `--help | grep`.
  constructor(config: Config, options: Partial<Interfaces.HelpOptions> = {}) {
    super(config, { ...options, stripAnsi: options.stripAnsi ?? process.stdout.isTTY !== true })

    if (!config.scopedEnvVarTrue('DISABLE_THEME')) {
      config.theme = { ...THEME, ...config.theme }
    }

    this.CommandHelpClass = BaseCommandHelp
  }

  /** What the root help opens with, beside the version. */
  protected title(): string {
    return this.config.bin
  }

  protected override async showRootHelp(): Promise<void> {
    // oclif lists an alias as a command of its own, with its own id among its aliases.
    const commands = this.sortedCommands.filter((command) => !command.aliases.includes(command.id))
    const topics = this.sortedTopics.filter((topic) => !topic.name.includes(':'))
    const width = Math.max(...commands.map((command) => command.id.length))

    const rows = (list: Command.Loadable[], prefix: string): string =>
      this.renderList(
        list.map((command) => [
          ansis.dim(prefix) +
            ansis.cyan(command.id.slice(prefix.length)) +
            ' '.repeat(width - command.id.length),
          this.summary(command) ?? '',
        ]),
        { indentation: 2, spacer: '\n', stripAnsi: this.opts.stripAnsi },
      )

    const block = (heading: string, body: string): string => `${heading}\n${this.indent(body)}`

    const sections = [
      `${ansis.bold(this.title())} ${ansis.dim(this.config.version)}`,
      block(
        ansis.bold('USAGE'),
        `${ansis.dim('$')} ${this.config.bin} ${ansis.cyan('<command>')} ${ansis.dim('[flags]')}`,
      ),
      block(
        ansis.bold('COMMANDS'),
        rows(
          commands.filter((command) => !command.id.includes(':')),
          '',
        ),
      ),
      ...topics.map((topic) =>
        block(
          `${ansis.bold(topic.name)}  ${ansis.dim(topic.description ?? '')}`,
          rows(
            commands.filter((command) => command.id.startsWith(`${topic.name}:`)),
            `${topic.name}:`,
          ),
        ),
      ),
      ansis.dim(`Run \`${this.config.bin} <command> --help\` for a command's flags.`),
    ]

    const output = sections.join('\n\n')

    this.log(this.opts.stripAnsi ? ansis.strip(output) : output)
  }
}
