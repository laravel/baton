import { existsSync, readFileSync } from 'node:fs'

/**
 * The files a new CLI starts with. Everything nib needs from a CLI is in here, so a CLI made by
 * hand should end up with the same: the `oclif` block, the two bins, the command map.
 */

export type Answers = {
  name: string
  description: string
  /** `link:../nib` while nib is unpublished; a version range once it is. */
  nib: string
  /** pnpm reads its settings from `pnpm-workspace.yaml`, so only it gets one. */
  pnpm: boolean
}

/**
 * nib's range is whatever this package depends on, so a CLI starts on the nib it was made with.
 * `src` and `dist` both sit one level below `package.json`.
 */
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  dependencies: Record<string, string>
}

/**
 * The rules for an agent working on the new CLI: nib's `docs/AGENTS.md`, copied into `dist` by
 * `build:create` so a published scaffolder carries the guide for the nib it scaffolds. Run from
 * source, it reads nib's copy directly.
 */
const built = new URL('./AGENTS.md', import.meta.url)
const GUIDE = readFileSync(
  existsSync(built) ? built : new URL('../../docs/AGENTS.md', import.meta.url),
  'utf8',
)

/** Kept to nib's own peer ranges, so a new CLI installs what nib was built against. */
const VERSIONS = {
  nib: manifest.dependencies['@laravel/nib'] ?? '*',
  oclif: '^5.0.0',
  ink: '^7.1.1',
  react: '^19.3.0',
  typesNode: '^22.20.2',
  typesReact: '^19.3.0',
  // Exact: from 4.23.15 tsx registers its loader relative to the file oclif imports it through,
  // which does not exist, so `bin/dev.ts` silently falls back to `dist`.
  tsx: '4.23.13',
  typescript: '^5.9.3',
}

export const DEFAULT_NIB = VERSIONS.nib

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

/** Every file, by path. Written in this order, so the log reads top-down. */
export function files(answers: Answers): Record<string, string> {
  return {
    'package.json': packageJson(answers),
    ...(answers.pnpm ? { 'pnpm-workspace.yaml': workspace(answers.nib) } : {}),
    'tsconfig.json': json(TSCONFIG),
    '.gitignore': 'node_modules\ndist\n',
    'bin/run.js': RUN,
    'bin/dev.ts': DEV,
    'src/index.ts': INDEX,
    'src/commands/hello.ts': HELLO,
    'test/hello.test.ts': HELLO_TEST,
    'AGENTS.md': GUIDE,
    // Claude Code reads `CLAUDE.md`, and `@` pulls the shared guide into it.
    'CLAUDE.md': '@AGENTS.md\n',
    'README.md': readme(answers),
  }
}

function packageJson({ name, description, nib }: Answers): string {
  return json({
    name,
    version: '0.0.0',
    description,
    type: 'module',
    bin: { [name]: './bin/run.js' },
    files: ['bin', 'dist'],
    scripts: {
      build: 'tsc',
      dev: 'tsx bin/dev.ts',
      test: 'tsx --test',
      typecheck: 'tsc --noEmit',
      // Everything a change has to pass: the build, nib's checks on it, and the tests.
      verify: 'tsc && nib-check && tsx --test',
    },
    dependencies: {
      '@laravel/nib': nib,
      '@oclif/core': VERSIONS.oclif,
      ink: VERSIONS.ink,
      react: VERSIONS.react,
    },
    devDependencies: {
      '@types/node': VERSIONS.typesNode,
      '@types/react': VERSIONS.typesReact,
      tsx: VERSIONS.tsx,
      typescript: VERSIONS.typescript,
    },
    engines: { node: '>=22' },
    oclif: {
      bin: name,
      dirname: name,
      commands: { strategy: 'explicit', target: './dist/index.js', identifier: 'COMMANDS' },
      helpClass: { target: './dist/index.js', identifier: 'HELP' },
      hooks: {
        command_not_found: { target: './dist/index.js', identifier: 'COMMAND_NOT_FOUND' },
      },
      // `BaseCommand.catch` tells a usage error by its 2, so nothing else may carry one.
      exitCodes: {
        default: 1,
        failedFlagParsing: 2,
        invalidArgsSpec: 2,
        nonExistentFlag: 2,
        requiredArgs: 2,
        unexpectedArgs: 2,
      },
    },
  })
}

/**
 * pnpm runs no install script it was not told to, and `tsx` needs esbuild's to fetch its binary.
 *
 * A linked nib resolves its peers from its own `node_modules`, so a second React, Ink or oclif
 * would load beside the CLI's. Pointing all three at nib's copies keeps one of each.
 */
