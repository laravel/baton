import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { createTaskStore } from '../../src/task-log.js'
import { spinnerFrame, taskFrame } from '../../src/views/spinner.js'
import { cells } from './cells.js'

const FIXTURE = join(import.meta.dirname, 'live.json')
const CAPTURE = process.env.BATON_CAPTURE === '1'
const golden: Record<string, string> = CAPTURE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'))

const LONG =
  'Deploying the application to production while the old instances drain their connections'

function store(fill: boolean) {
  const created = createTaskStore(4, fill ? 'Uploading assets' : '')

  if (fill) {
    created.logger.success('Built `web`')
    created.logger.warning('Cache was cold')
    created.logger.error(
      `A failure message that is long enough to need truncating ${'x'.repeat(80)}`,
    )
    created.logger.line('line one')
    created.logger.write('line two\nline thr')
    created.logger.write('ee partial')
  }

  return created
}

const CASES: Record<string, (columns: number) => string[]> = {
  'spinner short': (columns) => spinnerFrame('Fetching `caches`...', 0, columns),
  'spinner long': (columns) => spinnerFrame(LONG, 0, columns),
  'task empty': (columns) =>
    taskFrame({
      label: 'Deploying',
      snapshot: store(false).snapshot(),
      frame: 0,
      limit: 4,
      width: 60,
      columns,
    }),
  'task filled': (columns) =>
    taskFrame({
      label: 'Deploying.',
      snapshot: store(true).snapshot(),
      frame: 0,
      limit: 4,
      width: 37,
      columns,
    }),
}

describe('live views match the golden output', () => {
  for (const [name, node] of Object.entries(CASES)) {
    for (const columns of [40, 100]) {
      it(`${name} @${columns}`, () => {
        const drawn = node(columns).join('\n')

        if (CAPTURE) {
          golden[`${name} @${columns}`] = drawn

          return
        }

        expect(cells(drawn)).toEqual(cells(golden[`${name} @${columns}`] ?? ''))
      })
    }
  }

  if (CAPTURE) {
    it('writes the fixture', () => {
      writeFileSync(FIXTURE, `${JSON.stringify(golden, null, 1)}\n`)
    })
  }
})
