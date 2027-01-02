import { createModuleTimings } from '../../../ui/src/runtime/module-timings';
import { createHistoryIndex, historyKey } from '../../../ui/src/features/QrlChunks/qrl-history';
import { mkdtemp, realpath, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { qwikVite } from '@qwik.dev/core/optimizer';
import { createServer, normalizePath } from 'vite';
import { describe, expect, test, vi } from 'vitest';
import { devtoolsPlugin } from './devtools';
import { createQrlSegments } from './qrl-segments';
import { statisticsPlugin } from './statistics';

const cart = '/app/src/cart.tsx';
const checkout = '/app/src/checkout.tsx';

function fixture() {
  const index = createQrlSegments();
  const notify = vi.fn();
  const compile = (id: string, ...names: string[]) => {
    index.begin(id);
    for (const name of names) {
      emit(id, name);
    }
    index.finish(
      id,
      names.map((name) => id + '_' + name + '.js')
    );
  };
  const emit = (id: string, name: string) => {
    const segment = {
      name,
      canonicalFilename: id.split('/').pop() + '_' + name,
      extension: 'js',
      ctxName: 'onClick$',
      captureNames: ['secret'],
      loc: [10, 25],
    };
    index.collect(id, segment);
  };
  index.connect('/app', notify);
  return { index, notify, compile, emit };
}

describe('compiled client segments', () => {
  test('falls back when an older optimizer omits the transform context', () => {
    const { index, emit, notify, compile } = fixture();
    const token = {};
    index.begin(cart, token);
    emit(cart, 'add');
    index.finish(cart, [cart + '_add.js'], token);
    expect(index.snapshot()).toBeNull();
    index.close();
    index.connect('/app', notify);
    compile(cart, 'add');
    expect(index.snapshot()?.rows).toHaveLength(1);
    index.close();
  });

  test('the fallback panel still times components identified by optimizer metadata', () => {
    const { index, emit } = fixture();
    index.begin(cart, {});
    emit(cart, 'render');
    const transform = statisticsPlugin(index).transform;
    if (typeof transform !== 'function') {
      throw new Error('missing transform');
    }
    const run = (ctxName: string) =>
      Reflect.apply(
        transform,
        {
          environment: { name: 'client' },
          getModuleInfo: () => ({ meta: { segment: { name: 'render', ctxName } } }),
        },
        ['export const render = () => null;', cart + '_render.js']
      );
    expect(run('onClick$')).toBeNull();
    expect(run('component$')?.code).toContain('__qwik_wrap__(');
    index.close();
  });

  test('retains the cart, adds checkout once and only sends relative module names', () => {
    const { index, compile } = fixture();
    compile(cart, 'add', 'remove');
    compile(checkout, 'pay');
    compile(cart, 'add', 'remove');
    const { rows } = index.snapshot()!;
    expect(rows).toHaveLength(3);
    expect(rows).toContainEqual({
      source: 'src/cart.tsx',
      symbol: 'add',
      context: 'onClick$',
      chunk: 'src/cart.tsx_add.js',
    });
    expect(JSON.stringify(rows)).not.toMatch(/secret|\/app\/|captureNames|loc|size/);
    index.close();
  });

  test('keeps matching file names in different directories distinct', () => {
    const { index, compile } = fixture();
    compile('/app/src/shop/index.tsx', 'Cart');
    compile('/app/src/admin/index.tsx', 'Cart');
    const modules = () => index.snapshot()!.rows.map((row) => row.chunk);
    const expected = ['src/admin/index.tsx_Cart.js', 'src/shop/index.tsx_Cart.js'];
    expect(modules()).toEqual(expected);
    index.invalidate('/app/src/admin/index.tsx');
    compile('/app/src/admin/index.tsx', 'Cart');
    expect(modules()).toEqual(expected);
    index.close();
  });

  test('ignores SSR callbacks and commits only the current client dependencies', () => {
    const { index, emit } = fixture();
    emit(cart, 'ssrOnly');
    expect(index.snapshot()!.rows).toEqual([]);
    index.begin(cart);
    emit(cart, 'fromServer');
    emit(cart, 'buy');
    expect(index.snapshot()!.rows).toEqual([]);
    index.finish(cart, [cart + '_buy.js']);
    expect(index.snapshot()!.rows.map((row) => row.symbol)).toEqual(['buy']);
    index.close();
  });

  test('replaces a file on change and clears its final QRL even without a callback', () => {
    const { index, compile } = fixture();
    compile(cart, 'add', 'remove');
    compile(cart, 'add', 'remove', 'reset');
    expect(index.snapshot()!.rows).toHaveLength(3);
    compile(cart);
    expect(index.snapshot()!.rows).toHaveLength(0);
    index.close();
  });

  test('discards late callbacks for removed files and resets the server session', () => {
    const { index, compile, emit } = fixture();
    compile(cart, 'add');
    index.begin(cart);
    index.invalidate(cart);
    emit(cart, 'late');
    index.finish(cart, [cart + '_late.js']);
    expect(index.snapshot()!.rows).toEqual([]);
    compile(checkout, 'pay');
    index.close();
    index.connect('/app', vi.fn());
    expect(index.snapshot()!.rows).toEqual([]);
    index.close();
  });

  test('omits dependencies, server files, and virtual paths', () => {
    const { index, compile } = fixture();
    for (const file of [
      '/app/node_modules/library/list.tsx',
      '/app/src/server/secret.ts',
      '/app/src/data.server.ts',
      '\0virtual:client',
      '/app/src/cart.tsx?raw',
    ]) {
      compile(file, 'secret');
    }
    expect(index.snapshot()!.rows).toEqual([]);
    index.close();
  });

  test('applies server exclusions at the configured source directory and file suffix', () => {
    const { index, compile } = fixture();
    index.connect('/app', vi.fn(), '/app/client');
    for (const file of [
      'client/server/secret.ts',
      'client/secure.server.tsx',
      'client/Server/public.tsx',
      'client/online.server.status.tsx',
      'client/Widget.TSX',
      'outside/server/shared.tsx',
    ]) {
      compile('/app/' + file, 'test');
    }
    expect(index.snapshot()!.rows.map((r) => r.source)).toEqual([
      'client/Server/public.tsx',
      'client/Widget.TSX',
      'client/online.server.status.tsx',
      'outside/server/shared.tsx',
    ]);
    index.close();
  });

  test('batches a burst of changes and cancels queued notifications on close', () => {
    vi.useFakeTimers();
    const { index, compile, notify } = fixture();
    try {
      compile(cart, 'a', 'b', 'c');
      compile(checkout, 'pay');
      vi.runAllTimers();
      expect(notify).toHaveBeenCalledTimes(1);
      index.invalidate(checkout);
      index.close();
      vi.runAllTimers();
      expect(notify).toHaveBeenCalledTimes(1);
      expect(index.snapshot()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('QRLs in the Vite client environment', () => {
  test('reports an unavailable optimizer without preventing the dev server from starting', () => {
    const index = createQrlSegments();
    const setup = index.plugin.configureServer;
    if (typeof setup !== 'function') {
      throw new Error('Missing dev server setup');
    }
    Reflect.apply(setup, {}, [{ config: { root: '/app', plugins: [] } }]);
    index.begin(cart);
    expect(index.snapshot()).toBeNull();
  });

  test('reads only compiled modules, including a file that loses its last handler', async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'qwik-devtools-segments-')));
    const file = join(root, 'cart.tsx');
    const source = `import { component$ } from '@qwik.dev/core';
      export const Cart = component$(() => <button onClick$={() => 1}>Add</button>);`;
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'fixture' }));
    await writeFile(file, source);
    await writeFile(join(root, 'other.tsx'), source);
    await writeFile(join(root, 'core.ts'), 'export {};');
    const index = createQrlSegments();
    const observer = vi.fn();
    const qwikPlugins = qwikVite({ tsOptimizer: true, csr: true, srcDir: root });
    const originalTransform = qwikPlugins[0].transform;
    let failRestart = '';
    const server = await createServer({
      root,
      configFile: false,
      devtools: false,
      logLevel: 'silent',
      resolve: { alias: { '@qwik.dev/core': join(root, 'core.ts') } },
      plugins: [
        qwikPlugins,
        devtoolsPlugin({}, index),
        index.plugin,
        {
          name: 'observe-segments',
          enforce: 'post',
          configureServer() {
            if (failRestart === 'configure') {
              throw new Error('test configure failure');
            }
            return () => {
              if (failRestart === 'post') {
                throw new Error('test post hook failure');
              }
            };
          },
          buildStart() {
            if (failRestart === 'build') {
              throw new Error('test build failure');
            }
          },
          configResolved(config) {
            config.plugins.find((p) => p.name === 'vite-plugin-qwik')?.api.onSegment(observer);
          },
        },
      ],
      server: { middlewareMode: true, ws: false, watch: null, preTransformRequests: false },
      optimizeDeps: { noDiscovery: true },
    });
    try {
      const { ssr, client } = server.environments;
      expect(qwikPlugins[0].transform).toBe(originalTransform);
      await ssr.transformRequest('/other.tsx');
      expect(index.snapshot()?.rows).toEqual([]);
      expect(
        client.moduleGraph.getModuleById(normalizePath(join(root, 'other.tsx')))
      ).toBeUndefined();
      await client.transformRequest('/cart.tsx');
      expect(observer).toHaveBeenCalledWith(
        normalizePath(file),
        expect.objectContaining({ ctxName: 'component$' }),
        expect.objectContaining({ environment: expect.objectContaining({ name: 'client' }) })
      );
      const rows = index.snapshot()!.rows;
      expect(rows.map((row) => row.context).sort()).toEqual(['component$', 'onClick$']);
      expect(
        rows.every((row) => row.source === 'cart.tsx' && row.chunk.startsWith('cart.tsx_'))
      ).toBe(true);
      await ssr.transformRequest('/cart.tsx');
      expect(index.snapshot()?.rows).toEqual(rows);
      await writeFile(file, 'export const quantity = 1;');
      client.moduleGraph.onFileChange(normalizePath(file));
      await client.transformRequest('/cart.tsx');
      expect(index.snapshot()?.rows).toEqual([]);
      const session = index.snapshot()!.sessionId;
      await server.restart();
      expect(index.snapshot()?.rows).toEqual([]);
      expect(index.snapshot()!.sessionId).not.toBe(session);
      await server.environments.client.transformRequest('/other.tsx');
      expect(index.snapshot()?.rows).toHaveLength(2);
      const beforeFailure = index.snapshot();
      for (failRestart of ['configure', 'post', 'build']) {
        await server.restart();
        expect(index.snapshot(), failRestart).toBe(beforeFailure);
      }
      failRestart = '';
      await server.restart();
      expect(index.snapshot()?.rows).toEqual([]);
      expect(index.snapshot()!.sessionId).not.toBe(beforeFailure!.sessionId);
    } finally {
      await server.close();
      await rm(root, { recursive: true, force: true });
    }
    expect(index.snapshot()).toBeNull();
  });
});

