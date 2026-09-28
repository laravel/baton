import { CliError, feedFor } from '@laravel/nib/contract'
import { bulleted, heading, keyValue, link, numbered } from '@laravel/nib/elements'
import type { Ui } from '@laravel/nib/headless'
import { BaseCommand } from '@laravel/nib/oclif'
import { Flags } from '@oclif/core'
import {
  FEATURES,
  fetchRegions,
  LICENSES,
  REGION_COLUMNS,
  REGIONS,
  type Region,
  TAKEN,
  TEMPLATES,
  wait,
} from '../data.js'

type Project = {
  name: string
  template: string
  features: string[]
  port: number
  license: string
  description: string
  token: string
  region: string
  releaseAt: string
}

export default class Create extends BaseCommand {
  static override description = 'Create a pretend project, using every prompt and block nib has'

  static override examples = [
    '<%= config.bin %> create',
    '<%= config.bin %> create --name=demo --template=hono --json',
    `<%= config.bin %> create --name=${TAKEN} --json`,
  ]

  static override flags = {
    name: Flags.string({ description: 'Project name' }),
    template: Flags.string({ description: 'Starter template' }),
    features: Flags.string({ description: 'Comma-separated features' }),
    port: Flags.integer({ description: 'Dev server port', min: 1024, max: 65535 }),
    license: Flags.string({ description: 'License' }),
    description: Flags.string({ description: 'What it does' }),
    token: Flags.string({ description: 'Registry token' }),
    region: Flags.string({ description: 'Region to deploy to' }),
    'release-at': Flags.string({ description: 'First release, as ISO 8601' }),
  }

  static override jsonModel = {
    mask: (project: Project, reveal: boolean) => ({
      ...project,
      token: reveal || project.token === '' ? project.token : '*****',
    }),
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Create)
    const ui = await this.open('Create Project', flags)

    await ui.slideIn('LETS *BUILD*')

    const project = await this.ask(ui, flags)

    if (
      this.isInteractive &&
      !(await ui.confirm({ label: `Create project \`${project.name}\`?` }))
    ) {
      ui.warning('Nothing was created.')

      return
    }

    await ui.task({ label: `Creating \`${project.name}\``, keepSummary: true }, async (log) => {
      log.status('Writing files')

      for (const file of ['package.json', 'tsconfig.json', 'src/index.ts', 'README.md']) {
        await wait(250)
        log.line(`created ${file}`)
      }

      log.status('Installing dependencies')
      await wait(900)
      log.success('Installed 212 packages.')

      if (project.token === '') {
        log.warning('No registry token, so publishing is off.')
      }
    })

    this.emitJsonAndExit(project)

    await this.summarize(ui, project)

