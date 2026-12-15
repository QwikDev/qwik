import { type QwikBundle, type QwikManifest } from '@qwik.dev/core/optimizer';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { generateManifestFromBundles } from '../manifest';
import { ENTRY_ELSEWHERE_MARKER } from '../../../qwik/src/core/shared/utils/graph-slices';
import {
  convertManifestToBundleGraph,
  createBundleGraphSlices,
  sliceBundleGraph,
} from './bundle-graph';
// Frozen sample from an old, smaller preloader-test build; kept as-is so the snapshots stay reviewable.
// Regenerating (uncomment the writing code in manifest.ts, build, run `pnpm build.client` in
// e2e/qwik-e2e/apps/preloader-test, move the output) now yields 300+ bundles from the counters.
import outputBundles from './fixture-output-bundles.json';

describe('convertManifestToBundleGraph', () => {
  const size = 0,
    total = 0;
  const fakeManifest = {
    bundles: {
      'app.js': { size, total, imports: ['static-dep.js', '@external-dep'] },
      'static-dep.js': {
        size,
        total,
        dynamicImports: ['@other', 'transitive-dep.js', 'dynamic-dep.js', 'no-symbols.js'],
        qrlImports: ['transitive-dep.js', 'dynamic-dep.js'],
      },
      'dynamic-dep.js': {
        size,
        total,
        imports: ['static-dep.js', 'transitive-dep.js', '@external-dep'],
        dynamicImports: ['has-a-symbol.js', 'boring-dep.js', 'no-symbols.js'],
        qrlImports: ['has-a-symbol.js'],
        origins: ['dynamic-dep.js'],
        symbols: ['sym1'],
      },
      'transitive-dep.js': { size, total, symbols: ['sym4'] },
      'not-used.js': { size, total },
      'has-a-symbol.js': {
        size,
        total,
        dynamicImports: ['large-file.js'],
        qrlImports: ['large-file.js'],
        symbols: ['sym2'],
        origins: ['dynamic-dep.js_handleClick_sym2.js'],
      },
      'no-symbols.js': { size, total },
      // only reached by a user import()
      'boring-dep.js': { size, total, symbols: ['sym5'], origins: ['boring-dep.js'] },
      'large-file.js': { size: 100000, total: 100000, symbols: ['sym3'] },
    } as Record<string, QwikBundle>,
    mapping: { sym1: 'dynamic-dep.js', sym2: 'has-a-symbol.js', sym3: 'large-file.js' },
    symbols: {},
    preloader: 'no-symbols.js',
    manifestHash: '123',
    version: '1.0.0',
  } as QwikManifest;

  describe('chunk kinds', () => {
    const HANDLER = -2;
    const QRL = -3;
    const COMPONENT = -4;
    const symbols = {
      click_CLICK: { ctxKind: 'eventHandler', ctxName: 'onClick$' },
      prop_PROP: { ctxKind: 'jSXProp', ctxName: 'ActionButton' },
      task_TASK: { ctxKind: 'function', ctxName: 'useTask$' },
      computed_COMPUTED: { ctxKind: 'function', ctxName: 'useComputed$' },
      inline_INLINE: { ctxKind: 'function', ctxName: '$' },
      card_CARD: { ctxKind: 'function', ctxName: 'component$' },
      styles_STYLES: { ctxKind: 'function', ctxName: 'useStylesScoped$' },
    };
    const kindOfChunkWith = (chunkSymbols: string[]) => {
      const graph = convertManifestToBundleGraph({
        bundles: {
          'page.js': { size, total, dynamicImports: ['chunk.js'], qrlImports: ['chunk.js'] },
          'chunk.js': { size, total, symbols: chunkSymbols },
        },
        mapping: {},
        symbols,
      } as unknown as QwikManifest);
      return graph[graph.indexOf('chunk.js') + 1];
    };

    test('marks a chunk that holds a handler as a handler chunk', () => {
      expect(kindOfChunkWith(['click_CLICK'])).toBe(HANDLER);
    });

    test('a QRL passed to a component as a prop counts as a handler', () => {
      expect(kindOfChunkWith(['prop_PROP'])).toBe(HANDLER);
    });

    test('marks a chunk that holds only tasks, computeds or inline QRLs as a chunk of other QRLs', () => {
      expect(kindOfChunkWith(['task_TASK', 'computed_COMPUTED', 'inline_INLINE'])).toBe(QRL);
    });

    test('marks a chunk that holds only a render function or styles as a component chunk', () => {
      expect(kindOfChunkWith(['card_CARD', 'styles_STYLES'])).toBe(COMPONENT);
    });

    test('a chunk that holds a handler and a task counts as a handler chunk', () => {
      expect(kindOfChunkWith(['task_TASK', 'click_CLICK'])).toBe(HANDLER);
      expect(kindOfChunkWith(['card_CARD', 'task_TASK'])).toBe(QRL);
    });

    test('leaves a chunk with no QRL unmarked', () => {
      expect(kindOfChunkWith([])).toBeUndefined();
    });

    const graphWhereCoreAndRouterHoldQrls = (manifest: Partial<QwikManifest>) =>
      convertManifestToBundleGraph({
        bundles: {
          'page.js': { size, total, imports: ['qwik-router.js'] },
          'qwik-router.js': { size, total, imports: ['core.js'], symbols: ['click_CLICK'] },
          'core.js': { size, total, imports: ['runtime.js'], symbols: ['inline_INLINE'] },
          'runtime.js': { size, total },
        },
        mapping: {},
        symbols,
        ...manifest,
      } as unknown as QwikManifest);

    test("gives core's chunk no kind marker: core.js, which holds an inline QRL, is followed by its imports alone", () => {
      const graph = graphWhereCoreAndRouterHoldQrls({ core: 'core.js' });

      expect(graph[graph.indexOf('core.js') + 1]).toBe(graph.indexOf('runtime.js'));
    });

    test('gives an eager bundle no kind marker: qwik-router.js, which holds a handler, is followed by its imports alone', () => {
      const graph = graphWhereCoreAndRouterHoldQrls({ eagerBundles: ['qwik-router.js'] });

      expect(graph[graph.indexOf('qwik-router.js') + 1]).toBe(graph.indexOf('core.js'));
    });
  });

  test('trivial example', () => {
    expect(convertManifestToBundleGraph(fakeManifest)).toEqual([
      'app.js', // 0
      2,
      'static-dep.js', // 2
      -1,
      5,
      // doesn't list 13 because it's also statically imported by dynamic-dep.js
      'dynamic-dep.js', // 5
      2,
      10,
      -1,
      11,
      // boring-dep.js is not listed: a user import() is not a qrl edge
      'transitive-dep.js', // 10
      'has-a-symbol.js', // 11
      -1,
      14,
      'large-file.js', // 14
    ]);
  });

  test('empty', () => {
    expect(convertManifestToBundleGraph({} as any)).toEqual([]);
  });

  test('simple file set', () => {
    const manifest = {
      bundles: {
        'a.js': { size, total, imports: ['b.js'], dynamicImports: ['c.js'], qrlImports: ['c.js'] },
        'b.js': { size, total, dynamicImports: ['c.js'], qrlImports: ['c.js'] },
        'c.js': { size, total, symbols: ['sym1'] },
      } as Record<string, QwikBundle>,
      mapping: {},
    } as QwikManifest;
    expect(convertManifestToBundleGraph(manifest)).toEqual([
      'a.js', // 0
      4,
      -1,
      7,
      'b.js', // 4
      -1,
      7,
      'c.js', // 7
    ]);
  });

  test('core is preloaded like any bundle its segments import', () => {
    const manifest = {
      bundles: {
        'core.js': { size, total },
        'run.js': { size, total, imports: ['core.js'], symbols: ['s_run'] },
      } as Record<string, QwikBundle>,
      mapping: { s_run: 'run.js' },
    } as QwikManifest;
    expect(convertManifestToBundleGraph(manifest)).toEqual(['core.js', 'run.js', 0]);
  });

  test('import cycle through the reduced bundle keeps reachable deps', () => {
    const manifest = {
      bundles: {
        'x.js': { size, total, imports: ['a.js', 'd.js'] },
        'a.js': { size, total, imports: ['x.js'] },
        'd.js': { size, total },
      } as Record<string, QwikBundle>,
      mapping: {},
    } as QwikManifest;
    expect(convertManifestToBundleGraph(manifest)).toEqual([
      'x.js', // 0
      3,
      5,
      'a.js', // 3
      0,
      'd.js', // 5
    ]);
  });

  test('import cycle keeps dynamic deps but still reduces them', () => {
    const manifest = {
      bundles: {
        'x.js': {
          size,
          total,
          imports: ['a.js'],
          dynamicImports: ['a.js', 'd.js', 'e.js'],
          qrlImports: ['a.js', 'd.js', 'e.js'],
        },
        'a.js': { size, total, imports: ['x.js'], symbols: ['sym1'] },
        'd.js': { size, total, symbols: ['sym2'] },
        'e.js': { size, total, imports: ['d.js'], symbols: ['sym3'] },
      } as Record<string, QwikBundle>,
      mapping: {},
    } as QwikManifest;
    expect(convertManifestToBundleGraph(manifest)).toEqual([
      'x.js', // 0
      4,
      -1,
      7,
      'a.js', // 4
      0,
      'd.js', // 6
      'e.js', // 7
      6,
    ]);
  });

  test('user dynamic import is not followed', () => {
    const manifest = {
      bundles: {
        'page.js': { size, total, dynamicImports: ['widget.js'] },
        'widget.js': { size, total, symbols: ['sym1'] },
      } as Record<string, QwikBundle>,
      mapping: { sym1: 'widget.js' },
      symbols: {},
    } as unknown as QwikManifest;
    // widget.js stays because it holds a symbol
    expect(convertManifestToBundleGraph(manifest)).toEqual(['widget.js']);
  });

  describe('symbol entries', () => {
    test("leaves symbol hashes out of the client graph: a manifest mapping s_abc123 to a.js gives no 'abc123' entry", () => {
      const graph = convertManifestToBundleGraph({
        bundles: {
          'a.js': { size, total, imports: ['core.js'], symbols: ['s_abc123'] },
          'core.js': { size, total },
        } as Record<string, QwikBundle>,
        mapping: { s_abc123: 'a.js' },
      } as unknown as QwikManifest);

      expect(graph).not.toContain('abc123');
      expect(graph).toEqual(['a.js', 2, 'core.js']);
    });

    test('keeps the chunk of a symbol that nothing imports and that imports nothing: leaf.js holding s_leaf stays', () => {
      const graph = convertManifestToBundleGraph({
        bundles: {
          'leaf.js': { size, total, symbols: ['s_leaf'] },
          'unused.js': { size, total },
        } as Record<string, QwikBundle>,
        mapping: { s_leaf: 'leaf.js' },
      } as unknown as QwikManifest);

      expect(graph).toEqual(['leaf.js']);
    });

    test("points an Insights route entry at its symbols' bundles: 'about/' importing 'abc123' and 's_def456' links a.js and b.js", () => {
      const manifest = {
        bundles: {
          'a.js': { size, total, symbols: ['s_abc123'] },
          'b.js': { size, total, symbols: ['s_def456'] },
        } as Record<string, QwikBundle>,
        mapping: { s_abc123: 'a.js', s_def456: 'b.js' },
      } as unknown as QwikManifest;
      // Insights' adder: a route's symbols, by hash or by name, as static imports
      const insightsAdder = (manifest: QwikManifest) => ({
        'about/': { ...manifest.bundles['about/'], imports: ['abc123', 's_def456'] },
      });

      const graph = convertManifestToBundleGraph(manifest, new Set([insightsAdder]));

      expect(graph).toEqual(['a.js', 'b.js', 'about/', 0, 1]);
    });
  });

  test('adder', () => {
    expect(
      convertManifestToBundleGraph(
        fakeManifest,
        new Set([
          (manifest) => {
            return {
              // Remove dynamic imports from dynamic-dep.js
              'dynamic-dep.js': { ...manifest.bundles['dynamic-dep.js'], dynamicImports: [] },
            };
          },
          (_manifest) => {
            return {
              // Add a route
              'dashboard/': {
                imports: ['static-dep.js'],
                dynamicImports: ['transitive-dep.js'],
              },
            };
          },
        ])
      )
    ).toEqual([
      'app.js', // 0
      2,
      'static-dep.js', // 2
      -1,
      5,
      'dynamic-dep.js', // 5
      2,
      8,
      'transitive-dep.js', // 8
      'has-a-symbol.js', // 9
      -1,
      12,
      'large-file.js', // 12
      'dashboard/', // 13
      2,
      -1,
      8,
    ]);
  });

  test("keeps core's bundle and a registered eager bundle that nothing imports and that imports nothing, and still prunes an unregistered one: with core.js as core and bootstrap.js in eagerBundles, both stay and leaf.js goes", () => {
    const graph = convertManifestToBundleGraph({
      bundles: {
        'core.js': { size, total },
        'bootstrap.js': { size, total },
        'leaf.js': { size, total },
      },
      mapping: {},
      symbols: {},
      core: 'core.js',
      eagerBundles: ['bootstrap.js'],
    } as unknown as QwikManifest);

    expect(graph.filter((item) => typeof item === 'string')).toEqual(['core.js', 'bootstrap.js']);
  });

  describe('added layout entry', () => {
    const entryOf = (graph: (string | number)[], name: string) => {
      const start = graph.indexOf(name);
      const end = graph.findIndex((item, index) => index > start && typeof item === 'string');
      return graph.slice(start + 1, end === -1 ? undefined : end);
    };
    const withLayoutAndRoute = () =>
      convertManifestToBundleGraph(
        fakeManifest,
        new Set([
          () => ({
            'docs/': { dynamicImports: ['transitive-dep.js'] },
            DocsLayout: { dynamicImports: ['transitive-dep.js'] },
          }),
        ])
      );

    test('keeps an added entry that no bundle imports', () => {
      expect(withLayoutAndRoute()).toContain('DocsLayout');
    });

    test("keeps an added entry with no bundles, so a hint for it is known: 'api/' with no imports stays", () => {
      const graph = convertManifestToBundleGraph(
        fakeManifest,
        new Set([() => ({ 'api/': { dynamicImports: [] } })])
      );

      expect(graph).toContain('api/');
    });

    test("follows an added layout entry's bundles like a route's", () => {
      const graph = withLayoutAndRoute();

      expect(entryOf(graph, 'DocsLayout').length).toBeGreaterThan(0);
      expect(entryOf(graph, 'DocsLayout')).toEqual(entryOf(graph, 'docs/'));
    });
  });

  test(`works`, () => {
    // The fixture keeps only the first 5000 bytes of each chunk's code, which drops its import()
    // calls; write them over the tail so the sizes stay the same.
    const bundles = Object.fromEntries(
      Object.entries(outputBundles.bundles).map(([name, bundle]: [string, any]) => {
        const imports = (bundle.dynamicImports ?? [])
          .map((file: string) => `import("./${file.slice(file.lastIndexOf('/') + 1)}");`)
          .join('');
        const code: string = bundle.code ?? '';
        return [
          name,
          { ...bundle, code: code.slice(0, Math.max(0, code.length - imports.length)) + imports },
        ];
      })
    );
    const manifest = generateManifestFromBundles(
      path as any,
      outputBundles.segments as any,
      [],
      bundles as any,
      { rootDir: '/', outDir: '/' } as any,
      console.error,
      (p) => path.relative('build', p),
      (id) => {
        const info = (outputBundles.moduleInfo as Record<string, any>)[id];
        return (
          info && ({ dynamicallyImportedIds: [], ...info, meta: { segment: info.segment } } as any)
        );
      }
    );

    expect(convertManifestToBundleGraph(manifest)).toMatchInlineSnapshot(`
      [
        "handlers.js",
        "index.js",
        0,
        -1,
        34,
        "index.qwik.mjs_ErrorBoundary_component_6VMZkqoH00Q.js",
        -3,
        0,
        "index.qwik.mjs_Form_form_onSubmit_5DbAsQLGGo4.js",
        -3,
        0,
        "index.qwik.mjs_Link_component_handlePrefetch_0xCNPioszTk.js",
        -3,
        50,
        "index.qwik.mjs_QwikRouterMockProvider_component_goto_dNtHVLGwESE.js",
        -3,
        50,
        "index.qwik.mjs_QwikRouterProvider_component_useStyles_BMutFDNOKhc.js",
        -3,
        50,
        "index.qwik.mjs_routeActionQrl_action_submit_rufUrhffR5k.js",
        -3,
        0,
        "index.qwik.mjs_RouterOutlet_component_q56DrQcc9VE.js",
        -4,
        50,
        "index.qwik.mjs_serverQrl_rpc_Nhj4Mq4ilm8.js",
        -3,
        50,
        "index.qwik.mjs_spaInit_event_3mjmVvTlJqo.js",
        -3,
        "index.qwik.mjs_usePreventNavigateQrl_useVisibleTask_VjDx6RO4Kis.js",
        -3,
        0,
        "index.tsx_about_component_useStyles_WOcPLNnm2is.js",
        -4,
        0,
        "index.tsx_form_component_useStyles_0pasaG6nmEA.js",
        -4,
        50,
        "index.tsx_routes_component_vG0UuU4cNCg.js",
        -2,
        0,
        "layout.js",
        0,
        -1,
        47,
        "layout.tsx_layout_component_useStyles_MOLFIZOhXmE.js",
        -2,
        50,
        "qwik-router.js",
        -3,
        0,
        -1,
        8,
        11,
        29,
        17,
        23,
        20,
        "root.js",
        0,
        -1,
        64,
        "root.tsx_root_component_9PcKHFjikV0.js",
        -4,
        50,
        -1,
        69,
        "router-head.tsx_RouterHead_component_dAo05yeFq1I.js",
        -4,
        50,
        "src-vendor-lib-helper.ts.js",
        "src-vendor-lib-libA.ts.js",
        72,
        "src-vendor-lib-libB.ts.js",
        72,
      ]
    `);
  });
});