test('separates server restarts and only versions modules affected by HMR', () => {
  const { index, compile } = fixture();
  compile(cart, 'add');
  compile(checkout, 'pay');
  const first = index.snapshot()!.sessionId;
  expect(first).toBeTruthy();
  expect(index.lookup(cart + '_add.js')?.version ?? 0).toBe(0);
  expect(index.lookup(cart + '_add.js')?.symbol).toBe('add');
  index.invalidate(cart, 42);
  expect(index.lookup(cart + '_add.js')).toBeUndefined();
  const transform = statisticsPlugin(index).transform;
  if (typeof transform !== 'function') {
    throw new Error('missing transform');
  }
  // SSR can run first after an edit, before a client has loaded the new module.
  const ssr = Reflect.apply(transform, { environment: { name: 'ssr' } }, [
    'q_Cart_component_abc.s(Cart_component_abc);',
    cart,
  ]);
  expect(ssr.code).toContain('q_Cart_component_abc, "src/cart.tsx", 42)');
  compile(cart, 'add', 'new');
  expect(index.lookup(cart + '_new.js')?.version).toBe(42);
  expect(index.snapshot()!.sessionId).toBe(first);
  expect(index.lookup(cart + '_add.js')?.version ?? 0).toBe(42);
  expect(index.snapshot()!.rows.find((row) => row.symbol === 'add')?.version).toBe(42);
  expect(index.lookup(checkout + '_pay.js')?.version ?? 0).toBe(0);
  index.close();
  index.connect('/app', vi.fn());
  expect(index.snapshot()!.sessionId).not.toBe(first);
  expect(index.lookup(cart + '_add.js')?.version ?? 0).toBe(0);
  index.close();
});

