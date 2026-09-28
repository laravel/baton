import { describe, expect, it } from 'vite-plus/test'
import type { JsonValue } from '../src/fields.js'
import { dot, filterByFields, matchesRequestedField, parseFieldList, undot } from '../src/fields.js'

describe('filterByFields', () => {
  const environments: JsonValue = [
    { name: 'production', database: { name: 'main' } },
    { name: 'staging', database: null },
    { name: 'preview' },
  ]

  it('keeps only the paths asked for, across every element of a list', () => {
    expect(filterByFields(environments, 'name')).toEqual([
      { name: 'production' },
      { name: 'staging' },
      { name: 'preview' },
    ])
  })

  it('ignores a field it does not know', () => {
    expect(filterByFields({ id: 'a', name: 'Site' }, 'name,nope')).toEqual({ name: 'Site' })
  })

  // An object stays an object when nothing in it matched, so a list keeps one type throughout.
  it('leaves an empty object where nothing matched', () => {
    expect(filterByFields({ id: 'a', name: 'Site' }, 'nope')).toEqual({})
    expect(filterByFields(environments, 'database.name')).toEqual([
      { database: { name: 'main' } },
      {},
      {},
    ])
  })

  it('keeps an empty list a list', () => {
    expect(filterByFields([], 'name')).toEqual([])
    expect(filterByFields({ id: 'a', deployments: [] }, 'deployments')).toEqual({
      deployments: [],
    })
  })
})

describe('dot', () => {
  it('flattens nested objects to leaf paths', () => {
    expect(dot({ a: { b: 1, c: { d: 2 } } })).toEqual({ 'a.b': 1, 'a.c.d': 2 })
  })

  it('indexes array elements', () => {
    expect(dot({ a: ['x', 'y'] })).toEqual({ 'a.0': 'x', 'a.1': 'y' })
  })

  it('treats empty arrays and objects as leaves so the key survives', () => {
    expect(dot({ a: [], b: {} })).toEqual({ a: [], b: {} })
  })

  it('treats null as a leaf', () => {
    expect(dot({ a: null })).toEqual({ a: null })
  })
})

describe('undot', () => {
  it('rebuilds nested objects', () => {
    expect(undot({ 'a.b': 1, 'a.c': 2 })).toEqual({ a: { b: 1, c: 2 } })
  })

  it('rebuilds arrays when keys are exactly 0..n-1', () => {
    expect(undot({ 'a.0': 'x', 'a.1': 'y' })).toEqual({ a: ['x', 'y'] })
  })

  it('keeps non-sequential numeric keys as an object', () => {
    expect(undot({ 'a.1': 'x', 'a.2': 'y' })).toEqual({ a: { 1: 'x', 2: 'y' } })
  })

  it('round-trips through dot', () => {
    const original = { id: 'a', envs: [{ name: 'prod', tags: ['x'] }], meta: null }

    expect(undot(dot(original))).toEqual(original)
  })
})

describe('matchesRequestedField', () => {
  it('matches an exact path', () => {
    expect(matchesRequestedField('name', ['name'])).toBe(true)
  })

  it('matches descendants of a requested path', () => {
    expect(matchesRequestedField('organization.slug', ['organization'])).toBe(true)
  })

  it('does not match a sibling that merely shares a prefix', () => {
    expect(matchesRequestedField('nameserver', ['name'])).toBe(false)
  })

  it('drops numeric segments so a path reaches into every array element', () => {
    expect(matchesRequestedField('environments.0.name', ['environments.name'])).toBe(true)
  })

  it('drops numeric-looking object keys too, so no path can reach one', () => {
    expect(matchesRequestedField('vars.8080', ['vars'])).toBe(true)
    expect(matchesRequestedField('vars.8080', ['vars.8080'])).toBe(false)
  })
})

describe('parseFieldList', () => {
  it('splits and trims', () => {
    expect(parseFieldList(' id , name ')).toEqual(['id', 'name'])
  })
})
