import { bullets, heading, link, pairs, steps } from '../../src/callout.js'
import * as ui from '../../src/output.js'
import { raw } from '../../src/printable.js'

/**
 * Every static block in the shapes it is drawn in, for the golden comparison. Each case runs on a
 * fresh timeline, so the first block opens it and the rail joins show between blocks.
 */
export type StaticCase = { name: string; columns: number; hyperlinks?: boolean; run: () => void }

const LONG =
  'Deploying the application to production can take a few minutes while the new instances warm up and the old ones drain their connections.'
const URL =
  'https://cloud.laravel.com/org/acme/applications/web/environments/production/deployments'

const base: Omit<StaticCase, 'columns'>[] = [
  { name: 'intro', run: () => ui.intro('Create Application') },
  {
    name: 'notes',
    run: () => {
      ui.intro('Notes')
      ui.success('Created `web` in us-east-1.')
      ui.info(LONG)
      ui.warning('Careful, this one is a warning.')
      ui.error('Something failed badly.')
    },
  },
  { name: 'note with url', run: () => ui.info(`Open ${URL} to watch it.`) },
  { name: 'note with newlines', run: () => ui.success('First line\n\nThird line after a blank') },
  {
    name: 'callout prose',
    run: () => ui.callout('Next steps', LONG, { info: 'docs' }),
  },
  {
    name: 'callout parts',
    run: () =>
      ui.callout('Getting started', [
        heading('Install'),
        'Run the installer, then configure your shell:',
        steps(['Install the CLI with `npm i -g thing`', LONG, 'Done']),
        bullets(['One', 'Two is a much longer bullet that will need to wrap onto a second line']),
        bullets(['Spaced one', 'Spaced two'], true),
        pairs({
          Region: 'us-east-1',
          'Cluster size': 'A long value that has to wrap because it does not fit on the line',
        }),
        link(URL, 'Dashboard'),
        link('https://laravel.com'),
      ]),
  },
  {
    name: 'callout types',
    run: () => {
      ui.callout('Info', 'Info body')
      ui.callout('Success', 'Success body', { type: 'success' })
      ui.callout('Warning', 'Warning body', { type: 'warning' })
      ui.callout('Error `code` title', 'Error body', { type: 'error', info: 'footer' })
    },
  },
  {
    name: 'callout pairs with links',
    run: () =>
      ui.callout('Links in pairs', [
        pairs({ URL: link('https://laravel.com'), Dashboard: link(URL), Local: '~/Dev/web' }),
      ]),
  },
  {
    name: 'callout pairs with links hyperlinked',
    hyperlinks: true,
    run: () =>
      ui.callout('Links in pairs', [
        pairs({
          URL: link('https://laravel.com'),
          Dashboard: link(URL, 'Open'),
          Local: '~/Dev/web',
        }),
      ]),
  },
  {
    name: 'callout links hyperlinked',
    hyperlinks: true,
    run: () => ui.callout('Links', [link(URL, 'Dashboard'), link('https://laravel.com')]),
  },
  {
    name: 'values',
    run: () => {
      ui.value('Name', 'web')
      ui.value('Region', 'us-east-1', 'US East')
      ui.value('Colored', raw('\u001B[35mmagenta\u001B[39m'))
      ui.value('Multiline', 'one\ntwo')
      ui.value('Long', LONG)
    },
  },
  {
    name: 'table',
    run: () =>
      ui.table({
        headers: ['Name', 'Region', 'Status'],
        rows: [
          ['web', 'us-east-1', 'running'],
          ['worker', 'eu-central-1', 'stopped'],
          ['a-much-longer-application-name-that-will-not-fit', 'ap-southeast-2', 'deploying'],
        ],
      }),
  },
  {
    name: 'table stacked',
    run: () => {
      ui.table({
        headers: ['Plan', 'Usage'],
        rows: [
          ['Pro\n$20 a month', '12%\nof quota'],
          ['Free', '0%'],
        ],
        subtext: true,
      })
      ui.table({
        rows: [
          ['no', 'headers'],
          ['just', 'rows\nstacked'],
        ],
      })
    },
  },
  {
    name: 'code blocks',
    run: () => {
      ui.codeBlock(
        'Migrating: 2024_01_01_create_users\nMigrated:  2024_01_01_create_users\n\n\tdone',
      )
      ui.codeBlock('const a = 1', 'javascript')
      ui.codeBlock('Error output', 'output', {
        title: 'Deploy',
        footer: '2s',
        state: 'failure',
      })
      ui.codeBlock(LONG, 'result')
      ui.codeBlock(`a line that is quite long ${'x'.repeat(70)}`, 'output', { fit: true })
    },
  },
  {
    name: 'copyable',
    run: () => {
      ui.copyable('export PATH="$HOME/.baton/bin:$PATH"', { title: 'Add to `~/.zshrc`' })
      ui.copyable(`npm i -g ${'x'.repeat(90)}\nsecond`)
    },
  },
  {
    name: 'outputs',
    run: () =>
      ui.outputs([
        { title: 'Build', output: 'Built in 2s', state: 'success', footer: '2s' },
        { title: 'Migrate', output: '', state: 'failure' },
        { title: 'Cache', output: '', state: 'idle' },
      ]),
  },
  {
    name: 'metric chart',
    run: () => {
      ui.metricChart(
        'CPU',
        [
          {
            name: 'web',
            values: [1, 5, 3, 8, 2, 9, 4, null, 7, 1, 0, 3],
            ceiling: 10,
            figures: [
              ['avg', '4%'],
              ['max', '9%'],
            ],
          },
          {
            name: 'worker-with-long-name',
            values: [0, 0, 1, 1, 2, 3, 5, 8],
            ceiling: 8,
            figures: [
              ['avg', '2.5%'],
              ['max', '8%'],
            ],
          },
        ],
        { empty: 'No data', footer: 'Last hour' },
      )
      ui.metricChart('Memory', [], { empty: 'No data yet.' })
    },
  },
  {
    name: 'details',
    run: () => {
      ui.details([
        { label: 'Name', value: 'web', suffix: 'app-123' },
        { label: 'Empty', value: null },
        { label: 'Blank', value: '  ' },
        { label: 'Regions', value: ['us-east-1', { value: 'eu-central-1', suffix: 'primary' }] },
        { label: 'None', value: [] },
        { label: 'Long', value: `${LONG} ${URL}` },
      ])
      ui.change('Size', 'small', 'large')
      ui.change('Size', null, 'large')
    },
  },
]

export const STATIC_CASES: StaticCase[] = [40, 100].flatMap((columns) =>
  base.map((entry) => ({ ...entry, name: `${entry.name} @${columns}`, columns })),
)
