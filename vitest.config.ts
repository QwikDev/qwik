import { qwikVite } from '@qwik.dev/core/optimizer';
import { fileURLToPath } from 'node:url';
import tsconfigPaths from 'vite-tsconfig-paths';
import { configDefaults, defineConfig, type TestProjectInlineConfiguration } from 'vitest/config';

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const renderTests = [
  'packages/qwik/src/core/tests/*.spec.tsx',
  'packages/qwik/src/testing/testing.unit.tsx',
  'packages/qwik-router/src/runtime/src/link-component.unit.tsx',
  'packages/qwik-router/src/runtime/src/form-component.unit.tsx',
  'packages/qwik-router/src/runtime/src/document-head-tags.unit.tsx',
];
const renderProject = (testTarget: 'csr' | 'resume' | 'ssr'): TestProjectInlineConfiguration => ({
  extends: false,
  plugins: [
    qwikVite({
      srcDir: fromRoot('.'),
      testTarget,
      devTools: { hmr: false, imageDevTools: false },
      experimental: ['pendingBoundary'],
    }),
    tsconfigPaths({ ignoreConfigErrors: true }),
  ],
  resolve: {
    alias: [
      { find: /^@qwik.dev\/core$/, replacement: fromRoot('./packages/qwik/src/core/index.ts') },
      {
        find: /^@qwik.dev\/core\/internal$/,
        replacement: fromRoot('./packages/qwik/src/core/index.ts'),
      },
      {
        find: /^@qwik.dev\/core\/server$/,
        replacement: fromRoot('./packages/qwik/src/server/index.ts'),
      },
      {
        find: /^@qwik.dev\/core\/testing$/,
        replacement: fromRoot('./packages/qwik/src/testing/index.ts'),
      },
    ],
  },
  test: {
    name: testTarget,
    root: fromRoot('.'),
    include: [
      ...(testTarget === 'ssr' ? ['packages/qwik/src/testing/testing.unit.tsx'] : renderTests),
      ...(testTarget === 'resume' ? ['packages/qwik/src/testing/resume-session.unit.tsx'] : []),
    ],
    setupFiles: [fromRoot('./vitest-setup.ts')],
    testTimeout: 10000,
  },
});

/** The compiler's own project; its tests execute emitted chunks, so it keeps the Qwik plugin. */
const compilerProject: TestProjectInlineConfiguration = {
  extends: false,
  plugins: [
    qwikVite({
      srcDir: fromRoot('./packages/qwik/src'),
      devTools: { hmr: false },
      experimental: ['pendingBoundary'],
    }),
    tsconfigPaths({ ignoreConfigErrors: true }),
  ],
  test: {
    name: 'compiler',
    // Rooted at the repo so a path filter (`vitest packages`) still selects these files.
    root: fromRoot('.'),
    include: ['packages/compiler/src/**/*.unit.ts', 'packages/compiler/conformance/**/*.unit.ts'],
    exclude: [...configDefaults.exclude, 'packages/compiler/dist/**'],
    setupFiles: [fromRoot('./vitest-setup.ts')],
    testTimeout: 120000,
  },
};

export default defineConfig({
  // temporary fix to allow tests to run without the kit package, remove this once we have a proper kit package
  resolve: {
    alias: {
      '@qwik.dev/devtools/kit': fromRoot('./packages/devtools/kit/src/index.ts'),
      // router lib chunks import the app-build virtual module; unit tests have no app build
      '@qwik-router-config': fromRoot('./vitest.qwik-router-config.stub.ts'),
    },
  },
  plugins: [
    qwikVite({
      debug: !true,
      srcDir: fromRoot('./packages/qwik/src'),
      devTools: { hmr: false },
      experimental: ['pendingBoundary'],
    }),
    tsconfigPaths({ ignoreConfigErrors: true, loose: true }),
  ],
  test: {
    root: fromRoot('./packages'),
    include: ['**/*.spec.*', '**/*.unit.*'],
    exclude: [
      ...configDefaults.exclude,
      '**/__snapshots__/**',
      '*/(lib|dist|build|server|target)/**',
      'qwik/src/core/tests/*.spec.tsx',
      'qwik/src/testing/testing.unit.tsx',
      'qwik-router/src/runtime/src/link-component.unit.tsx',
      'qwik-router/src/runtime/src/form-component.unit.tsx',
      'qwik-router/src/runtime/src/document-head-tags.unit.tsx',
      'qwik/src/testing/resume-session.unit.tsx',
      'compiler/**',
    ],
    setupFiles: [fromRoot('./vitest-setup.ts')],
    projects: [
      '..',
      compilerProject,
      renderProject('csr'),
      renderProject('resume'),
      renderProject('ssr'),
    ],
    testTimeout: 10000,
  },
});
