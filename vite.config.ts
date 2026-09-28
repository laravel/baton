import { defineConfig } from 'vite-plus'

export default defineConfig({
  pack: {
    entry: [
      'src/index.ts',
      'src/components.ts',
      'src/core.ts',
      'src/callout.ts',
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
      // Ink's `Text` prints strings raw; ours strips what a terminal would act on.
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'ink',
              importNames: ['Text'],
              message: 'Import Text from src/components/Text.tsx, which cleans what it prints.',
            },
          ],
        },
      ],
    },
  },

  // The examples and the scaffolder import nib by name, as a real CLI does; `tsconfig.json` points
  // those names at `src` for TypeScript and tsx, and this does the same for the tests.
  resolve: {
    alias: [
      { find: /^@laravel\/nib$/, replacement: `${import.meta.dirname}/src/index.ts` },
      {
        find: /^@laravel\/nib\/highlight$/,
        replacement: `${import.meta.dirname}/src/highlighting.ts`,
      },
      { find: /^@laravel\/nib\/(.+)$/, replacement: `${import.meta.dirname}/src/$1.ts` },
    ],
  },

  test: {
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
  },
})