function workspace(nib: string): string {
  const allow = 'allowBuilds:\n  esbuild: true\n'

  if (!nib.startsWith('link:')) {
    return allow
  }

  const root = nib.slice('link:'.length)

  return `${allow}overrides:
  '@laravel/nib': ${nib}
  '@oclif/core': link:${root}/node_modules/@oclif/core
  ink: link:${root}/node_modules/ink
  react: link:${root}/node_modules/react
`
}

/**
 * `rootDirs` and `outDir` are what oclif reads to run `src` in place of `dist` under `bin/dev.ts`.
 * A single `rootDir` would win over them and break that, so it is left unset.
 */
const TSCONFIG = {
  compilerOptions: {
    target: 'es2023',
    lib: ['es2023'],
    module: 'nodenext',
    moduleResolution: 'nodenext',
    strict: true,
    verbatimModuleSyntax: true,
    skipLibCheck: true,
    types: ['node'],
    rootDirs: ['src'],
    outDir: 'dist',
  },
  include: ['src'],
}

const RUN = `#!/usr/bin/env node
import { execute } from '@oclif/core'

await execute({ dir: import.meta.url })
`

const DEV = `#!/usr/bin/env -S node --import tsx
import { execute } from '@oclif/core'

// oclif runs \`src\` in place of \`dist\` only under this; \`development: true\` alone does not set it.
process.env.NODE_ENV = 'development'

await execute({ development: true, dir: import.meta.url })
`

const INDEX = `import { BaseHelp, commandNotFound, Completions } from '@laravel/nib/oclif'
import Hello from './commands/hello.js'

/** Every command, by id. \`package.json\`'s \`oclif.commands\` reads this rather than the disk. */
export const COMMANDS = {
  completions: Completions,
  hello: Hello,
}

/** \`package.json\`'s \`oclif.helpClass\`. */
export const HELP = BaseHelp

/** A mistyped command, answered like every other error. \`package.json\`'s \`oclif.hooks\`. */
export const COMMAND_NOT_FOUND = commandNotFound
`

const HELLO = `import { BaseCommand, cli } from '@laravel/nib/oclif'
import { Flags } from '@oclif/core'

export default class Hello extends BaseCommand {
  static override description = 'Say hello'

  static override examples = cli('hello', 'hello --name=Taylor --json')

  static override flags = {
    name: Flags.string({ description: 'Who to greet' }),
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Hello)
    const ui = await this.open('Say Hello', flags)
    const form = this.form(ui, { flags })

    const name = await form.submit(() =>
      form.field<string>('name', {
        prompt: (current) =>
          ui.text({ label: 'Who should we greet?', defaultValue: current ?? '', required: true }),
        fallback: () => 'world',
      }),
    )

    this.respond({ greeting: \`Hello, \${name}!\` })

    ui.success(\`Said hello to \\\`\${name}\\\`.\`)
  }
}
`

/**
 * Both halves of the command, checked with no terminal: what a script gets, and what a person
 * sees. An agent working on the CLI runs these to see its work, since a terminal it cannot.
 */
const HELLO_TEST = `import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderCommand, runCommand } from '@laravel/nib/testing'
import Hello from '../src/commands/hello.js'

test('answers a script in JSON', async () => {
  const run = await runCommand(Hello, ['--name=Taylor'])

  assert.equal(run.exitCode, 0)
  assert.deepEqual(run.json, { greeting: 'Hello, Taylor!' })
})

test('asks a person, then says hello on the timeline', async () => {
  const run = await renderCommand(Hello, [], { answers: { 'Who should we greet?': 'Taylor' } })

  assert.equal(run.exitCode, 0)
  assert.ok(run.output.includes('Said hello to \`Taylor\`.'), run.output)
})
`

function readme({ name, description }: Answers): string {
  return `# ${name}

${description}

Built on nib: every command works for a person, a CI job and an agent alike.

## Develop

\`\`\`sh
pnpm dev hello            # run from src
pnpm dev hello --json     # the same command, headless
pnpm test                 # both, checked: see test/hello.test.ts
pnpm verify               # build, run nib-check, then the tests: what a change must pass
pnpm build                # compile to dist
./bin/run.js hello        # run what was built
\`\`\`

## Add a command

Write it in \`src/commands/\`, extending \`BaseCommand\`, and add it to \`COMMANDS\` in
\`src/index.ts\`. The id there is the command's name.
`
}
