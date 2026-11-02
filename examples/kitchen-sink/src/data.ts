import type { Page } from '@laravel/baton/core'
import type { Columns } from '@laravel/baton/oclif'

/** Stands in for a request, so the spinners have something to wait on. */
export const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export type Region = { name: string; area: string; latency: number }

export const REGIONS: readonly Region[] = Array.from({ length: 60 }, (_, index) => ({
  name: `region-${String(index + 1).padStart(2, '0')}`,
  area: ['us', 'eu', 'ap'][index % 3] ?? 'us',
  latency: 10 + ((index * 7) % 90),
}))

export const REGION_COLUMNS: Columns<Region> = {
  headers: ['Name', 'Area', 'Latency'],
  row: (region) => [region.name, region.area, `${region.latency}ms`],
}

const PER_PAGE = 20

/** Twenty at a time, and filtered by name the way a server's `filter[name]` would be. */
export async function fetchRegions(page: number, name?: string): Promise<Page<Region>> {
  await wait(300)

  const matching =
    name === undefined ? REGIONS : REGIONS.filter((region) => region.name.includes(name))
  const items = matching.slice((page - 1) * PER_PAGE, page * PER_PAGE)

  return { items, last: page * PER_PAGE >= matching.length, total: matching.length }
}

export const TEMPLATES = [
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

export const FEATURES = [
  { value: 'typescript', label: 'TypeScript' },
  { value: 'tests', label: 'Tests' },
  { value: 'lint', label: 'Linting' },
  { value: 'docker', label: 'Dockerfile' },
  { value: 'ci', label: 'GitHub Actions' },
]

export const LICENSES = [
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'GPL-3.0',
  'ISC',
  'MPL-2.0',
]

/** A name the pretend server already has, so a rejection can be seen being asked about again. */
export const TAKEN = 'taken'