const size = 0;
const total = 0;

/** Each name of a serialized graph, with the names its entry points at. */
const entriesOf = (graph: (string | number)[]) => {
  const entries: Record<string, string[]> = {};
  let i = 0;
  while (i < graph.length) {
    const name = graph[i++] as string;
    const deps: string[] = [];
    while (typeof graph[i] === 'number') {
      const dep = graph[i++] as number;
      if (dep >= 0) {
        deps.push(graph[dep] as string);
      }
    }
    entries[name] = deps;
  }
  return entries;
};

const graphOfRoutes = (extraRoutes: Record<string, string> = {}) => {
  const bundles: Record<string, QwikBundle> = {
    'root.js': { size, total, dynamicImports: ['app.js'], qrlImports: ['app.js'] },
    'app.js': { size, total, imports: ['core.js'] },
    'core.js': { size, total },
    'about.js': {
      size,
      total,
      imports: ['shared.js'],
      dynamicImports: ['click.js', 'lazy.js'],
      qrlImports: ['click.js'],
    },
    'shared.js': { size, total },
    'click.js': { size, total, imports: ['shared.js'], symbols: ['s_click'] },
    // only reached by a user import()
    'lazy.js': { size, total, imports: ['lazy-import.js'], symbols: ['s_lazy'] },
    'lazy-import.js': { size, total },
    'contact.js': { size, total, imports: ['core.js'] },
  };
  const routes: Record<string, { dynamicImports: string[] }> = {
    'about/': { dynamicImports: ['about.js'] },
    'contact/': { dynamicImports: ['contact.js'] },
    Layout: { dynamicImports: ['shared.js'] },
  };
  for (const [route, bundle] of Object.entries(extraRoutes)) {
    bundles[bundle] = { size, total, imports: ['shared.js'] };
    routes[route] = { dynamicImports: [bundle] };
  }
  return convertManifestToBundleGraph(
    {
      bundles,
      mapping: { s_click: 'click.js', s_lazy: 'lazy.js' },
      symbols: { s_click: { ctxKind: 'eventHandler', ctxName: 'onClick$' } },
      core: 'core.js',
    } as unknown as QwikManifest,
    new Set([() => routes])
  );
};

