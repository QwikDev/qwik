import { mkdir, mkdtemp, realpath, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { qwikVite } from '@qwik.dev/core/optimizer';
import { createServer } from 'vite';
import { devtoolsPlugin } from '../devtools';
import { createQrlSegments } from '../qrl-segments';
import { describe, expect, test } from 'vitest';
import { transformModule } from '../../../../../ts-optimizer/src';
import { mkFilePath, mkSourceText } from '../../../../../ts-optimizer/src/optimizer/types/brands';
import { statisticsPlugin } from '../statistics';
import { exportsFunction } from './exportsFunction';
import { shouldTransformStatisticsSource, wrapHoistedComponentSegments } from './sourceTransforms';

function transformClient(
  code: string,
  path: string,
  name: string,
  ctxName: string,
  root = '/repo'
) {
  const index = createQrlSegments();
  index.connect(root);
  const plugin = statisticsPlugin({
    ...index,
    lookup: () => ({
      symbol: name,
      context: ctxName,
      version: 23,
      source: 'test.tsx',
      chunk: path,
    }),
  });
  if (typeof plugin.transform !== 'function') {
    throw new Error('missing hooks');
  }
  const context = { environment: { name: 'client' } };
  return Reflect.apply(plugin.transform, context, [code, path]) as { code: string } | null;
}

test('only treats a named exported function as callable when its binding stays stable', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'qwik-devtools-export-')));
  const file = join(root, 'pay.js');
  try {
    for (const source of [
      'export function pay() {}',
      'export default function pay() {}',
      'function pay() {} export {pay as default};',
    ]) {
      const name = source.includes('default') ? 'default' : 'pay';
      await writeFile(file, source);
      expect(await exportsFunction(file, name)).toBe(true);
      for (const write of [
        'pay = 42;',
        'function later() { pay = 42; }',
        '({pay} = {pay: 42});',
        'for (pay of [42]) {}',
        'eval("pay = 42");',
      ]) {
        await writeFile(file, source + '\n' + write);
        expect(await exportsFunction(file, name), source + write).toBe(false);
      }
    }
    await writeFile(file, 'export const pay = () => 42;');
    expect(await exportsFunction(file, 'pay')).toBe(true);
    await writeFile(file, 'export default function () {}');
    expect(await exportsFunction(file, 'default')).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

describe('sourceTransforms', () => {
  test('preserves existing helper bindings and avoids server-only modules', () => {
    const plain = 'export const click = () => true;';
    const collision = transformClient(
      'const __qwik_wrap__ = 1;' + plain,
      '/repo/src/click.js',
      'click',
      'onClick$'
    );
    expect(collision?.code).toContain('import { __qwik_wrap__ as __qwik_wrap___ }');
    expect(collision?.code).toContain('const __qwik_wrap__ = 1;');
    expect(transformClient(plain, '/repo/src/server/private.js', 'click', 'onClick$')).toBeNull();
    const text = 'export const click = () => "__qwik_wrap__"; // __qwik_wrap__';
    const { code } = transformClient(text, '/repo/src/click.js', 'click', 'onClick$')!;
    expect(code).toContain('__qwik_wrap__(() => "__qwik_wrap__"');
    expect(transformClient(code, '/repo/src/click.js', 'click', 'onClick$')).toBeNull();
  });
  test('times property names, local parameters and nested bindings that resemble helpers', () => {
    for (const expression of [
      '(event) => event.__qwik_wrap__',
      '() => ({ __qwik_wrap__: 1 })',
      '(__qwik_wrap__) => __qwik_wrap__',
      '() => { const __qwik_wrap__ = 2; return __qwik_wrap__; }',
    ]) {
      const result = transformClient(
        'export const click = ' + expression + ';',
        '/repo/src/click.js',
        'click',
        'onClick$'
      );
      expect(result?.code).toContain(expression);
      expect(result?.code).toContain('virtual:qwik-component-proxy');
    }
    const ssr = 'const x = obj.__qwik_wrap_render__; q_Cart_component_abc.s(Cart_component_abc);';
    expect(wrapHoistedComponentSegments(ssr, 'src/cart.tsx').changed).toBe(true);
  });

  test('an optimized cart times renders, hooks, clicks and imported functions but leaves values alone', async () => {
    const parentDir = await realpath(await mkdtemp(join(tmpdir(), 'qwik-devtools-timing-')));
    const root = join(parentDir, 'app');
    await mkdir(root);
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'fixture' }));
    await writeFile(join(root, 'core.ts'), 'export {};');
    await writeFile(join(root, 'blocked.js'), 'export const blocked = () => 42;');
    await writeFile(
      join(parentDir, 'checkout.js'),
      `export const pay = () => 7;
      export default async function refund() { return 42; }
      export const data = { price: 10 };
      export function mutable() {}
      mutable = 42;`
    );
    await writeFile(
      join(root, 'cart.tsx'),
      `import { $, component$, useComputed$ } from '@qwik.dev/core';
      import refund, { pay as charge, data, mutable } from '@shared/checkout';
      import { blocked } from './blocked';
      export const restricted = $(blocked);
      export const click = $(charge);
      export const cancel = $(refund);
      export const value = $(data);
      export const dynamic = $(mutable);
      export const Cart = component$(() => {
        const total=useComputed$(() => 24);
        return <button onClick$={() => total.value}>Cart</button>;
      });`
    );
    const index = createQrlSegments();
    const server = await createServer({
      root,
      configFile: false,
      devtools: false,
      logLevel: 'silent',
      resolve: {
        alias: {
          '@shared/checkout': join(parentDir, 'checkout.js'),
          '@qwik.dev/core': join(root, 'core.ts'),
        },
      },
      plugins: [
        qwikVite({ tsOptimizer: true, csr: true, srcDir: root }),
        devtoolsPlugin({}, index),
        index.plugin,
        statisticsPlugin(index),
      ],
      server: {
        fs: { allow: [parentDir], deny: ['**/blocked.js'] },
        middlewareMode: true,
        ws: false,
        watch: null,
        preTransformRequests: false,
      },
      optimizeDeps: { noDiscovery: true },
    });
    try {
      const { client } = server.environments;
      const parent = await client.transformRequest('/cart.tsx');
      expect(parent?.code).not.toContain('virtual:qwik-component-proxy');
      const { rows } = index.snapshot()!;
      expect(rows.map((row) => row.context).sort()).toEqual([
        '$',
        '$',
        '$',
        '$',
        '$',
        'component$',
        'onClick$',
        'useComputed$',
      ]);
      for (const row of rows) {
        const code = (await client.transformRequest('/' + row.chunk))!.code;
        if (row.symbol.includes('_blocked_')) {
          expect(row.timingUnavailable).toBe(true);
          expect(code).toContain('export { blocked as ');
          continue;
        }
        if (row.symbol.includes('_data_') || row.symbol.includes('_mutable_')) {
          const name = row.symbol.includes('_data_') ? 'data' : 'mutable';
          expect(code).toContain('export { ' + name + ' as ');
          expect(row.timingUnavailable).toBe(true);
          continue;
        }
        expect(row.timingUnavailable).toBeUndefined();
        expect(code).toContain('virtual:qwik-component-proxy');
        expect(code).toContain(JSON.stringify(row.symbol));
        expect(code).not.toContain('__qwik_install_perf_runtime__');
        expect(code).toContain(JSON.stringify(row.chunk));
        expect(code).toContain(JSON.stringify(row.context));
        expect(code.match(/__qwik_wrap(?:_import)?__\(/g)).toHaveLength(1);
      }
    } finally {
      await server.close();
      await rm(parentDir, { recursive: true, force: true });
    }
  });
  test('keeps unresolved imports as live bindings and marks their timing unavailable', async () => {
    const { modules } = transformModule({
      input: [
        {
          path: mkFilePath('cart.tsx'),
          code: mkSourceText(`import { $ } from '@qwik.dev/core';
          import { pay } from './checkout';
          export const click = $(pay);`),
        },
      ],
      srcDir: mkFilePath('/app/src'),
      entryStrategy: { type: 'segment' },
      mode: 'dev',
      isServer: false,
      transpileTs: true,
    });
    const child = modules.find((m) => m.kind === 'segment')!;
    const source = '/app/src/cart.tsx';
    const id = '/app/src/' + child.path;
    const index = createQrlSegments();
    index.connect('/app', () => {});
    try {
      index.invalidate(source, 42);
      index.begin(source);
      index.collect(source, child.segment);
      index.finish(source, [id]);
      const transform = statisticsPlugin(index).transform;
      if (typeof transform !== 'function') {
        throw new Error('missing transform');
      }
      const run = (code: string) =>
        Reflect.apply(transform, { environment: { name: 'client' } }, [code, id]);
      expect(child.code).toContain('export { pay as ');
      const before = index.snapshot()!.revision;
      expect((await run(child.code)).code).toContain(child.code);
      expect(index.snapshot()!.rows[0].timingUnavailable).toBe(true);
      expect((await run(child.code)).code).toContain('import.meta.url');
      expect(index.snapshot()!.revision).toBe(before + 1);
      expect(run(`export const ${child.segment.name} = () => 42;`).code).toContain(
        '__qwik_wrap__('
      );
      expect(index.snapshot()!.rows[0].timingUnavailable).toBeUndefined();
    } finally {
      index.close();
    }
  });

  test('two application exports import one helper and contain no installer text', () => {
    for (const name of ['Cart_component_abc', 'Pay_component_xyz']) {
      const code = 'export const ' + name + ' = () => null;';
      const result = transformClient(
        code,
        '/repo/src/cart.tsx_' + name + '.js',
        name,
        'component$'
      )!;
      expect(result.code).toContain('virtual:qwik-component-proxy');
      expect(result.code).not.toContain('__qwik_install_perf_runtime__');
      expect(result.code).not.toContain('/repo/');
      expect(result.code.split('\n')).toHaveLength(1);
    }
  });

  test('an optimizer-confirmed click is timed once and a plain exported value is untouched', () => {
    const code = 'export const click_hash = () => 1; export const Other_component_foo = 2;';
    const result = transformClient(
      code,
      '/repo/src/item.tsx_click_hash.js?user=private',
      'click_hash',
      'onClick$'
    )!;
    expect(result.code.match(/__qwik_wrap__\(/g)).toHaveLength(1);
    expect(result.code).toContain('"onClick$"');
    expect(result.code).toContain('23');
    expect(result.code).not.toContain('private');
    expect(result.code).toContain('export const Other_component_foo = 2;');
    expect(
      transformClient(code, '/another/click_hash.js', 'click_hash', 'onClick$')?.code
    ).toContain('../another/click_hash.js');
    expect(transformClient(code, '/repo/src/other.js', 'not_here', 'onClick$')).toBeNull();
  });

  test('leaves original componentQrl imports unchanged', () => {
    for (const item of ['componentQrl', 'componentQrl as cqrl', 'type componentQrl']) {
      expect(
        transformClient(
          'import { ' + item + " } from '@qwik.dev/core';",
          '/repo/src/foo.tsx',
          'ignored',
          'component$'
        )
      ).toBeNull();
    }
    expect(
      transformClient(
        "import type { componentQrl } from '@qwik.dev/core';",
        '/repo/src/foo.tsx',
        'ignored',
        'component$'
      )
    ).toBeNull();
  });

  test('skips devtools UI sources to avoid instrumenting the performance panel itself', () => {
    expect(
      shouldTransformStatisticsSource('/repo/packages/devtools/ui/src/features/Performance.tsx')
    ).toBe(false);
    expect(
      shouldTransformStatisticsSource(
        'C:\\repo\\packages\\devtools\\ui\\src\\features\\Performance.tsx'
      )
    ).toBe(false);
    expect(shouldTransformStatisticsSource('/repo/packages/devtools/ui/lib/devtools.js')).toBe(
      false
    );
    expect(
      shouldTransformStatisticsSource('C:\\repo\\packages\\devtools\\ui\\lib\\devtools.js')
    ).toBe(false);
  });

  test('skips node_modules sources with POSIX and Windows paths', () => {
    expect(shouldTransformStatisticsSource('/repo/node_modules/example/index.js')).toBe(false);
    expect(shouldTransformStatisticsSource('C:\\repo\\node_modules\\example\\index.js')).toBe(
      false
    );
  });

  test('skips compiled Qwik framework runtimes but keeps app sources', () => {
    expect(shouldTransformStatisticsSource('/repo/packages/qwik/dist/core.qwik.mjs')).toBe(false);
    expect(shouldTransformStatisticsSource('/repo/packages/qwik-router/lib/index.qwik.mjs')).toBe(
      false
    );
    expect(shouldTransformStatisticsSource('C:\\repo\\packages\\qwik\\dist\\core.qwik.mjs')).toBe(
      false
    );
    expect(shouldTransformStatisticsSource('/repo/packages/docs/src/routes/index.tsx')).toBe(true);
    expect(shouldTransformStatisticsSource('/repo/packages/qwik-demo/dist/app.mjs')).toBe(true);
  });

  test('emits project-relative IDs on Windows', () => {
    const result = transformClient(
      'export const Foo_component_abc = () => null;',
      'C:\\Users\\alice\\src\\entry_component_abc.tsx',
      'Foo_component_abc',
      'component$',
      'C:\\Users\\alice'
    );
    expect(result?.code).toContain('"src/entry_component_abc.tsx"');
    expect(result?.code).not.toContain('alice');
  });

  test('wraps render functions hoisted into their parent module, as SSR builds them', () => {
    const source = `const Foo_component_abc123 = () => null;
q_Foo_component_abc123.s(Foo_component_abc123);
const onClick = () => null;
q_onClick_abc123.s(onClick);
`;

    const result = wrapHoistedComponentSegments(source, 'src/routes/index.tsx');

    expect(result.code).toContain(
      'q_Foo_component_abc123.s(__qwik_wrap_render__(Foo_component_abc123, "Foo_component_abc123", q_Foo_component_abc123, "src/routes/index.tsx", 0));'
    );
    expect(result.code).toContain('q_onClick_abc123.s(onClick);');
    // User source keeps its line numbers for stack traces and breakpoints.
    expect(result.code.split('\n')).toHaveLength(source.split('\n').length);
    expect(result.code.split('\n')[1]).toContain('q_Foo_component_abc123.s(');
  });

  test('wraps the render functions of real SSR optimizer output', () => {
    const { modules } = transformModule({
      input: [
        {
          path: mkFilePath('cmp.tsx'),
          code: mkSourceText(`import { component$, useTask$ } from '@qwik.dev/core';
export const Cmp = component$(() => {
  useTask$(() => {});
  return <p onClick$={() => {}}>hi</p>;
});`),
        },
      ],
      srcDir: mkFilePath('/src'),
      entryStrategy: { type: 'hoist' },
      mode: 'dev',
      isServer: true,
      transpileTs: true,
      transpileJsx: true,
    });
    const parent = modules.find((module) => module.kind === 'parent')!;

    const result = wrapHoistedComponentSegments(parent.code, '/src/cmp.tsx');

    expect(result.code.match(/__qwik_wrap_render__\(/g)).toHaveLength(3);
    expect(result.code).toMatch(/\.s\(__qwik_wrap_render__\(Cmp_component_\w+, /);
  });

  test('wraps hoisted renders even when the file path contains _component_', () => {
    const index = createQrlSegments();
    index.connect('/');
    const transform = statisticsPlugin(index).transform as (
      code: string,
      id: string
    ) => { code: string } | null;
    const source = 'q_Foo_component_abc123.s(Foo_component_abc123);';

    expect(transform(source, '/src/server/private.tsx')).toBeNull();
    expect(transform(source, '/src/private.server.tsx')).toBeNull();
    expect(transform('const __qwik_wrap_render__ = {};' + source, '/src/test.tsx')?.code).toContain(
      '__qwik_wrap_render__ as __qwik_wrap_render___'
    );
    expect(
      transform('const msg = "__qwik_wrap_render__";' + source, '/src/Server/public.tsx')?.code
    ).toContain('__qwik_wrap_render__(Foo_component_abc123');
    expect(transform(source, '/src/date_component_v2.tsx')?.code).toContain(
      '__qwik_wrap_render__(Foo_component_abc123'
    );
  });

  test('leaves modules without hoisted render functions untouched', () => {
    const source = 'const a = 1;\nexport const b = a.s(a);\nqrls[0].s(Foo_component_abc123);';

    expect(wrapHoistedComponentSegments(source, '/src/a.tsx')).toEqual({
      code: source,
      changed: false,
    });
  });

  test('finds lazy component exports from AST nodes and ignores matching strings', () => {
    const source = `
const fixture = "export const Fake_component_abc123 = () => null;";
// export const Comment_component_abc123 = () => null;
export const Real_component_abc123 = () => null;
`;

    const transform = (name: string) =>
      transformClient(source, '/repo/src/cart.tsx_' + name + '.js', name, 'component$');
    expect(transform('Real_component_abc123')?.code).toContain('__qwik_wrap__(');
    expect(transform('Fake_component_abc123')).toBeNull();
    expect(transform('Comment_component_abc123')).toBeNull();
    expect(
      transformClient('export const value = 2;', '/repo/src/value.js', 'value', 'component$')
    ).toMatchObject({ code: expect.stringContaining('export const value = 2;') });
  });

  test('does not re-instrument its own virtual helper', () => {
    expect(
      transformClient(
        'export const helper = () => 1;',
        '/@id/virtual:qwik-component-proxy',
        'helper',
        'component$'
      )
    ).toBeNull();
  });
});

test('tracks edited modules without wrapping non-callable QRL exports', () => {
  for (const value of ['{}', '[1]', 'false', 'new Map()']) {
    const code = transformClient(
      'export const data = ' + value,
      '/repo/src/data.js',
      'data',
      '$'
    )?.code;
    expect(code).toContain('export const data = ' + value);
    expect(code).toContain('__qwik_wrap__(void 0,');
  }
});

test('checks factory results at runtime without calling the factory twice', () => {
  const code = transformClient(
    'export const click = factory();',
    '/repo/src/click.js',
    'click',
    '$'
  )?.code;
  expect(code).toContain('__qwik_wrap__(factory(),');
  expect(code?.match(/factory\(\)/g)).toHaveLength(1);
});
