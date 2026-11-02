import { detectAgent } from './agent-detector.js'

const CI_ENV_VARS = ['CI', 'GITHUB_ACTIONS', 'GITLAB_CI', 'JENKINS_URL', 'CIRCLECI', 'TRAVIS']

export function isNonInteractiveEnvironment(): boolean {
  if (detectAgent() !== null) {
    return true
  }

  return CI_ENV_VARS.some((name) => {
    const value = process.env[name]

    return typeof value === 'string' && value !== '' && value !== '0' && value !== 'false'
  })
}

/**
 * Set only by `@laravel/baton/testing`, so a test decides whether someone is watching rather than
 * the machine it runs on — an agent's own environment would otherwise always say no.
 *
 * On `globalThis` rather than in the module: a test runner and oclif can each load their own copy
 * of Baton, and a command oclif opens must see what the test set.
 */
const OVERRIDE = Symbol.for('@laravel/baton/interactive')

type Overridable = { [OVERRIDE]?: boolean | undefined }

export const overrideInteractive = (value: boolean | undefined): void => {
  ;(globalThis as Overridable)[OVERRIDE] = value
}

/** What a run asked for about itself: `--json` and `--no-interaction`. */
export type Switches = {
  json: boolean
  noInteraction: boolean
  /**
   * `<BIN>_INTERACTIVE`: a person is here, whatever the environment suggests. Agent detection
   * reads variables a person can have exported too, like `COPILOT_GITHUB_TOKEN`.
   */
  person?: boolean
}

/**
 * The switches as raw argv says them, for before a parse has happened — a parser that fails
 * still has to report its error in the right format. Once there are parsed flags they are exact
 * and win; this cannot be, since a bundle like `-fn` is only readable knowing which flags take a
 * value.
 */
export function switchesFrom(argv: readonly string[]): Switches {
  // Past `--` everything is an argument, however much it looks like a flag.
  const end = argv.indexOf('--')
  const flags = end === -1 ? argv : argv.slice(0, end)
  // oclif reads `--json=false` as `--json` and a stray argument, so this does too.
  const given = (name: string): boolean =>
    flags.some((token) => token === name || token.startsWith(`${name}=`))

  return { json: given('--json'), noInteraction: given('--no-interaction') || flags.includes('-n') }
}

/** Where oclif keeps its scoped env vars. Structural, so this module never loads oclif. */
type EnvScope = {
  scopedEnvVar?: (key: string) => string | undefined
  scopedEnvVarTrue?: (key: string) => boolean
}

/**
 * The switches a CLI's own env vars add. `<BIN>_CONTENT_TYPE=json` is oclif's, and means
 * everything `--json` does, so it turns the prompts off too rather than only the output.
 */
export const fromEnvironment = (switches: Switches, config: EnvScope): Switches => ({
  ...switches,
  json: switches.json || config.scopedEnvVar?.('CONTENT_TYPE')?.toLowerCase() === 'json',
  person: config.scopedEnvVarTrue?.('INTERACTIVE') === true,
})

export function isInteractive(argv: readonly string[], parsed?: Switches): boolean {
  const switches = parsed ?? switchesFrom(argv)

  if (switches.noInteraction) {
    return false
  }

  const override = (globalThis as Overridable)[OVERRIDE]

  if (override !== undefined) {
    return override && !switches.json
  }

  // Only the guess gives way: a piped stdin still cannot answer, whoever says they are there.
  if (switches.person !== true && isNonInteractiveEnvironment()) {
    return false
  }

  if (!process.stdin.isTTY) {
    return false
  }

  // A prompt drawn into a file or a pipe waits for an answer nobody can see it asking for.
  if (!process.stdout.isTTY) {
    return false
  }

  return !switches.json
}

/** The core contract: `--json` *or* non-interactive, so every command has to work headlessly. */
export function wantsJson(argv: readonly string[], parsed?: Switches): boolean {
  return (parsed ?? switchesFrom(argv)).json || !isInteractive(argv, parsed)
}
