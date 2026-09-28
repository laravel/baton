/**
 * The kitchen sink: every piece of nib, in one pretend `create project` command.
 *
 *   pnpm kitchen-sink                        the interactive run
 *   pnpm kitchen-sink --json                 headless: no prompts, one JSON object on stdout
 *   pnpm kitchen-sink --json --fields=name   the same object, filtered
 *
 * An agent or a CI job running it gets the JSON without asking for it.
 *
 * Nothing here is a real project; the waits stand in for requests.
 */
import type { DataTableRow } from '../src/components/DataTable.js'
import { wantsJson as askedForJson, writeJson } from '../src/contract.js'
import { bulleted, heading, keyValue, link, numbered } from '../src/elements.js'
import { headlessUi, type Ui } from '../src/headless.js'

const argv = process.argv.slice(2)
const wantsJson = askedForJson(argv)
const fields = argv.find((arg) => arg.startsWith('--fields='))?.slice('--fields='.length)

// Ink loads only for a person. A JSON run gets the no-op surface and never pays for React.
const ui: Ui = wantsJson ? headlessUi : await import('../src/index.js')

if (!wantsJson) {
  // nib highlights only what a CLI registers; this one prints TypeScript.
  const [{ registerLanguage }, { default: typescript }] = await Promise.all([
    import('../src/highlighting.js'),
    import('highlight.js/lib/languages/typescript'),
  ])

  registerLanguage('typescript', typescript)
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const TEMPLATES = [
  'Astro',
  'Express',
  'Fastify',
  'Hono',
  'Laravel',
  'NestJS',
  'Next.js',
  'Nuxt',
  'Remix',
  'SolidStart',
  'SvelteKit',
  'Vite',
].map((name) => ({ value: name.toLowerCase(), label: name }))

const FEATURES = [
  { value: 'typescript', label: 'TypeScript' },
  { value: 'tests', label: 'Tests' },
  { value: 'lint', label: 'Linting' },
  { value: 'docker', label: 'Dockerfile' },
  { value: 'ci', label: 'GitHub Actions' },
]

const LICENSES = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'GPL-3.0', 'ISC', 'MPL-2.0']

ui.intro('Create Project')
await ui.slideIn('LETS *BUILD*')

const name =
  (await ui.text({
    label: 'Project name',
    placeholder: 'my-app',
    hint: 'Lowercase letters, numbers and dashes.',
    required: true,
    validate: (value) =>
      /^[a-z0-9-]+$/.test(value) ? undefined : 'Use lowercase letters, numbers and dashes.',
  })) || 'demo'

await ui.spin(`Checking \`${name}\` is free...`, () => wait(800))

const template =
  (await ui.select({
    label: 'Template',
    options: TEMPLATES,
    defaultValue: 'vite',
    searchable: true,
    info: (option) => (option === undefined ? undefined : `${option.label} starter`),
  })) || 'vite'

const features = await ui.multiselect({
  label: 'Features',
  options: FEATURES,
  defaultValues: ['typescript', 'tests'],
  info: (picked) => `${picked.length} of ${FEATURES.length}`,
})

const port =
  (await ui.number({ label: 'Dev server port', defaultValue: 5173, min: 1024, max: 65535 })) ?? 5173

const license =
  (await ui.autocomplete({ label: 'License', options: LICENSES, placeholder: 'MIT' })) || 'MIT'

const description = await ui.textarea({
  label: 'Description',
  placeholder: 'What it does, in a sentence or two.',
  hint: 'Ctrl-D to finish.',
})

const token = await ui.password({ label: 'Registry token', hint: 'Left blank, publishing is off.' })

const now = new Date()
const releaseAt = await ui.dateTime({
  label: 'First release',
  earliest: now,
  latest: new Date(now.getTime() + 90 * 86_400_000),
  defaultValue: new Date(now.getTime() + 14 * 86_400_000),
})

const region = await pickRegion()

