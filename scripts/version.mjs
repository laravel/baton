/**
 * Baton and create-baton ship together, and create-baton scaffolds the Baton it depends on, so three
 * numbers move as one: both versions and that dependency.
 *
 *   node scripts/version.mjs 0.2.0          sets all three
 *   node scripts/version.mjs --check v0.2.0 fails unless all three match the tag
 */
import { readFileSync, writeFileSync } from 'node:fs'

const BATON = 'package.json'
const CREATE = 'create/package.json'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const write = (path, manifest) => writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)

const [first, second] = process.argv.slice(2)
const checking = first === '--check'
const version = (checking ? second : first)?.replace(/^v/, '')

if (version === undefined || !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) {
  console.error('Usage: node scripts/version.mjs <version> | --check <tag>')
  process.exit(1)
}

const baton = read(BATON)
const create = read(CREATE)
const range = `^${version}`

if (checking) {
  const found = {
    [`${BATON} version`]: baton.version,
    [`${CREATE} version`]: create.version,
    [`${CREATE} @laravel/baton`]: create.dependencies['@laravel/baton'],
  }
  const wanted = { ...found }

  wanted[`${BATON} version`] = version
  wanted[`${CREATE} version`] = version
  wanted[`${CREATE} @laravel/baton`] = range

  const wrong = Object.keys(found).filter((key) => found[key] !== wanted[key])

  for (const key of wrong) {
    console.error(`${key} is ${found[key]}, expected ${wanted[key]}`)
  }

  process.exit(wrong.length === 0 ? 0 : 1)
}

baton.version = version
create.version = version
create.dependencies['@laravel/baton'] = range

write(BATON, baton)
write(CREATE, create)

console.log(`baton and create-baton are at ${version}; create-baton depends on ${range}.`)
