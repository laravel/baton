import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'
import Create from '../examples/kitchen-sink/src/commands/create.js'
import Delete from '../examples/kitchen-sink/src/commands/delete.js'
import Region from '../examples/kitchen-sink/src/commands/region.js'
import Regions from '../examples/kitchen-sink/src/commands/regions.js'
import { inOrder, renderCommand, runCommand } from '../src/testing.js'

const root = fileURLToPath(new URL('../examples/kitchen-sink', import.meta.url))

const ANSWERS = {
  'Project name': 'demo',
  Template: 'hono',
  Features: ['typescript', 'ci'],
  'Dev server port': 3000,
  License: 'MIT',
  Description: 'A demo.',
  'Registry token': 'secret',
  'First release': new Date('2026-10-12T12:00:00Z'),
  Region: 'region-07',
  'Create project `demo`?': true,
}

describe('runCommand', () => {
  it('runs headlessly, and hands back the JSON and the exit code', async () => {
    const run = await runCommand(Region, ['region-07'], { root })

    expect(run.exitCode).toBe(0)
    expect(run.json).toEqual({ name: 'region-07', area: 'us', latency: 52 })
  })

  it('parses the JSON error on stderr', async () => {
    const run = await runCommand(Region, ['nope'], { root })

    expect(run.exitCode).toBe(1)
    expect(run.error).toMatchObject({ code: 'not_found', message: 'No region named nope.' })
  })

  it('falls back to defaults rather than asking, as a script sees it', async () => {
    const run = await runCommand(Create, ['--name=shop', '--token=abc'], { root })

    expect(run.json).toMatchObject({ name: 'shop', template: 'vite', token: '*****' })
  })
})

describe('renderCommand', () => {
  it('draws the timeline a person would see', async () => {
    const run = await renderCommand(Region, ['region-07'], { root })

    expect(run.exitCode).toBe(0)
    expect(run.output).toContain('Region Details')
    expect(run.output).toMatch(/Latency\n│ {2}52ms/)
    expect(run.output.trim().endsWith('╰')).toBe(true)
  })

  it('answers the prompts, and asks again only for what was rejected', async () => {
    const run = await renderCommand(Create, [], {
      root,
      answers: { ...ANSWERS, 'Project name': inOrder('taken', 'demo') },
    })

    expect(run.exitCode).toBe(0)
    expect(run.unasked).toEqual([])
    expect(run.output).toContain('Name: has already been taken.')
    expect(run.output.match(/✔ {2}Project name/g)).toHaveLength(2)
    expect(run.output.match(/✔ {2}Template/g)).toHaveLength(1)
    expect(run.output).toContain('Project `demo` created.')
    // A password's answer is drawn masked, as it is at a terminal.
    expect(run.output).not.toContain('secret')
  }, 20_000)

  it('picks a table row and follows it into the command it opens', async () => {
    const run = await renderCommand(Regions, [], { root, answers: { Region: 'region-03' } })

    expect(run.output).toContain('Region Details')
    expect(run.output).toContain('region-03')
  })

  it('says which prompt had no answer', async () => {
    const { Template: _, ...answers } = ANSWERS
    const run = await renderCommand(Create, [], { root, answers })

    expect(run.exitCode).toBe(1)
    expect(run.output).toContain('No answer for "Template".')
  }, 20_000)

  it('reports answers nothing asked for, which is usually a typo', async () => {
    const run = await renderCommand(Delete, ['demo'], {
      root,
      answers: { 'Delete project `demo`?': true, 'Delete projct `demo`?': true },
    })

    expect(run.output).toContain('Project `demo` deleted.')
    expect(run.unasked).toEqual(['Delete projct `demo`?'])
  })

  it('shows a declined confirmation the way a terminal does', async () => {
    const run = await renderCommand(Delete, ['demo'], {
      root,
      answers: { 'Delete project `demo`?': false },
    })

    expect(run.exitCode).toBe(1)
    expect(run.output).toContain('Canceled.')
    expect(run.output).not.toContain('deleted')
  })
})
