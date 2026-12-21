import globals from 'globals';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import noOnlyTests from 'eslint-plugin-no-only-tests';
import { globalIgnores } from 'eslint/config';
import { qwikLoopStyleRule } from './eslint-rules/qwik-loop-style.mjs';
import { testConventionsPlugin } from './eslint-rules/test-conventions/index.mjs';
// import { qwikEslint9Plugin } from 'eslint-plugin-qwik';

const ignores = [
  '**/.history',
  '**/.vscode',
  '**/dist',
  '**/dist-dev',
  '**/lib',
  '**/node_modules',
  '**/tsc-out',
  '**/external',
  '**/*.',
  '**/*.log',
  '**/etc',
  '**/target',
  '**/temp',
  '**/tsdoc-metadata.json',
  '**/.DS_Store',
  '**/*.mp4',
  'scripts',
  '**/server/**/*.js',
  '**/*.tsbuildinfo',
  'packages/docs/api',
  'packages/docs/public/repl/repl-sw.js*',
  'packages/docs/src/routes/examples/apps',
  'packages/docs/src/routes/playground/app',
  'packages/docs/src/routes/tutorial',
  'packages/optimizer/core/src/fixtures',
  'packages/optimizer/bindings',
  'packages/qwik-labs/lib',
  'packages/qwik-labs/lib-types',
  'packages/qwik-labs/vite',
  'packages/insights/drizzle.config.ts',
  'packages/insights/panda.config.ts',
  'packages/optimizer/napi',
  'starters/apps/base',
  'starters/apps/library',
  'starters/templates',
  '**/vite.config.ts',
  // packages with eslint.config.mjs
  'packages/qwik-labs',
  'packages/insights',
  // eslint.config.*
  '**/eslint.config.mjs',
  '**/eslint.config.js',
  '.changeset',
  'packages/docs/public/builder',
];

export default tseslint.config(
  globalIgnores(ignores),
  js.configs.recommended,
  tseslint.configs.recommended,
  // qwikEslint9Plugin.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.es2021,
      },
      parserOptions: {
        // Needed when using the qwik plugin
        // projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    plugins: {
      'no-only-tests': noOnlyTests,
    },
    rules: {
      'no-only-tests/no-only-tests': 'error',
    },
    name: 'no-only-tests',
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-inferrable-types': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-empty-interface': 'off',
      '@typescript-eslint/no-namespace': 'off',
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/no-this-alias': 'off',
      '@typescript-eslint/ban-types': 'off',
      '@typescript-eslint/ban-ts-comment': 'off',
      'prefer-spread': 'off',
      'no-case-declarations': 'off',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-only-tests/no-only-tests': 'error',
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-var-requires': 'off',
      curly: 'error',
      'no-new-func': 'error',
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-unused-expressions': 'off',
      '@typescript-eslint/no-unsafe-function-type': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/no-wrapper-object-types': 'off',
    },
  },
  {
    files: ['packages/docs/**/*.{ts,tsx}'],
    rules: {
      'no-console': 'off',
    },
  },
  {
    files: ['**/*.{unit,spec,e2e}.{ts,tsx}'],
    plugins: { 'qwik-tests': testConventionsPlugin },
    rules: {
      'qwik-tests/title-keywords': 'error',
      'qwik-tests/title-words': 'error',
      'qwik-tests/title-siblings': 'warn',
    },
  },
  {
    files: ['e2e/**/*.e2e.ts'],
    plugins: { 'qwik-tests': testConventionsPlugin },
    rules: {
      'qwik-tests/tags': 'error',
    },
  },
  {
    // Benchmark and rust-convergence tests report their results on stdout.
    files: ['packages/ts-optimizer/tests/**/*.{ts,tsx}'],
    rules: {
      'no-console': 'off',
    },
  },
  {
    files: ['packages/qwik/src/**/*.{ts,tsx}'],
    // one-shot migration tool, not runtime code
    ignores: ['packages/qwik/src/cli/migrate-v2/**'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      'qwik-local': {
        rules: {
          'loop-style': qwikLoopStyleRule,
        },
      },
    },
    rules: {
      'qwik-local/loop-style': 'error',
    },
  },
  {
    // Webpack-safety: every `import.meta.env.X` access must use optional chaining.
    // Applies to both core and qwik-router source — non-Vite consumers ship both.
    files: ['packages/qwik/src/**/*.{ts,tsx}', 'packages/qwik-router/src/**/*.{ts,tsx}'],
    ignores: ['**/*.unit.*', '**/*.spec.*', '**/*.d.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "MemberExpression[object.type='MemberExpression']" +
            "[object.object.type='MetaProperty']" +
            "[object.property.name='env']" +
            ':not([optional=true])',
          message:
            'Use `import.meta.env?.X` (optional chaining). Non-Vite consumers (webpack, ' +
            'plain Node, etc.) ship our published bundles where `import.meta.env` is ' +
            'undefined and `.X` access throws a TypeError.',
        },
      ],
    },
  },
  {
    // Test-mode gating: prefer the `qTest` const over `import.meta.env?.TEST`.
    // Scoped to qwik core only. qwik-router source can't reach `qTest` (it's in core's
    // internal `shared/utils/qdev`, not part of the public API), so this rule doesn't
    // apply there — its `import.meta.env?.TEST` usage is intentional.
    files: ['packages/qwik/src/**/*.{ts,tsx}'],
    ignores: ['**/*.unit.*', '**/*.spec.*', '**/*.d.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "MemberExpression[object.type='MemberExpression']" +
            "[object.object.type='MetaProperty']" +
            "[object.property.name='env']" +
            ':not([optional=true])',
          message:
            'Use `import.meta.env?.X` (optional chaining). Non-Vite consumers (webpack, ' +
            'plain Node, etc.) ship our published bundles where `import.meta.env` is ' +
            'undefined and `.X` access throws a TypeError.',
        },
        {
          selector:
            'MemberExpression[optional=true]' +
            "[object.type='MemberExpression']" +
            "[object.object.type='MetaProperty']" +
            "[object.property.name='env']" +
            "[property.name='TEST']",
          message:
            'Use the `qTest` const from `<...>/shared/utils/qdev` instead of ' +
            '`import.meta.env?.TEST`. `qTest` reads `globalThis.qTest` (webpack-safe) AND ' +
            'lets Terser fold it via `global_defs` for prod tree-shaking.',
        },
      ],
    },
  },
  {
    files: ['packages/qwik/src/server/**/*.ts', 'packages/qwik/src/serializer/**/*.ts'],
    ignores: ['packages/qwik/src/server/qwik-copy.ts', 'packages/qwik/src/serializer/qwik-copy.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['packages/*'],
              message: 'Absolute imports are not allowed.',
            },
            {
              group: ['../**'],
              message: 'Relative imports are not allowed.',
            },
          ],
        },
      ],
      'no-duplicate-imports': 'error',
    },
  },
  {
    files: ['packages/qwik/src/server/qwik-types.ts', 'packages/qwik/src/serializer/qwik-types.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['packages/*'],
              message: 'Absolute imports are not allowed.',
              allowTypeImports: true,
            },
            {
              group: ['../**'],
              message: 'Relative imports are not allowed.',
              allowTypeImports: true,
            },
          ],
        },
      ],
    },
  }
);
