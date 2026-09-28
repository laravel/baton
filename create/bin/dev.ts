#!/usr/bin/env -S node --import tsx
import { execute } from '@oclif/core'

// oclif runs `src` in place of `dist` only under this; `development: true` alone does not set it.
process.env.NODE_ENV = 'development'

await execute({ development: true, dir: import.meta.url })