describe('sliceBundleGraph', () => {
  test("keeps what a name reaches through static and QRL edges: slicing 'about/' keeps about.js, its import shared.js and its QRL target click.js", () => {
    const slice = sliceBundleGraph(graphOfRoutes(), ['about/']);

    expect(Object.keys(entriesOf(slice)).sort()).toEqual([
      'about.js',
      'about/',
      'click.js',
      'shared.js',
    ]);
  });

  test("resolves every dependency inside the slice: each index in the slice of 'about/' points at a name in that slice", () => {
    const slice = sliceBundleGraph(graphOfRoutes(), ['about/']);
    const indices = slice.filter((item): item is number => typeof item === 'number' && item >= 0);

    expect(indices.every((index) => typeof slice[index] === 'string')).toBe(true);
    expect(entriesOf(slice)['about.js']).toEqual(['shared.js', 'click.js']);
  });

  test("leaves out what a name can't reach: slicing 'about/' drops contact.js and lazy.js", () => {
    const slice = sliceBundleGraph(graphOfRoutes(), ['about/']);

    expect(slice).not.toContain('contact.js');
    expect(slice).not.toContain('lazy.js');
  });

  test("keeps a chunk's kind: click.js, which holds a handler, stays a handler chunk in the slice", () => {
    const graph = graphOfRoutes();
    const slice = sliceBundleGraph(graph, ['about/']);

    expect(slice[slice.indexOf('click.js') + 1]).toBe(graph[graph.indexOf('click.js') + 1]);
    expect(slice[slice.indexOf('click.js') + 1]).toBe(-2);
  });

  test("leaves a route's slice unchanged when a route is added: 'about/' sliced before and after adding 'blog/' gives the same array", () => {
    const before = sliceBundleGraph(graphOfRoutes(), ['about/']);
    const after = sliceBundleGraph(graphOfRoutes({ 'blog/': 'blog.js' }), ['about/']);

    expect(after).toEqual(before);
  });
});

