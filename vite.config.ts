import { defineConfig } from 'vite-plus'

export default defineConfig({
  pack: {
    entry: [
      'src/index.ts',
      'src/components.ts',
      'src/contract.ts',
      'src/elements.ts',
      'src/headless.ts',
      'src/highlighting.ts',
      'src/oclif.ts',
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

  test: {
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
  },
})
