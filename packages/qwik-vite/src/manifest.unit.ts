import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { computeTotals, generateManifestFromBundles } from './manifest';
import type { QwikBundle } from './types';

describe('generateManifestFromBundles', () => {
  const chunk = (name: string, fileName: string, moduleIds: string[] = []) => ({
    type: 'chunk' as const,
    name,
    fileName,
    code: '',
    exports: [],
    imports: [],
    dynamicImports: [],
    moduleIds,
    modules: {},
  });

  const generate = (
    bundles: Record<string, ReturnType<typeof chunk>>,
    qwikLoaderFileName?: string,
    preloaderFileName?: string,
    eagerModuleTests?: ((id: string) => boolean)[]
  ) =>
    generateManifestFromBundles(
      path as any,
      [],
      [],
      bundles as any,
      { rootDir: '/', outDir: '/' } as any,
      () => {},
      (p) => p,
      () => null,
      qwikLoaderFileName,
      preloaderFileName,
      eagerModuleTests
    );

  test('identifies the preloader by group name and the loader by its emit file name', () => {
    const manifest = generate(
      {
        'q-core.js': chunk('core', 'q-core.js', [
          '/app/node_modules/@qwik.dev/core/dist/core.prod.qwik.mjs',
        ]),
        'q-loader.js': chunk('qwikloader', 'q-loader.js'),
        'q-preloader.js': chunk('qwik-preloader', 'q-preloader.js'),
        'q-app.js': chunk('app', 'q-app.js'),
      },
      'q-loader.js'
    );

    expect(manifest.qwikLoader).toBe('q-loader.js');
    expect(manifest.preloader).toBe('q-preloader.js');
  });

  test('the emitted preloader facade wins over the group chunk', () => {
    const manifest = generate(
      {
        'q-core.js': chunk('core', 'q-core.js', [
          '/app/node_modules/@qwik.dev/core/dist/core.prod.qwik.mjs',
        ]),
        'q-preloader.js': chunk('qwik-preloader', 'q-preloader.js'),
        'preloader.js': chunk('preloader', 'preloader.js'),
      },
      undefined,
      'preloader.js'
    );

    expect(manifest.preloader).toBe('preloader.js');
  });

  test('falls back to the group chunk when the emitted entry was merged into it', () => {
    const manifest = generate(
      {
        'q-core.js': chunk('core', 'q-core.js', [
          '/app/node_modules/@qwik.dev/core/dist/core.prod.qwik.mjs',
        ]),
        'q-preloader.js': chunk('qwik-preloader', 'q-preloader.js'),
      },
      undefined,
      'build/preloader.js'
    );

    expect(manifest.preloader).toBe('q-preloader.js');
  });

  test("falls back to the chunk that holds the loader when the emitted entry was merged into it: an emitted qwikloader-entry.js with no file and q-loader.js holding dist/qwikloader.js gives q-loader.js, not a route chunk named 'qwikloader'", () => {
    const manifest = generate(
      {
        'q-route.js': chunk('qwikloader', 'q-route.js', ['/app/src/routes/qwikloader/index.tsx']),
        'q-loader.js': chunk('qwikloader', 'q-loader.js', [
          '/app/node_modules/@qwik.dev/core/dist/qwikloader.js',
        ]),
      },
      'build/qwikloader-entry.js'
    );

    expect(manifest.qwikLoader).toBe('q-loader.js');
  });

  test('a user route named "qwikloader" does not shadow the real loader chunk', () => {
    const manifest = generate(
      {
        'q-loader.js': chunk('qwikloader', 'q-loader.js'),
        'q-route.js': chunk('qwikloader', 'q-route.js'),
      },
      'q-loader.js'
    );

    expect(manifest.qwikLoader).toBe('q-loader.js');
  });

  test('records only segment dynamic imports as qrlImports', () => {
    const page = {
      ...chunk('page', 'page.js'),
      code: 'qrl(() => import("./seg.js")); import("./lib.js");',
      modules: { '/app/page.tsx': {} },
    };
    page.dynamicImports = ['seg.js', 'lib.js'];
    const manifest = generateManifestFromBundles(
      path as any,
      [],
      [],
      {
        'page.js': page,
        'seg.js': { ...chunk('seg', 'seg.js'), modules: { '/app/page.tsx_seg.js': {} } },
        'lib.js': { ...chunk('lib', 'lib.js'), modules: { '/app/lib.ts': {} } },
      } as any,
      { rootDir: '/', outDir: '/' } as any,
      () => {},
      (p) => p,
      (id) =>
        id === '/app/page.tsx'
          ? ({ dynamicallyImportedIds: ['/app/page.tsx_seg.js', '/app/lib.ts'], meta: {} } as any)
          : ({ dynamicallyImportedIds: [], meta: { segment: id.includes('_seg') } } as any)
    );
    expect(manifest.bundles['page.js'].dynamicImports).toEqual(['lib.js', 'seg.js']);
    expect(manifest.bundles['page.js'].qrlImports).toEqual(['seg.js']);
  });

  test('points a qrl import of a re-exported segment at the facade chunk that exports it', () => {
    // A segment like `$(importedFn)` lives in a group chunk; only its facade exports the symbol.
    const page = {
      ...chunk('page', 'page.js'),
      code: 'qrl(() => import("./seg-entry.js"));',
      modules: { '/app/page.tsx': {} },
    };
    page.dynamicImports = ['seg-entry.js'];
    const manifest = generateManifestFromBundles(
      path as any,
      [],
      [],
      {
        'page.js': page,
        'seg-entry.js': {
          ...chunk('seg', 'seg-entry.js'),
          imports: ['group.js'],
          facadeModuleId: '/app/page.tsx_seg.js',
        },
        'group.js': { ...chunk('group', 'group.js'), modules: { '/app/page.tsx_seg.js': {} } },
      } as any,
      { rootDir: '/', outDir: '/' } as any,
      () => {},
      (p) => p,
      (id) =>
        id === '/app/page.tsx'
          ? ({ dynamicallyImportedIds: ['/app/page.tsx_seg.js'], meta: {} } as any)
          : ({ dynamicallyImportedIds: [], meta: { segment: true } } as any)
    );
    expect(manifest.bundles['page.js'].qrlImports).toEqual(['seg-entry.js']);
    expect(manifest.bundles['seg-entry.js'].origins).toEqual([path.join('app', 'page.tsx_seg.js')]);
  });

  test('maps a qrl export that renderChunk added after Rolldown computed exports', () => {
    const manifest = generateManifestFromBundles(
      path as any,
      [{ name: 's_x' }] as any,
      [],
      {
        'q-handler.js': {
          ...chunk('handler', 'q-handler.js'),
          code: 'const handler = () => {}; export { handler as s_x };',
        },
      } as any,
      { rootDir: '/', outDir: '/' } as any,
      () => {},
      (p) => p,
      () => null
    );

    expect(manifest.mapping['s_x']).toBe('q-handler.js');
  });

  test('maps a handler to the chunk that exports it with core: a chunk exporting run_qrl_run_x among other names gets the mapping, not a one-export file', () => {
    const manifest = generateManifestFromBundles(
      path as any,
      [{ name: 'run_qrl_run_x' }] as any,
      [],
      {
        'q-core.js': { ...chunk('qwik-core', 'q-core.js'), exports: ['a', 'run_qrl_run_x'] },
        'q-run-entry.js': { ...chunk('run', 'q-run-entry.js'), exports: ['run_qrl_run_x'] },
      } as any,
      { rootDir: '/', outDir: '/' } as any,
      () => {},
      (p) => p,
      () => null
    );

    expect(manifest.mapping['run_qrl_run_x']).toBe('q-core.js');
  });

  describe("core's QRLs", () => {
    const runSegment = '/app/node_modules/@qwik.dev/core/dist/core.min.qwik.mjs_run_qrl_run_x.js';
    const generateWithRun = (bundles: Record<string, ReturnType<typeof chunk>>) =>
      generateManifestFromBundles(
        path as any,
        [{ name: 's_x' }] as any,
        [],
        bundles as any,
        { rootDir: '/', outDir: '/' } as any,
        () => {},
        (p) => p,
        (id) => (id === runSegment ? ({ meta: { segment: { name: 's_x' } } } as any) : null)
      );

    test("fails the build when no chunk exports a core QRL: q-run.js holding _run's segment with no chunk exporting s_x throws an error naming s_x and q-run.js", () => {
      expect(() => generateWithRun({ 'q-run.js': chunk('run', 'q-run.js', [runSegment]) })).toThrow(
        /s_x.*q-run\.js/
      );
    });

    test("builds when a chunk exports each core QRL: q-core.js holding _run's segment and exporting s_x maps s_x to q-core.js", () => {
      const manifest = generateWithRun({
        'q-core.js': { ...chunk('qwik-core', 'q-core.js', [runSegment]), exports: ['s_x'] },
      });

      expect(manifest.mapping['s_x']).toBe('q-core.js');
    });
  });

  describe("core's chunk and the eager bundles", () => {
    const coreModule = '/app/node_modules/@qwik.dev/core/dist/core.min.qwik.mjs';
    const routerModule = '/app/node_modules/@qwik.dev/router/lib/index.qwik.mjs';
    const isRouterModule = (id: string) => id.includes('/@qwik.dev/router/lib/');
    const core = chunk('qwik-core', 'q-core.js', [coreModule]);
    const router = chunk('qwik-router', 'q-router.js', [routerModule]);
    const app = chunk('app', 'q-app.js', ['/app/src/root.tsx']);

    test("names the chunk that holds core: q-core.js holding core.min.qwik.mjs gives core 'q-core.js'", () => {
      const manifest = generate({ 'q-app.js': app, 'q-core.js': core });

      expect(manifest.core).toBe('q-core.js');
    });

    test("ignores a chunk named like core's group that doesn't hold core: q-core.js holding core and an app entry named 'qwik-core' in q-core2.js give core 'q-core.js'", () => {
      const manifest = generate({
        'q-core.js': core,
        'q-core2.js': chunk('qwik-core', 'q-core2.js', ['/app/src/entry.ts']),
      });

      expect(manifest.core).toBe('q-core.js');
    });

    test("ignores an app file named like core: q-core.js holding core and q-probe.js holding src/probe-optional/core.qwik.mjs give core 'q-core.js'", () => {
      const manifest = generate({
        'q-core.js': core,
        'q-probe.js': chunk('app', 'q-probe.js', ['/app/src/probe-optional/core.qwik.mjs']),
      });

      expect(manifest.core).toBe('q-core.js');
    });

    test("ignores a library's file named like core: q-core.js holding core and q-lib.js holding packages/core/dist/core.qwik.mjs give core 'q-core.js'", () => {
      const manifest = generate({
        'q-core.js': core,
        'q-lib.js': chunk('lib', 'q-lib.js', ['/app/packages/core/dist/core.qwik.mjs']),
      });

      expect(manifest.core).toBe('q-core.js');
    });

    test("names core's chunk by core's file alone: q-core.js holding core and a later q-run.js holding only core's run_qrl_run segment give core 'q-core.js'", () => {
      const manifest = generate({
        'q-core.js': core,
        'q-run.js': chunk('run', 'q-run.js', [`${coreModule}_run_qrl_run_2xRpqnukrhk.js`]),
      });

      expect(manifest.core).toBe('q-core.js');
    });

    test('names no core chunk when the build has none: a build whose own groups took core gives no core', () => {
      const manifest = generate({ 'q-app.js': app });

      expect(manifest.core).toBeUndefined();
    });

    test("lists the chunk that holds a registered module: a test for the router's modules gives ['q-router.js']", () => {
      const manifest = generate(
        { 'q-router.js': router, 'q-app.js': app, 'q-core.js': core },
        undefined,
        undefined,
        [isRouterModule]
      );

      expect(manifest.eagerBundles).toEqual(['q-router.js']);
    });

    test('lists every chunk that holds a registered module: a router group split into q-router.js, q-router2.js and q-router3.js gives all three', () => {
      const manifest = generate(
        {
          'q-router.js': router,
          'q-router2.js': chunk('qwik-router', 'q-router2.js', [`${routerModule}_goto_x.js`]),
          'q-router3.js': chunk('qwik-router', 'q-router3.js', [`${routerModule}_link_y.js`]),
          'q-app.js': app,
        },
        undefined,
        undefined,
        [isRouterModule]
      );

      expect(manifest.eagerBundles).toEqual(['q-router.js', 'q-router2.js', 'q-router3.js']);
    });

    test("ignores a chunk named like a registered group that holds none of its modules: an app entry named 'qwik-router' isn't listed, q-router2.js holding the router is", () => {
      const manifest = generate(
        {
          'qwik-router.js': chunk('qwik-router', 'qwik-router.js', ['/app/src/entry.ts']),
          'q-router2.js': chunk('qwik-router', 'q-router2.js', [routerModule]),
        },
        undefined,
        undefined,
        [isRouterModule]
      );

      expect(manifest.eagerBundles).toEqual(['q-router2.js']);
    });

    test("leaves core's chunk out of the eager bundles: a build with core and nothing registered gives []", () => {
      const manifest = generate({ 'q-app.js': app, 'q-core.js': core });

      expect(manifest.eagerBundles).toEqual([]);
    });

    test("lists nothing when no chunk holds a registered module: the router's test in a build without the router gives []", () => {
      const manifest = generate({ 'q-app.js': app, 'q-core.js': core }, undefined, undefined, [
        isRouterModule,
      ]);

      expect(manifest.eagerBundles).toEqual([]);
    });
  });

  test('leaves out dynamic imports that tree-shaking removed from the code', () => {
    // A library exports two components; the app uses only one, so the other's qrl() is gone.
    const lib = {
      ...chunk('lib', 'lib.js'),
      code: 'export const Used = componentQrl(qrl(() => import("./used.js"), "s_used"));',
      modules: { '/lib/index.qwik.mjs': {} },
    };
    lib.dynamicImports = ['used.js', 'unused.js'];
    const manifest = generateManifestFromBundles(
      path as any,
      [],
      [],
      {
        'lib.js': lib,
        'used.js': { ...chunk('used', 'used.js'), modules: { '/lib/index.qwik.mjs_used.js': {} } },
        'unused.js': {
          ...chunk('unused', 'unused.js'),
          modules: { '/lib/index.qwik.mjs_unused.js': {} },
        },
      } as any,
      { rootDir: '/', outDir: '/' } as any,
      () => {},
      (p) => p,
      (id) =>
        id === '/lib/index.qwik.mjs'
          ? ({
              dynamicallyImportedIds: [
                '/lib/index.qwik.mjs_used.js',
                '/lib/index.qwik.mjs_unused.js',
              ],
              meta: {},
            } as any)
          : ({ dynamicallyImportedIds: [], meta: { segment: true } } as any)
    );
    expect(manifest.bundles['lib.js'].dynamicImports).toEqual(['used.js']);
    expect(manifest.bundles['lib.js'].qrlImports).toEqual(['used.js']);
  });

  test("does not keep an import whose file name ends another import's file name", () => {
    const lib = {
      ...chunk('lib', 'lib.js'),
      code: 'export const Unused = componentQrl(qrl(() => import("./unused.js"), "s_unused"));',
      modules: { '/lib/index.qwik.mjs': {} },
    };
    lib.dynamicImports = ['used.js', 'unused.js'];
    const manifest = generateManifestFromBundles(
      path as any,
      [],
      [],
      {
        'lib.js': lib,
        'used.js': { ...chunk('used', 'used.js'), modules: { '/lib/index.qwik.mjs_used.js': {} } },
        'unused.js': {
          ...chunk('unused', 'unused.js'),
          modules: { '/lib/index.qwik.mjs_unused.js': {} },
        },
      } as any,
      { rootDir: '/', outDir: '/' } as any,
      () => {},
      (p) => p,
      (id) =>
        id === '/lib/index.qwik.mjs'
          ? ({
              dynamicallyImportedIds: [
                '/lib/index.qwik.mjs_used.js',
                '/lib/index.qwik.mjs_unused.js',
              ],
              meta: {},
            } as any)
          : ({ dynamicallyImportedIds: [], meta: { segment: true } } as any)
    );
    expect(manifest.bundles['lib.js'].dynamicImports).toEqual(['unused.js']);
    expect(manifest.bundles['lib.js'].qrlImports).toEqual(['unused.js']);
  });

  test('lists core among the imports of the bundles that need it, like any bundle', () => {
    const app = { ...chunk('app', 'q-app.js'), imports: ['q-core.js'] };
    const manifest = generate({
      'q-core.js': chunk('core', 'q-core.js', [
        '/app/node_modules/@qwik.dev/core/dist/core.prod.qwik.mjs',
      ]),
      'q-app.js': app,
    });
    expect(manifest.bundles['q-app.js'].imports).toEqual(['q-core.js']);
  });
});

