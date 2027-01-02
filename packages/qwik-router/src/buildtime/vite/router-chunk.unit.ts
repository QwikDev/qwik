import { describe, expect, test } from 'vitest';
import {
  addRouterChunkGroup,
  getRouterChunkName,
  registerRouterChunkAsEager,
} from './router-chunk';

const INSTALLED = '/app/node_modules/@qwik.dev/router/lib';

describe('getRouterChunkName', () => {
  test("puts the router's runtime in one chunk: index.qwik.mjs, chunks/head.qwik.mjs and @qwik-router-config all give 'qwik-router'", () => {
    expect([
      getRouterChunkName(`${INSTALLED}/index.qwik.mjs`),
      getRouterChunkName(`${INSTALLED}/chunks/head.qwik.mjs`),
      getRouterChunkName('@qwik-router-config'),
    ]).toEqual(['qwik-router', 'qwik-router', 'qwik-router']);
  });

  test("puts the router's QRL segments in that chunk: the <Link>'s click handler and goto give 'qwik-router'", () => {
    expect([
      getRouterChunkName(`${INSTALLED}/index.qwik.mjs_Link_component_handlePreload_AAemwtuBjsE.js`),
      getRouterChunkName(`${INSTALLED}/index.qwik.mjs_useQwikRouter_goto_8j8Vrz2yUIM.js`),
    ]).toEqual(['qwik-router', 'qwik-router']);
  });

  test("finds the router in this repo's own checkout: packages/qwik-router/lib/index.qwik.mjs gives 'qwik-router'", () => {
    expect(getRouterChunkName('/repo/packages/qwik-router/lib/index.qwik.mjs')).toBe('qwik-router');
  });

  test('finds the router on Windows: a path with backslashes gives the same chunk', () => {
    expect(
      getRouterChunkName('C:\\app\\node_modules\\@qwik.dev\\router\\lib\\chunks\\head.qwik.mjs')
    ).toBe('qwik-router');
  });

  test('leaves server$ out, since it brings the serializer: the serverQrl segment gives no chunk', () => {
    expect(getRouterChunkName(`${INSTALLED}/index.qwik.mjs_serverQrl_w03grD0Ag68.js`)).toBeNull();
  });

  test('leaves the mock router out, a test helper: its provider and its goto give no chunk', () => {
    expect([
      getRouterChunkName(
        `${INSTALLED}/index.qwik.mjs_QwikRouterMockProvider_component_WmYC5H00wtI.js`
      ),
      getRouterChunkName(`${INSTALLED}/index.qwik.mjs_useQwikMockRouter_goto_BUbtvTyvVRE.js`),
    ]).toEqual([null, null]);
  });

  test("keeps the lib's plain shared chunks: chunks/pathname.mjs gives 'qwik-router'", () => {
    expect(getRouterChunkName(`${INSTALLED}/chunks/pathname.mjs`)).toBe('qwik-router');
  });

  test("takes the router config by its exact id only: 'some@qwik-router-config' gives no chunk", () => {
    expect(getRouterChunkName('some@qwik-router-config')).toBeNull();
  });

  test('takes a router file only when the id ends with it or with one of its QRL segments: index.qwik.mjs.evil.js gives no chunk', () => {
    expect(getRouterChunkName(`${INSTALLED}/index.qwik.mjs.evil.js`)).toBeNull();
  });

  test("leaves the app's own modules out: src/routes/index.tsx gives no chunk", () => {
    expect(getRouterChunkName('/app/src/routes/index.tsx')).toBeNull();
  });

  test("leaves the router's server code out: lib/middleware/request-handler/index.mjs gives no chunk", () => {
    expect(getRouterChunkName(`${INSTALLED}/middleware/request-handler/index.mjs`)).toBeNull();
  });
});