describe('createBundleGraphSlices', () => {
  test("gives each route and layout key its own slice: 'about/', 'contact/' and 'Layout' each get one", () => {
    const { byKey } = createBundleGraphSlices(graphOfRoutes(), ['root.js']);

    expect(Object.keys(byKey).sort()).toEqual(['Layout', 'about/', 'contact/']);
  });

  test('puts what the client entry reaches in the base slice: root.js and its QRL target app.js, with core, are in base', () => {
    const { base } = createBundleGraphSlices(graphOfRoutes(), ['root.js']);

    expect(Object.keys(entriesOf(base)).sort()).toEqual(['app.js', 'core.js', 'root.js']);
  });

  test("leaves out of a route's slice what the base slice holds: contact/'s slice keeps contact.js and names core.js only as the base slice's", () => {
    const { byKey } = createBundleGraphSlices(graphOfRoutes(), ['root.js']);

    expect(byKey['contact/']).toEqual([
      'core.js',
      ENTRY_ELSEWHERE_MARKER,
      'contact.js',
      0,
      'contact/',
      -1,
      2,
    ]);
  });

  test("keeps a whole route's slice when the base slice holds none of it: about/'s slice keeps about.js, shared.js and click.js", () => {
    const { byKey } = createBundleGraphSlices(graphOfRoutes(), ['root.js']);

    expect(byKey['about/']).toEqual(sliceBundleGraph(graphOfRoutes(), ['about/']));
  });

  test('leaves code only a user import() reaches to the whole graph: no slice holds lazy.js', () => {
    const { base, byKey } = createBundleGraphSlices(graphOfRoutes(), ['root.js']);

    expect([base, ...Object.values(byKey)].flat()).not.toContain('lazy.js');
  });
});