    ui.success(`Project \`${project.name}\` created.`)
  }

  /** Every input, through the form, so a rejected name is asked for again and nothing else is. */
  private async ask(ui: Ui, flags: Record<string, unknown>): Promise<Project> {
    const form = this.form(ui, { flags })
    const now = new Date()

    return form.submit(async () => {
      const name = await form.field<string>('name', {
        prompt: (current) =>
          ui.text({
            label: 'Project name',
            placeholder: 'my-app',
            defaultValue: current ?? '',
            hint: `Lowercase letters, numbers and dashes. Try \`${TAKEN}\`.`,
            required: true,
            validate: (value) =>
              /^[a-z0-9-]+$/.test(value) ? undefined : 'Use lowercase letters, numbers and dashes.',
          }),
        fallback: () => 'demo',
      })

      const template = await form.field<string>('template', {
        prompt: (current) =>
          ui.select({
            label: 'Template',
            options: TEMPLATES,
            defaultValue: current ?? 'vite',
            searchable: true,
            info: (option) => (option === undefined ? undefined : `${option.label} starter`),
          }),
        fallback: () => 'vite',
      })

      const features = await form.field<string[]>('features', {
        parse: (raw) => raw.split(',').map((feature) => feature.trim()),
        prompt: async (current) => [
          ...(await ui.multiselect({
            label: 'Features',
            options: FEATURES,
            defaultValues: current ?? ['typescript', 'tests'],
            info: (picked) => `${picked.length} of ${FEATURES.length}`,
          })),
        ],
        fallback: () => [],
      })

      const port = await form.field<number>('port', {
        parse: Number,
        prompt: async (current) =>
          (await ui.number({
            label: 'Dev server port',
            defaultValue: current ?? 5173,
            min: 1024,
            max: 65535,
          })) ?? 5173,
        fallback: () => 5173,
      })

      const license = await form.field<string>('license', {
        prompt: async (current) =>
          (await ui.autocomplete({
            label: 'License',
            options: LICENSES,
            placeholder: 'MIT',
            defaultValue: current ?? '',
          })) || 'MIT',
        fallback: () => 'MIT',
      })

      const description = await form.field<string>('description', {
        prompt: (current) =>
          ui.textarea({
            label: 'Description',
            placeholder: 'What it does, in a sentence or two.',
            defaultValue: current ?? '',
            hint: 'Ctrl-D to finish.',
          }),
        fallback: () => '',
      })

      const token = await form.field<string>('token', {
        sensitive: true,
        prompt: () =>
          ui.password({ label: 'Registry token', hint: 'Left blank, publishing is off.' }),
        fallback: () => '',
      })

      const releaseAt = await form.field<Date>('release_at', {
        parse: (raw) => new Date(raw),
        prompt: (current) =>
          ui.dateTime({
            label: 'First release',
            earliest: now,
            latest: new Date(now.getTime() + 90 * 86_400_000),
            defaultValue: current ?? new Date(now.getTime() + 14 * 86_400_000),
          }),
        fallback: () => new Date(now.getTime() + 14 * 86_400_000),
      })

      const region = await form.field<string>('region', {
        prompt: () => this.pickRegion(ui),
        fallback: () => REGIONS[0]?.name ?? 'region-01',
      })

      // The pretend request, last in the body: a rejection runs everything above again, and only
      // the rejected field asks anything a second time.
      await ui.spin(`Checking \`${name}\` is free...`, async () => {
        await wait(600)

        if (name === TAKEN) {
          throw new CliError('The name is taken.', {
            rejected: true,
            fields: { name: ['has already been taken.'] },
          })
        }
      })

      return {
        name,
        template,
        features,
        port,
        license,
        description,
        token,
        region,
        releaseAt: releaseAt.toISOString(),
      }
    })
  }

  /** A table that loads as it scrolls and searches on the "server", the way a paged API does. */
  private async pickRegion(ui: Ui): Promise<string> {
    const source = this.listing((page) => fetchRegions(page))

    await ui.spin('Fetching regions...', () => source.more())

    const toRows = (regions: readonly Region[]) =>
      regions.map((region) => [region.name, ...REGION_COLUMNS.row(region)])

    const row = await ui.dataTable({
      title: 'Region',
      headers: REGION_COLUMNS.headers,
      rows: toRows(source.items),
      feed: feedFor(source, toRows, async (query) => toRows((await fetchRegions(1, query)).items)),
      describe: (chosen) => ({ value: chosen[0] ?? '', info: chosen[1] }),
    })

    return row?.[0] ?? REGIONS[0]?.name ?? 'region-01'
  }

  /** Every static block, for the look of each. */
  private async summarize(ui: Ui, project: Project): Promise<void> {
    const template =
      TEMPLATES.find((option) => option.value === project.template)?.label ?? project.template

    ui.dataList([
      ['Name', project.name],
      ['Template', [[template, project.template]]],
      ['Features', project.features.length === 0 ? null : project.features],
      ['Port', String(project.port)],
      ['License', project.license],
      ['Region', project.region],
      ['Description', project.description === '' ? null : project.description],
      ['First release', project.releaseAt.slice(0, 16).replace('T', ' ')],
    ])

    ui.table({
      headers: ['Script', 'Runs'],
      rows: [
        ['dev', `vite --port ${project.port}`],
        ['build', 'vite build'],
        ['test', 'vitest\nWatches unless CI is set.'],
      ],
      subtext: true,
    })

    // nib highlights only what a CLI registers; this one prints TypeScript.
    const [{ registerLanguage }, { default: typescript }] = await Promise.all([
      import('@laravel/nib/highlight'),
      import('highlight.js/lib/languages/typescript'),
    ])

    registerLanguage('typescript', typescript)

    ui.codeBlock(
      `import { defineConfig } from 'vite'\n\nexport default defineConfig({ server: { port: ${project.port} } })`,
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
        `Your project is in \`./${project.name}\`.`,
        heading('Start it'),
        numbered([`Run \`cd ${project.name}\`.`, 'Run `pnpm dev`.']),
        heading('Included'),
        bulleted(
          project.features.length === 0
            ? ['Nothing extra.']
            : project.features.map((feature) => `\`${feature}\``),
        ),
        keyValue({ Port: String(project.port), License: project.license }),
        link('https://github.com/laravel', 'Laravel on GitHub'),
      ],
      { info: project.template },
    )

    ui.note('A note is one line.', 'info')
    ui.warning('A warning ends in a full stop.')
    ui.error('An error says "Could not…", never "Failed to…".')
  }
}