test('only accepts segments emitted by the current client transform', async () => {
  const index = createQrlSegments();
  let collect!: (id: string, segment: Parameters<typeof index.collect>[1], context: object) => void;
  const optimizer = {
    name: 'vite-plugin-qwik',
    api: { onSegment: (callback: typeof collect) => (collect = callback) },
  };
  const config = { root: '/app', plugins: [optimizer] };
  if (typeof index.plugin.configureServer !== 'function') {
    throw new Error('Missing dev server setup');
  }
  Reflect.apply(index.plugin.configureServer, {}, [{ config }]);
  const old = { environment: { name: 'client' } };
  const current = { environment: { name: 'client' } };
  const ssr = { environment: { name: 'ssr' } };
  const deps = [cart + '_shared.js'];
  const emit = (name: string, context: object) =>
    collect(
      cart,
      { name, canonicalFilename: 'cart.tsx_shared', extension: 'js', ctxName: '$' },
      context
    );
  index.begin(cart, old);
  index.invalidate(cart, 12);
  index.begin(cart, current);
  emit('new', current);
  await Promise.resolve();
  emit('late', old);
  emit('server', ssr);
  index.finish(cart, deps, old);
  expect(index.snapshot()?.rows).toEqual([]);
  index.finish(cart, deps, current);
  expect(index.snapshot()?.rows.map((row) => row.symbol)).toEqual(['new']);
  index.close();
});

