/**
 * Makes a CLI with create-baton, linked to this checkout, and runs it the ways its author would.
 *
 * Unit tests cannot see what broke here before: a tsx release oclif's dev mode could not load,
 * and a dev bin that quietly ran `dist` because `NODE_ENV` was unset. Only installing and running
 * a real one does. Needs Baton built first, since the new CLI reads its `dist`.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const baton = process.cwd()
const cli = join(mkdtempSync(join(tmpdir(), 'baton-scaffold-')), 'demo-cli')
let failed = false

function run(label, command, args, { cwd = cli, expect = 0, stdout } = {}) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' })
  const problems = []

  if (result.status !== expect) {
    problems.push(`exited ${result.status}, expected ${expect}`)
  }

  if (stdout !== undefined && !stdout(result.stdout)) {
    problems.push(`printed ${JSON.stringify(result.stdout.trim())}`)
  }

  if (problems.length > 0) {
    failed = true
    console.error(`✘ ${label}: ${problems.join('; ')}\n${result.stderr.trim()}`)

    return result
  }

  console.log(`✔ ${label}`)

  return result
}

const json = (predicate) => (out) => {
  try {
    return predicate(JSON.parse(out))
  } catch {
    return false
  }
}

const created = run(
  'create-baton makes the CLI, installs it and runs git init',
  'pnpm',
  [
    'exec',
    'tsx',
    'create/bin/dev.ts',
    'demo-cli',
    `--directory=${cli}`,
    `--link=${baton}`,
    '--install',
    '--git',
    '--json',
  ],
  {
    cwd: baton,
    stdout: json((out) => out.name === 'demo-cli' && out.installed && out.git),
  },
)

// Nothing below means anything without the CLI.
if (created.status !== 0) {
  process.exit(1)
}

run('pnpm dev hello --json runs src', 'pnpm', ['dev', 'hello', '--json'], {
  stdout: json((out) => out.greeting === 'Hello, world!'),
})
run('pnpm dev hello --name=Taylor --json', 'pnpm', ['dev', 'hello', '--name=Taylor', '--json'], {
  stdout: json((out) => out.greeting === 'Hello, Taylor!'),
})
run('a mistyped command suggests the right one', 'pnpm', ['dev', 'helo', '--json'], {
  expect: 127,
})
run('an unknown flag is a usage error', 'pnpm', ['dev', 'hello', '--nope', '--json'], {
  expect: 2,
})
run('pnpm test runs the starter test', 'pnpm', ['test'])
run('an agent guide is there to read', 'test', ['-s', 'AGENTS.md'])
run('pnpm typecheck', 'pnpm', ['typecheck'])
run('pnpm build', 'pnpm', ['build'])
run('pnpm verify passes: the build and the tests', 'pnpm', ['verify'])

run('the built bin runs dist', './bin/run.js', ['hello', '--name=Built', '--json'], {
  stdout: json((out) => out.greeting === 'Hello, Built!'),
})
run('completions print a script', './bin/run.js', ['completions', 'zsh', '--print'], {
  stdout: (out) => out.startsWith('#compdef demo-cli'),
})

process.exit(failed ? 1 : 0)