describe('addRouterChunkGroup', () => {
  const routerChunkGroup = {
    debugName: 'qwik-router',
    name: getRouterChunkName,
    priority: Number.MAX_SAFE_INTEGER,
    minSize: 0,
    minModuleSize: 0,
    minShareCount: 1,
    maxSize: Infinity,
    maxModuleSize: Infinity,
  };

  test("adds the router's chunk group after the output's own groups: an output with one group keeps it first and gains the router's, at the highest priority", () => {
    const segmentGroup = { name: 'segments' };

    const output = addRouterChunkGroup({ codeSplitting: { groups: [segmentGroup] } });

    expect(output.codeSplitting).toEqual({ groups: [segmentGroup, routerChunkGroup] });
  });

  test("keeps the output's other options: dir, chunkFileNames and includeDependenciesRecursively come back as given", () => {
    const output = addRouterChunkGroup({
      dir: 'out-a',
      chunkFileNames: 'build/q-[hash].js',
      codeSplitting: { includeDependenciesRecursively: false },
    });

    expect(output).toEqual({
      dir: 'out-a',
      chunkFileNames: 'build/q-[hash].js',
      codeSplitting: { includeDependenciesRecursively: false, groups: [routerChunkGroup] },
    });
  });

  test("gives an output with no code splitting options the router's group alone: { dir: 'out-a' } gains that one group", () => {
    expect(addRouterChunkGroup({ dir: 'out-a' })).toEqual({
      dir: 'out-a',
      codeSplitting: { groups: [routerChunkGroup] },
    });
  });
});

describe("the router's chunk in a build", () => {
  const routerId = `${INSTALLED}/index.qwik.mjs`;
  const gotoId = `${INSTALLED}/index.qwik.mjs_useQwikRouter_goto_abc.js`;

  test.each([
    { minSize: 1_000_000 },
    { minModuleSize: 1_000_000 },
    { minShareCount: 5 },
    { maxSize: 10 },
    { maxModuleSize: 10 },
  ])(
    "keeps the router and its goto segment in one chunk under an app's chunk size limits: with codeSplitting $0, the 'qwik-router' chunk holds both",
    async (limits) => {
      const modules: Record<string, string> = {
        '/app/entry.js': `export { useQwikRouter } from '${routerId}';`,
        [routerId]: `export const useQwikRouter = () => import('${gotoId}');`,
        [gotoId]: `export const s_goto = () => 'goto';`,
      };
      const { rolldown } = await import('rolldown');
      const build = await rolldown({
        input: ['/app/entry.js'],
        plugins: [
          {
            name: 'modules',
            resolveId: (id) => (id in modules ? id : null),
            load: (id) => modules[id],
          },
        ],
      });
      const { output } = await build.generate(addRouterChunkGroup({ codeSplitting: limits }));
      await build.close();

      const routerChunk = output.find(
        (file) => file.type === 'chunk' && file.name === 'qwik-router'
      );
      expect(Object.keys((routerChunk as { modules: object } | undefined)?.modules ?? {})).toEqual(
        expect.arrayContaining([routerId, gotoId])
      );
    }
  );
  test("keeps the router and its goto segment in one chunk when an app's own group matches node_modules: with a 'vendor' group at priority 2, the 'qwik-router' chunk holds both", async () => {
    const modules: Record<string, string> = {
      '/app/entry.js': `export { useQwikRouter } from '${routerId}';`,
      [routerId]: `export const useQwikRouter = () => import('${gotoId}');`,
      [gotoId]: `export const s_goto = () => 'goto';`,
    };
    const { rolldown } = await import('rolldown');
    const build = await rolldown({
      input: ['/app/entry.js'],
      plugins: [
        {
          name: 'modules',
          resolveId: (id) => (id in modules ? id : null),
          load: (id) => modules[id],
        },
      ],
    });
    const { output } = await build.generate(
      addRouterChunkGroup({
        codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/, priority: 2 }] },
      })
    );
    await build.close();

    const routerChunk = output.find((file) => file.type === 'chunk' && file.name === 'qwik-router');
    expect(Object.keys((routerChunk as { modules: object } | undefined)?.modules ?? {})).toEqual(
      expect.arrayContaining([routerId, gotoId])
    );
  });
});

describe('registerRouterChunkAsEager', () => {
  const registeredWith = (experimental?: Record<string, boolean>) => {
    const registered: ((id: string) => boolean)[] = [];
    registerRouterChunkAsEager({
      getOptions: () => ({ experimental }),
      registerEagerModules: (test: (id: string) => boolean) => registered.push(test),
    } as any);
    return registered;
  };

  test("registers the router's modules as eager: the registered test takes index.qwik.mjs and goto's segment, and not src/routes/index.tsx", () => {
    const [isEager] = registeredWith();

    expect(
      [
        `${INSTALLED}/index.qwik.mjs`,
        `${INSTALLED}/index.qwik.mjs_useQwikRouter_goto_abc.js`,
        '/app/src/routes/index.tsx',
      ].map(isEager)
    ).toEqual([true, true, false]);
  });

  test("leaves the router's chunk to speculative preloads with SPA off: experimental noSPA registers nothing", () => {
    expect(registeredWith({ noSPA: true })).toEqual([]);
  });
});
