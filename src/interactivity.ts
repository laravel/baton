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
 * Set only by `@laravel/nib/testing`, so a test decides whether someone is watching rather than
 * the machine it runs on — an agent's own environment would otherwise always say no.
 *
 * On `globalThis` rather than in the module: a test runner and oclif can each load their own copy
 * of nib, and a command oclif opens must see what the test set.
 */
const OVERRIDE = Symbol.for('@laravel/nib/interactive')

type Overridable = { [OVERRIDE]?: boolean | undefined }

export const overrideInteractive = (value: boolean | undefined): void => {
  ;(globalThis as Overridable)[OVERRIDE] = value
}

/**
 * Reads raw argv rather than parsed flags: a parser that fails still has to report its error in
 * the right format, so nothing here may depend on a parse having happened.
 */
export function isInteractive(argv: readonly string[]): boolean {
  if (argv.includes('--no-interaction') || argv.includes('-n')) {
    return false
  }

  const override = (globalThis as Overridable)[OVERRIDE]

  if (override !== undefined) {
    return override && !argv.includes('--json')
  }

  if (isNonInteractiveEnvironment()) {
    return false
  }

  if (!process.stdin.isTTY) {
    return false
  }

  // A prompt drawn into a file or a pipe waits for an answer nobody can see it asking for.
  if (!process.stdout.isTTY) {
    return false
  }

  if (argv.includes('--json')) {
    return false
  }

  return true
}

/** The core contract: `--json` *or* non-interactive, so every command has to work headlessly. */
export function wantsJson(argv: readonly string[]): boolean {
  return argv.includes('--json') || !isInteractive(argv)
}
