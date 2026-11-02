import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vite-plus/test'
import { registerLanguage } from '../../src/highlight.js'
import { resetScreen } from '../../src/screen.js'
import { setSink } from '../../src/streams.js'
import javascript from 'highlight.js/lib/languages/javascript'
import { cells } from './cells.js'
import { STATIC_CASES } from './static-cases.js'

/**
 * The static blocks against their snapshots, first captured from the Ink renderer this replaced, compared cell by cell — character and
 * style — so a change of escape-code dialect is not a difference but a change of color is.
 */

const hyperlinks = vi.hoisted(() => ({ on: false }))

vi.mock('supports-hyperlinks', () => ({
  default: {
    get stdout() {
      return hyperlinks.on
    },
    get stderr() {
      return hyperlinks.on
    },
  },
}))

registerLanguage('javascript', javascript)

const FIXTURE = join(import.meta.dirname, 'static.json')
const CAPTURE = process.env.BATON_CAPTURE === '1'

function draw(run: () => void, columns: number): string {
  const out: string[] = []
  const width = Object.getOwnPropertyDescriptor(process.stdout, 'columns')

  Object.defineProperty(process.stdout, 'columns', { value: columns, configurable: true })
  resetScreen()
  setSink({ stdout: (text) => out.push(text), stderr: () => {} })

  try {
    run()
  } finally {
    setSink(undefined)

    if (width === undefined) {
      Reflect.deleteProperty(process.stdout, 'columns')
    } else {
      Object.defineProperty(process.stdout, 'columns', width)
    }
  }

  return out.join('')
}

const golden: Record<string, string> = CAPTURE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'))

describe('static blocks match the golden output', () => {
  for (const entry of STATIC_CASES) {
    it(entry.name, () => {
      hyperlinks.on = entry.hyperlinks === true

      const drawn = draw(entry.run, entry.columns)

      if (CAPTURE) {
        golden[entry.name] = drawn

        return
      }

      expect(cells(drawn)).toEqual(cells(golden[entry.name] ?? ''))
    })
  }

  if (CAPTURE) {
    it('writes the fixture', () => {
      writeFileSync(FIXTURE, `${JSON.stringify(golden, null, 1)}\n`)
    })
  }
})