test('shows sibling components in the graph without a workspace manifest', () => {
  const index = createQrlSegments();
  index.connect('/workspace/app', vi.fn());
  const source = '/workspace/packages/ui/src/button.tsx';
  const symbol = 'Button_component_abc';
  const chunk = source + '_' + symbol + '.js';
  index.invalidate(source, 42);
  index.begin(source);
  index.collect(source, {
    name: symbol,
    canonicalFilename: 'button.tsx_' + symbol,
    extension: 'js',
    ctxName: 'component$',
  });
  index.finish(source, [chunk]);
  expect(index.snapshot()?.rows).toMatchObject([
    { source: '../packages/ui/src/button.tsx', symbol, version: 42 },
  ]);

  const sibling = index.snapshot()!.rows[0];
  const log = createModuleTimings('https://app.test', '/shop/', () => 0);
  for (const path of [
    chunk,
    '@fs' + chunk,
    '@fs' + chunk.replace('/ui/', '/other/'),
    '@fs' + chunk.replace('/ui/', '/node_modules/'),
  ]) {
    log.add({
      name: 'https://app.test/shop/' + path.replace(/^\//, '') + '?t=43',
      initiatorType: 'script',
      startTime: 1,
      responseEnd: 9,
    } as PerformanceResourceTiming);
  }
  const history = createHistoryIndex([]);
  history.update([], log.entries);
  history.reconcile([sibling]);
  const view = history.update([], log.entries);
  expect(view.modules.get(sibling.chunk)).toHaveLength(2);
  expect(view.rows.get(historyKey(sibling))?.download).toBe(16);
  expect(log.entries).toHaveLength(3);
  expect(JSON.stringify([log.entries, sibling])).not.toContain('/workspace/');

  const transform = statisticsPlugin(index).transform;
  if (typeof transform !== 'function') {
    throw new Error('missing transform');
  }
  const client = Reflect.apply(transform, { environment: { name: 'client' } }, [
    'export const Button_component_abc = () => null;',
    chunk,
  ]);
  const ssrCode = 'q_Button_component_abc.s(Button_component_abc);';
  const ssrContext = { environment: { name: 'ssr' } };
  const server = Reflect.apply(transform, ssrContext, [ssrCode, source]);
  expect(client.code).toContain('"../packages/ui/src/button.tsx_Button_component_abc.js"');
  expect(server.code).toContain('"../packages/ui/src/button.tsx", 42)');
  for (const excluded of [
    '/workspace/shared/server/button.tsx',
    '/other/packages/ui/src/nested/server/button.tsx',
    '/workspace/not-app/node_modules/ui/src/button.tsx',
    '/workspace/packages/ui/src/server/button.tsx',
    '/workspace/packages/ui/src/button.server.tsx',
  ]) {
    expect(Reflect.apply(transform, ssrContext, [ssrCode, excluded])).toBeNull();
  }
  index.close();
});