describe('computeTotals', () => {
  const totalsOf = (bundles: Record<string, Partial<QwikBundle>>) => {
    computeTotals(bundles as Record<string, QwikBundle>);
    return Object.fromEntries(Object.entries(bundles).map(([name, b]) => [name, b.total]));
  };

  test('counts a bundle reached through several imports once', () => {
    expect(
      totalsOf({
        'page.js': { size: 1, imports: ['left.js', 'right.js'] },
        'left.js': { size: 10, imports: ['shared.js'] },
        'right.js': { size: 100, imports: ['shared.js'] },
        'shared.js': { size: 1000 },
      })
    ).toEqual({ 'page.js': 1111, 'left.js': 1010, 'right.js': 1100, 'shared.js': 1000 });
  });

  test('counts an import cycle reached through several imports once', () => {
    expect(
      totalsOf({
        'page.js': { size: 1, imports: ['left.js', 'right.js'] },
        'left.js': { size: 10, imports: ['cycle-a.js'] },
        'right.js': { size: 100, imports: ['cycle-b.js'] },
        'cycle-a.js': { size: 1000, imports: ['cycle-b.js'] },
        'cycle-b.js': { size: 10000, imports: ['cycle-a.js'] },
      })
    ).toEqual({
      'page.js': 11111,
      'left.js': 11010,
      'right.js': 11100,
      'cycle-a.js': 11000,
      'cycle-b.js': 11000,
    });
  });
});