if (!wantsJson && !(await ui.confirm({ label: `Create project \`${name}\`?` }))) {
  ui.warning('Nothing was created.')
  process.exit(0)
}

await ui.task({ label: `Creating \`${name}\``, keepSummary: true }, async (log) => {
  log.status('Writing files')

  for (const file of ['package.json', 'tsconfig.json', 'src/index.ts', 'README.md']) {
    await wait(250)
    log.line(`created ${file}`)
  }

  log.status('Installing dependencies')
  await wait(900)
  log.success('Installed 212 packages.')

  if (token === '') {
    log.warning('No registry token, so publishing is off.')
  }
})

ui.dataList([
  ['Name', name],
  [
    'Template',
    [[TEMPLATES.find((option) => option.value === template)?.label ?? template, template]],
  ],
  ['Features', features.length === 0 ? null : [...features]],
  ['Port', String(port)],
  ['License', license],
  ['Region', region],
  ['Description', description === '' ? null : description],
  ['First release', releaseAt.toISOString().slice(0, 16).replace('T', ' ')],
])

ui.table({
  headers: ['Script', 'Runs'],
  rows: [
    ['dev', `vite --port ${port}`],
    ['build', 'vite build'],
    ['test', 'vitest\nWatches unless CI is set.'],
  ],
  subtext: true,
})

ui.codeBlock(
  `import { defineConfig } from 'vite'\n\nexport default defineConfig({ server: { port: ${port} } })`,
  'ts',
)

ui.outputSteps([
  { title: 'Install', output: 'added 212 packages in 3s', state: 'success' },
  { title: 'Build', output: 'dist/index.js  4.2 kB', state: 'success' },
  { title: 'Deploy', output: '', state: 'idle' },
])

ui.metricChart(
  'Build time',
  [
    {
      name: 'seconds',
      values: [4, 5, 3, 6, 4, 8, 7, 5, 4, 3, 3, 4, 6, 5, 4, null, 3, 4],
      figures: [
        ['avg', '4.6s'],
        ['max', '8s'],
      ],
      ceiling: 10,
    },
  ],
  { empty: 'No builds yet.' },
)

ui.callout(
  'Next steps',
  [
    `Your project is in \`./${name}\`.`,
    heading('Start it'),
    numbered([`Run \`cd ${name}\`.`, 'Run `pnpm dev`.']),
    heading('Included'),
    bulleted(
      features.length === 0 ? ['Nothing extra.'] : features.map((feature) => `\`${feature}\``),
    ),
    keyValue({ Port: String(port), License: license }),
    link('https://github.com/laravel', 'Laravel on GitHub'),
  ],
  { info: template },
)

ui.note('A note is one line.', 'info')
ui.warning('A warning ends in a full stop.')
ui.error('An error says "Could not…", never "Failed to…".')

if (wantsJson) {
  writeJson({ name, template, features, port, license, region, releaseAt }, fields)
}

ui.success(`Project \`${name}\` created.`)

/** A table that loads as it scrolls, the way a paged API list does. */
async function pickRegion(): Promise<string> {
  const all: DataTableRow[] = Array.from({ length: 60 }, (_, index) => [
    `region-${String(index + 1).padStart(2, '0')}`,
    ['us', 'eu', 'ap'][index % 3] ?? 'us',
    `${10 + ((index * 7) % 90)}ms`,
  ])

  const PAGE = 20
  let loaded = PAGE

  const row = await ui.dataTable({
    title: 'Region',
    headers: ['Name', 'Area', 'Latency'],
    rows: all.slice(0, PAGE),
    feed: {
      total: all.length,
      done: false,
      more: async () => {
        await wait(400)

        const rows = all.slice(loaded, loaded + PAGE)

        loaded += PAGE

        return { rows, done: loaded >= all.length }
      },
      search: async (query) => {
        await wait(200)

        return all.filter((candidate) => candidate[0]?.includes(query))
      },
    },
    describe: (chosen) => ({ value: chosen[0] ?? '', info: chosen[1] }),
  })

  return row?.[0] ?? 'region-01'
}
