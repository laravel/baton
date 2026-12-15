import { defineConfig } from 'vite-plus'

export default defineConfig({
  pack: {
    entry: [
      'src/index.ts',
      'src/components.ts',
      'src/core.ts',
      'src/callout.ts',
      'src/markdown.ts',
      'src/headless.ts',
      'src/highlighting.ts',
      'src/oclif.ts',
      'src/testing.ts',
      'src/utils.ts',
    ],
    format: ['esm'],
    platform: 'node',
    target: 'node22',
    treeshake: true,
    clean: true,
    dts: true,
    outExtensions: () => ({ js: '.js', dts: '.d.ts' }),
  },

  fmt: {
    singleQuote: true,
    semi: false,
    printWidth: 100,
    trailingComma: 'all',
    // The release workflow writes the changelog in its own style and pushes it straight to main.
    ignorePatterns: ['CHANGELOG.md'],
  },

  lint: {
    ignorePatterns: ['dist/**'],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: ['./tools/oxlint-plugin-house-style.js'],
    rules: {
      curly: 'error',
      'house-style/padded-statements': 'error',
    },
  },

  // The examples and the scaffolder import Baton by name, as a real CLI does; `tsconfig.json` points
  // those names at `src` for TypeScript and tsx, and this does the same for the tests.
  resolve: {
    alias: [
      { find: /^@laravel\/baton$/, replacement: `${import.meta.dirname}/src/index.ts` },
      {
        find: /^@laravel\/baton\/highlight$/,
        replacement: `${import.meta.dirname}/src/highlighting.ts`,
      },
      { find: /^@laravel\/baton\/(.+)$/, replacement: `${import.meta.dirname}/src/$1.ts` },
    ],
  },

  test: {
    include: ['test/**/*.test.ts'],
    // The golden frames were captured in color, and the comparison is of colors as well as text.
    // They were also captured in New York, and the local-time picker draws the machine's zone.
    env: { FORCE_COLOR: '3', TZ: 'America/New_York' },
  },
})
