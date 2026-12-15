import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path, { resolve } from 'node:path';
import { assert, describe, expect, test, vi } from 'vitest';
import { normalizePath } from '../../../qwik/src/testing/util';
import type { QwikManifest } from '../types';
import {
  ExperimentalFeatures,
  QWIK_PRELOADER_ID,
  createQwikPlugin,
  mightContainDecorators,
} from './plugin';
import { isServerOnlyModule } from './server-only-modules';
import { qwikVite } from './vite';
import type { ResolvedId } from 'rolldown';

const cwd = process.cwd();

test('types', () => () => {
  qwikVite({ csr: true });
  qwikVite({ csr: false, ssr: {} });
});

test('defaults', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions();
  assert.deepEqual(opts.target, 'client');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(opts.entryStrategy, { type: 'segment' });
  assert.deepEqual(opts.debug, false);
  assert.deepEqual(opts.rootDir, normalizePath(cwd));
  assert.deepEqual(opts.tsconfigFileNames, ['./tsconfig.json']);
  assert.deepEqual((opts.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'root')),
  ]);
  assert.deepEqual(opts.outDir, normalizePath(resolve(cwd, 'dist')));
  assert.deepEqual(opts.manifestInput, null);
  assert.deepEqual(opts.manifestOutput, null);
  assert.deepEqual(opts.srcDir, normalizePath(resolve(cwd, 'src')));
});

test('emits the client loader and preloader runtime entries once', async () => {
  const plugin = await mockPlugin();
  await plugin.normalizeOptions({ target: 'client' });

  const emittedIds: string[] = [];
  const context = {
    resolve: async (id: string) => ({ id: `/resolved/${id}` }),
    emitFile: (file: { id?: string }) => {
      emittedIds.push(file.id!);
      return `ref-${emittedIds.length}`;
    },
  } as any;

  await plugin.buildStart(context);
  expect(emittedIds).toEqual([
    '/resolved/@qwik.dev/core/qwikloader.js',
    `/resolved/${QWIK_PRELOADER_ID}`,
  ]);

  await plugin.resolveId(context, QWIK_PRELOADER_ID);
  expect(emittedIds).toHaveLength(2);
});

test('defaults (buildMode: production)', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({ buildMode: 'production' });
  assert.deepEqual(opts.target, 'client');
  assert.deepEqual(opts.buildMode, 'production');
  assert.deepEqual(opts.entryStrategy, { type: 'smart' });
  assert.deepEqual(opts.resolveQwikBuild, true);
  assert.deepEqual(opts.debug, false);
  assert.deepEqual(opts.rootDir, normalizePath(cwd));
  assert.deepEqual(opts.tsconfigFileNames, ['./tsconfig.json']);
  assert.deepEqual((opts.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'root')),
  ]);
  assert.deepEqual(opts.outDir, normalizePath(resolve(cwd, 'dist')));
  assert.deepEqual(opts.manifestInput, null);
  assert.deepEqual(opts.manifestOutput, null);
  assert.deepEqual(opts.srcDir, normalizePath(resolve(cwd, 'src')));
  assert.deepEqual(opts.entryStrategy, { type: 'smart' });
});

test('defaults (target: ssr)', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({ target: 'ssr' });
  assert.deepEqual(opts.target, 'ssr');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(opts.entryStrategy, { type: 'hoist' });
  assert.deepEqual(opts.resolveQwikBuild, true);
  assert.deepEqual(opts.debug, false);
  assert.deepEqual(opts.rootDir, normalizePath(cwd));
  assert.deepEqual(opts.tsconfigFileNames, ['./tsconfig.json']);
  assert.deepEqual((opts.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'entry.ssr')),
  ]);
  assert.deepEqual(opts.outDir, normalizePath(resolve(cwd, 'server')));
  assert.deepEqual(opts.manifestInput, null);
  assert.deepEqual(opts.manifestOutput, null);
  assert.deepEqual(opts.srcDir, normalizePath(resolve(cwd, 'src')));
});

test('defaults (buildMode: production, target: ssr)', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({ buildMode: 'production', target: 'ssr' });
  assert.deepEqual(opts.target, 'ssr');
  assert.deepEqual(opts.buildMode, 'production');
  assert.deepEqual(opts.entryStrategy, { type: 'hoist' });
  assert.deepEqual(opts.resolveQwikBuild, true);
  assert.deepEqual(opts.debug, false);
  assert.deepEqual(opts.rootDir, normalizePath(cwd));
  assert.deepEqual(opts.tsconfigFileNames, ['./tsconfig.json']);
  assert.deepEqual((opts.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'entry.ssr')),
  ]);
  assert.deepEqual(opts.outDir, normalizePath(resolve(cwd, 'server')));
  assert.deepEqual(opts.manifestInput, null);
  assert.deepEqual(opts.manifestOutput, null);
  assert.deepEqual(opts.srcDir, normalizePath(resolve(cwd, 'src')));
});

test('debug true', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({ debug: true });
  assert.deepEqual(opts.debug, true);
});

test('csr', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({ csr: true });
  assert.deepEqual(opts.outDir, normalizePath(resolve(cwd, 'dist')));
});

test('override entryStrategy', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({
    entryStrategy: { type: 'single' },
    buildMode: 'production',
  });
  assert.deepEqual(opts.entryStrategy.type, 'single');
});

test.each([
  { removed: 'component', replacement: 'smart' },
  { removed: 'hook', replacement: 'segment' },
])('rejects the removed $removed entry strategy and names $replacement', async (strategy) => {
  const plugin = await mockPlugin();
  await expect(
    plugin.normalizeOptions({ entryStrategy: { type: strategy.removed } as any })
  ).rejects.toThrow(
    `The "${strategy.removed}" entry strategy was removed. Use "${strategy.replacement}" instead.`
  );
});

test('entryStrategy, smart', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({
    entryStrategy: { type: 'smart' },
  });
  assert.deepEqual(opts.entryStrategy.type, 'smart');
});

test.each([
  { tsOptimizer: false, compiled: false },
  { tsOptimizer: true, compiled: false },
  { tsOptimizer: false, compiled: true },
  { tsOptimizer: true, compiled: true },
])(
  'smart preserves optimizer entries and SSR stripping inside custom hooks ($tsOptimizer, compiled: $compiled)',
  async ({ tsOptimizer, compiled }) => {
    const hooks = compiled
      ? `useTaskQrl(inlinedQrl(() => { const [value] = useLexicalScope(); console.log('shared-task', value); }, 's_task', [value]));
         useVisibleTaskQrl(inlinedQrl(() => { const [value] = useLexicalScope(); clientFeature(value); }, 's_visible', [value]));
         useClientFeatureQrl(inlinedQrl(() => { const [value] = useLexicalScope(); clientFeature(value); }, 's_client', [value]));`
      : `useTask$(() => console.log('shared-task', value));
         visible(() => clientFeature(value));
         useClientFeature$(() => clientFeature(value));`;
    const source = `import { $, component$, inlinedQrl, useLexicalScope, useTaskQrl, useVisibleTaskQrl, useTask$, useVisibleTask$ as visible } from '@qwik.dev/core';
    import { clientFeature } from './client-feature';
    import { useClientFeature$, useClientFeatureQrl } from './custom-client-hook';
    function useCustomHook(value) {
      ${hooks}
    }
    export const App = component$(() => {
      const value = 1;
      useCustomHook(value);
      const read = $(() => console.log('shared-callback', value));
      read();
      return <button onClick$={() => clientFeature(value)}>run</button>;
    });`;
    const transform = async (target: 'client' | 'ssr') => {
      const plugin = await mockPlugin(process.platform, true, tsOptimizer);
      await plugin.normalizeOptions({
        rootDir: '/root',
        srcDir: '/root/src',
        target,
        buildMode: 'production',
        entryStrategy: { type: 'smart' },
      });
      const result = await plugin.transform(
        {
          addWatchFile() {},
          emitFile() {},
          async resolve() {
            return null;
          },
        } as any,
        source,
        '/root/src/example.tsx'
      );
      const segments = await Promise.all(
        result!.meta!.qwikdeps.map(async (id: string) => {
          const output = (await plugin.load({} as any, id)) as {
            code: string;
            meta: { segment: any };
          };
          return { code: output.code, segment: output.meta.segment };
        })
      );
      return {
        segments,
        code: [result!.code, ...segments.map((output) => output.code)].join('\n'),
      };
    };
    const { segments: client } = await transform('client');
    const server = await transform('ssr');
    const visible = client.find(({ segment }) => segment.ctxName === 'useVisibleTask$')!;
    const task = client.find(({ segment }) => segment.ctxName === 'useTask$')!;
    const callback = client.find(({ segment }) => segment.ctxName === '$')!;
    expect(visible.segment.entry).toBe(task.segment.entry);
    expect(visible.code).toContain('clientFeature(');
    expect(
      client.find(({ segment }) => segment.ctxName === 'useClientFeature$')!.segment.entry
    ).toBe(task.segment.entry);
    expect(task.segment.entry).toBe('example.tsx_entry_useCustomHook');
    expect(callback.segment.entry).toBe('example.tsx_entry_App');
    expect(client.find(({ segment }) => segment.ctxName === 'component$')!.segment.entry).toBe(
      'example.tsx_render_App'
    );
    expect(client.find(({ segment }) => segment.ctxKind === 'eventHandler')!.segment.entry).toBe(
      callback.segment.entry
    );
    expect(server.code).toContain('shared-task');
    expect(server.code).toContain('shared-callback');
    if (compiled) {
      expect(server.code).toContain('_noopQrl("s_visible")');
    } else {
      expect(server.code).not.toContain('clientFeature(value)');
    }
  }
);

test('entryStrategy, segment no forceFullBuild', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({ entryStrategy: { type: 'segment' } });
  assert.deepEqual(opts.entryStrategy.type, 'segment');
});

test('entryStrategy, segment and srcInputs', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({
    entryStrategy: { type: 'segment' },
  });
  assert.deepEqual(opts.entryStrategy.type, 'segment');
});

test('rootDir, abs path', async () => {
  const plugin = await mockPlugin();
  const customRoot = normalizePath(resolve(cwd, 'abs-path'));
  const opts = await plugin.normalizeOptions({ rootDir: customRoot });
  assert.deepEqual(opts.rootDir, customRoot);
});

test('rootDir, rel path', async () => {
  const plugin = await mockPlugin();
  const customRoot = 'rel-path';
  const opts = await plugin.normalizeOptions({ rootDir: customRoot });
  assert.deepEqual(opts.rootDir, normalizePath(resolve(cwd, customRoot)));
});

describe.each(['client', 'ssr'] as const)('default input (%s)', (target) => {
  const entry = target === 'ssr' ? 'entry.ssr' : 'root';

  test.each(['.', 'custom-src', resolve(cwd, 'absolute-src')])('srcDir: %s', async (srcDir) => {
    const plugin = await mockPlugin();
    const opts = await plugin.normalizeOptions({ target, srcDir });
    expect(opts.input).toEqual([normalizePath(resolve(cwd, srcDir, entry))]);
  });

  test('retains srcDir across normalization calls', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({ target: 'lib', srcDir: 'custom-src' });
    const opts = await plugin.normalizeOptions({ target });
    expect(opts.input).toEqual([normalizePath(resolve(cwd, 'custom-src', entry))]);
  });

  test('preserves explicit input', async () => {
    const plugin = await mockPlugin();
    const opts = await plugin.normalizeOptions({ target, srcDir: '.', input: 'custom-entry.tsx' });
    expect(opts.input).toBeUndefined();
    expect(plugin.getOptions().input).toEqual(['custom-entry.tsx']);
  });
});

test('tsconfigFileNames', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({
    tsconfigFileNames: ['./tsconfig.json', './tsconfig.app.json'],
  });
  assert.deepEqual(opts.tsconfigFileNames, ['./tsconfig.json', './tsconfig.app.json']);
});

test('tsconfigFileNames, empty array fallback to default', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({
    tsconfigFileNames: [],
  });
  assert.deepEqual(opts.tsconfigFileNames, ['./tsconfig.json']);
});

test('input string', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({ input: 'src/cmps/main.tsx' });
  // we don't provide input so that we don't override the vite input
  assert.deepEqual(opts.input, undefined);
});

test('input array', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({
    input: ['src/cmps/a.tsx', 'src/cmps/b.tsx'],
  });
  // we don't provide input so that we don't override the vite input
  assert.deepEqual(opts.input, undefined);
});

test('outDir', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({ outDir: 'out' });
  assert.deepEqual(opts.outDir, normalizePath(resolve(cwd, 'out')));
});

test('manifestOutput', async () => {
  const plugin = await mockPlugin();
  const manifestOutput = () => {};
  const opts = await plugin.normalizeOptions({ manifestOutput });
  assert.deepEqual(opts.manifestOutput, manifestOutput);
});

test('manifestInput', async () => {
  const plugin = await mockPlugin();
  const manifestInput: QwikManifest = {
    manifestHash: '',
    mapping: {},
    symbols: {},
    bundles: {},
    version: '1',
  };
  const opts = await plugin.normalizeOptions({ manifestInput });
  assert.deepEqual(opts.manifestInput, manifestInput);
});

test('resolveQwikBuild true', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({ resolveQwikBuild: true });
  assert.deepEqual(opts.resolveQwikBuild, true);
});

test('resolveQwikBuild false', async () => {
  const plugin = await mockPlugin();
  const opts = await plugin.normalizeOptions({ resolveQwikBuild: false });
  assert.deepEqual(opts.resolveQwikBuild, false);
});

test('experimental[]', async () => {
  const plugin = await mockPlugin();
  const flag = Object.values(ExperimentalFeatures)[0];
  if (!flag) {
    // we can't test this without a flag
    return;
  }
  const opts = await plugin.normalizeOptions({ experimental: [flag] });
  assert.deepEqual(opts.experimental, { [flag]: true } as any);
});

describe('server-only module detection', () => {
  test('detects absolute and root-relative src/server module paths', () => {
    const opts = {
      rootDir: '/repo/app',
      srcDir: '/repo/app/src',
    };

    expect(isServerOnlyModule('/repo/app/src/server/db.ts', opts)).toBe(true);
    expect(isServerOnlyModule('/src/server/db.ts', opts)).toBe(true);
    expect(isServerOnlyModule('/repo/app/src/routes/admin/server/session.ts', opts)).toBe(true);
    expect(isServerOnlyModule('/src/server-functions.ts', opts)).toBe(false);
    expect(isServerOnlyModule('@qwik.dev/core/server', opts)).toBe(false);
  });

  test('does not rewrite unrelated posix absolute paths as root-relative dev urls', () => {
    expect(
      isServerOnlyModule('/other/app/src/server/db.ts', {
        rootDir: '/repo/app',
        srcDir: '/repo/app/src',
      })
    ).toBe(false);
  });

  test('detects windows src/server module paths', () => {
    expect(
      isServerOnlyModule('C:\\repo\\app\\src\\server\\db.ts', {
        rootDir: 'C:\\repo\\app',
        srcDir: 'C:\\repo\\app\\src',
      })
    ).toBe(true);
  });
});

describe('resolveId', () => {
  test('qrls', async () => {
    const plugin = await mockPlugin();
    expect(await plugin.resolveId({} as any, 'foo', undefined)).toBeFalsy();
    const ctx = { resolve: async () => ({ id: 'Yey' }) } as any;
    await expect(
      plugin.resolveId(
        ctx,
        '/root/src/routes/layout.tsx_layout_component_usetask_1_7xk04rim0vu.js',
        undefined
      )
    ).resolves.toHaveProperty(
      'id',
      '/root/src/routes/layout.tsx_layout_component_usetask_1_7xk04rim0vu.js'
    );
    expect(
      await plugin.resolveId(ctx, '/root/src/routes/layout.tsx_s_7xk04rim0vu.js', undefined)
    ).toHaveProperty('id', '/root/src/routes/layout.tsx_s_7xk04rim0vu.js');
    expect(await plugin.resolveId({} as any, './foo', '/root/src/routes/layout.tsx')).toBeFalsy();
    expect(
      (
        (await plugin.resolveId(
          ctx,
          './layout.tsx_layout_component_usetask_1_7xk04rim0vu.js',
          '/root/src/routes/layout.tsx'
        )) as ResolvedId
      ).id
    ).toContain('/root/src/routes/layout.tsx_layout_component_usetask_1_7xk04rim0vu.js');
    // this uses the already populated id we created above
    expect(
      await plugin.resolveId(
        {
          resolve: (id: string, importer: string) => {
            expect(id).toContain(
              process.platform === 'win32' ? '\\root\\src\\routes\\foo' : '/root/src/routes/foo'
            );
            expect(importer).toBe('Yey');
            return { id: 'hi' };
          },
        } as any,
        './foo',
        '/root/src/routes/layout.tsx_layout_component_usetask_1_7xk04rim0vu.js'
      )
    ).toEqual({ id: 'hi' });
  });
  test('win32', async () => {
    const plugin = await mockPlugin('win32');
    expect(
      await plugin.resolveId(
        {
          resolve: async () => ({
            id: 'Yey',
          }),
        } as any,
        'C:\\src\\routes\\layout.tsx_s_7xk04rim0vu.js',
        undefined
      )
    ).toHaveProperty('id', 'C:/src/routes/layout.tsx_s_7xk04rim0vu.js');
  });
  test('libs', async () => {
    const plugin = await mockPlugin();
    expect(await plugin.resolveId({} as any, '@qwik.dev/core/build', undefined)).toHaveProperty(
      'id',
      '@qwik.dev/core/build'
    );
    expect(await plugin.resolveId({} as any, '/@qwik.dev/core/build', undefined)).toHaveProperty(
      'id',
      '@qwik.dev/core/build'
    );
    expect(
      await plugin.resolveId({} as any, '@qwik-client-manifest', '/foo/bar/core')
    ).toHaveProperty('id', '@qwik-client-manifest');
  });
  test('rejects server-only modules from the client graph', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({
      target: 'client',
      rootDir: cwd,
      srcDir: resolve(cwd, 'src'),
    });
    const srcDir = normalizePath(resolve(cwd, 'src'));
    const importer = `${srcDir}/entry.client.tsx`;

    await expect(plugin.resolveId({} as any, `${srcDir}/db.server.ts`, importer)).rejects.toThrow(
      /Server-only module cannot be imported by client code/
    );
    await expect(
      plugin.resolveId({} as any, `${srcDir}/db.server.ts?raw`, importer)
    ).rejects.toThrow(/Server-only module cannot be imported by client code/);
    await expect(plugin.resolveId({} as any, `${srcDir}/server/db.ts`, importer)).rejects.toThrow(
      /Server-only module cannot be imported by client code/
    );
    await expect(plugin.resolveId({} as any, `/src/server/db.ts`, importer)).rejects.toThrow(
      /Server-only module cannot be imported by client code/
    );
    await expect(
      plugin.resolveId({} as any, `${srcDir}/routes/admin/server/session.ts`, importer)
    ).rejects.toThrow(/Server-only module cannot be imported by client code/);
  });
  test('allows server-only imports stripped by isServer guards in client transforms', async () => {
    const plugin = await mockPlugin(process.platform, true);
    await plugin.normalizeOptions({
      target: 'client',
      rootDir: cwd,
      srcDir: resolve(cwd, 'src'),
    });
    const srcDir = normalizePath(resolve(cwd, 'src'));
    const importer = `${srcDir}/routes/index.ts`;
    const code = `
      import { isServer } from '@qwik.dev/core';

      export const secret = async () => {
        if (isServer) {
          const { readSecret } = await import('../server/db');
          return readSecret();
        }
        return undefined;
      };
    `;
    const ctx = {
      addWatchFile: () => {},
      parse: () => {
        throw new Error('client output still contains the server-only import');
      },
      resolve: async (id: string) => {
        throw new Error(`client output resolved unexpected import ${id}`);
      },
    };

    await expect(plugin.transform(ctx as any, code, importer)).resolves.toMatchObject({
      code: expect.not.stringContaining('../server/db'),
    });
  });
  test('allows non-server-only paths that contain server in the filename', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({
      target: 'client',
      rootDir: cwd,
      srcDir: resolve(cwd, 'src'),
    });
    const srcDir = normalizePath(resolve(cwd, 'src'));

    await expect(
      plugin.resolveId({} as any, `${srcDir}/server-functions.ts`, `${srcDir}/entry.client.tsx`)
    ).resolves.toBeFalsy();
    await expect(
      plugin.resolveId({} as any, '@qwik.dev/core/server', `${srcDir}/entry.client.tsx`)
    ).resolves.toBeFalsy();
  });
  test('allows server-only modules during vite dev dependency scanning', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({
      target: 'client',
      rootDir: cwd,
      srcDir: resolve(cwd, 'src'),
    });
    plugin.configureServer({ moduleGraph: { getModuleById: () => undefined } } as any);
    const srcDir = normalizePath(resolve(cwd, 'src'));

    await expect(
      plugin.resolveId({} as any, `${srcDir}/db.server.ts`, `${srcDir}/routes/index.tsx`, {
        scan: true,
      })
    ).resolves.toBeFalsy();
  });
  test('rejects server-only modules during vite dev resolution outside dependency scanning', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({
      target: 'client',
      rootDir: cwd,
      srcDir: resolve(cwd, 'src'),
    });
    plugin.configureServer({} as any);
    const srcDir = normalizePath(resolve(cwd, 'src'));

    await expect(
      plugin.resolveId({} as any, `${srcDir}/db.server.ts`, `${srcDir}/routes/index.tsx`)
    ).rejects.toThrow(/Server-only module cannot be imported by client code/);
  });
  test('rejects server-only modules during non-dev dependency scanning', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({
      target: 'client',
      rootDir: cwd,
      srcDir: resolve(cwd, 'src'),
    });
    const srcDir = normalizePath(resolve(cwd, 'src'));

    await expect(
      plugin.resolveId({} as any, `${srcDir}/db.server.ts`, `${srcDir}/routes/index.tsx`, {
        scan: true,
      })
    ).rejects.toThrow(/Server-only module cannot be imported by client code/);
  });
  test('allows server-only modules from the ssr graph', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({
      target: 'ssr',
      rootDir: cwd,
      srcDir: resolve(cwd, 'src'),
    });
    const srcDir = normalizePath(resolve(cwd, 'src'));

    await expect(
      plugin.resolveId({} as any, `${srcDir}/db.server.ts`, `${srcDir}/entry.ssr.tsx`)
    ).resolves.toBeFalsy();
    await expect(plugin.load({} as any, `${srcDir}/server/db.ts`)).resolves.toBeFalsy();
    await expect(
      plugin.transform({} as any, 'export const value = 1;', `${srcDir}/db.server.ts_symbol.js`)
    ).resolves.toBeFalsy();
  });
  test('allows server-only modules from vite server environments', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({
      target: 'client',
      rootDir: cwd,
      srcDir: resolve(cwd, 'src'),
    });
    const srcDir = normalizePath(resolve(cwd, 'src'));
    const serverCtx = { environment: { config: { consumer: 'server' } } } as any;

    await expect(
      plugin.resolveId(serverCtx, `${srcDir}/db.server.ts`, `${srcDir}/entry.ssr.tsx`)
    ).resolves.toBeFalsy();
  });
  test('rejects server-only modules from vite client environments during ssr dev mode', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({
      target: 'ssr',
      rootDir: cwd,
      srcDir: resolve(cwd, 'src'),
    });
    plugin.configureServer({ moduleGraph: { getModuleById: () => undefined } } as any);
    const srcDir = normalizePath(resolve(cwd, 'src'));
    const clientCtx = { environment: { config: { consumer: 'client' } } } as any;

    await expect(
      plugin.resolveId(clientCtx, `${srcDir}/db.server.ts`, `${srcDir}/routes/index.tsx`)
    ).rejects.toThrow(/Server-only module cannot be imported by client code/);
  });
  test('allows server-only modules during lib builds', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({
      target: 'lib',
      rootDir: cwd,
      srcDir: resolve(cwd, 'src'),
    });
    const srcDir = normalizePath(resolve(cwd, 'src'));

    await expect(
      plugin.resolveId({} as any, `${srcDir}/db.server.ts`, `${srcDir}/entry.tsx`)
    ).resolves.toBeFalsy();
  });
  test('rejects windows server-only paths from the client graph', async () => {
    const plugin = await mockPlugin('win32');
    await plugin.normalizeOptions({ target: 'client' });

    await expect(
      plugin.resolveId({} as any, 'C:\\project\\src\\db.server.ts', 'C:\\project\\src\\app.tsx')
    ).rejects.toThrow('C:/project/src/db.server.ts');
  });
});

test('transform exposes SSR imports restored after client-only stripping as qwik deps', async () => {
  const plugin = await mockPlugin(process.platform, true);
  await plugin.normalizeOptions({
    target: 'ssr',
    rootDir: '/root',
    srcDir: '/root/src',
  });

  const result = await plugin.transform(
    {
      addWatchFile: () => undefined,
      emitFile: () => undefined,
      parse: parseImportsOnly,
      resolve: async (id: string) => {
        if (id === '@qwik.dev/core' || id === '@qwik.dev/core/jsx-runtime') {
          return { id: `/root/node_modules/${id}/index.mjs` };
        }
        if (id === '@example/server-fn') {
          return { id: '/root/libs/server-fn.ts' };
        }
      },
    } as any,
    `import { component$, useVisibleTask$ } from '@qwik.dev/core';
import { callServer } from '@example/server-fn';

export default component$(() => {
  useVisibleTask$(() => {
    callServer();
  });
  return <span>ready</span>;
});
`,
    '/root/src/routes/index.tsx'
  );

  expect(result?.code).not.toContain('import "@example/server-fn";');
  expect(result?.meta?.qwikdeps).toContain('/root/libs/server-fn.ts');
});

test.each([false, true])(
  'transforms prebuilt libraries without HMR instrumentation (tsOptimizer: %s)',
  async (tsOptimizer) => {
    const plugin = await mockPlugin(process.platform, true, tsOptimizer);
    await plugin.normalizeOptions({ rootDir: '/root' });
    plugin.configureServer({
      hot: {},
      moduleGraph: { getModuleById: () => undefined, invalidateModule: () => undefined },
    } as any);
    const ctx = { addWatchFile: () => undefined, emitFile: () => undefined } as any;
    const transformWithSegments = async (code: string, id: string) => {
      const result = await plugin.transform(ctx, code, id);
      const segments = await Promise.all(
        (result?.meta?.qwikdeps ?? []).map((segmentId: string) => plugin.load({} as any, segmentId))
      );
      return [result?.code, ...segments.map((segment) => (segment as { code: string }).code)].join(
        '\n'
      );
    };

    const app = await transformWithSegments(
      `import { component$ } from '@qwik.dev/core';
export const Cmp = component$(() => null);
`,
      '/root/src/routes/index.tsx'
    );
    const library = await transformWithSegments(
      `import { componentQrl, inlinedQrl } from '@qwik.dev/core';
export const Cmp = componentQrl(inlinedQrl(() => null, 'Cmp_component_abc123'));
`,
      '/root/node_modules/lib/index.qwik.mjs'
    );

    expect(app).toContain('_useHmr');
    expect(library).not.toContain('_useHmr');
  }
);

test('load skips HMR wrapper for worker$ segments', async () => {
  const plugin = await mockPlugin(process.platform, true);
  await plugin.normalizeOptions({ rootDir: '/root' });
  plugin.configureServer({
    hot: {},
    moduleGraph: {
      getModuleById: () => undefined,
      invalidateModule: () => undefined,
    },
  } as any);

  const result = await plugin.transform(
    {
      addWatchFile: () => undefined,
      emitFile: () => undefined,
    } as any,
    `import { worker$ } from '@qwik.dev/core/worker';
export const runInWorker = worker$(() => 'hello');
`,
    '/root/src/routes/index.tsx'
  );

  const deps = result?.meta?.qwikdeps;
  expect(deps).toHaveLength(1);

  const segmentId = deps![0];
  const loaded = await plugin.load({} as any, segmentId);
  expect((loaded as { code: string }).code).not.toContain(
    "document.dispatchEvent(new CustomEvent('qHmr'"
  );
  expect((loaded as { code: string }).code).not.toContain("typeof document !== 'undefined'");
});

test('load preserves worker chunk markers inside event segments', async () => {
  const plugin = await mockPlugin(process.platform, true);
  await plugin.normalizeOptions({ rootDir: '/root' });
  plugin.configureServer({
    hot: {},
    moduleGraph: {
      getModuleById: () => undefined,
      invalidateModule: () => undefined,
    },
  } as any);

  const result = await plugin.transform(
    {
      addWatchFile: () => undefined,
      emitFile: () => undefined,
    } as any,
    `import { component$, useSignal } from '@qwik.dev/core';
import { worker$ } from '@qwik.dev/core/worker';

const incrementInWorker = worker$((count: number) => count + 1);

export default component$(() => {
  const count = useSignal(0);

  return (
    <button
      onClick$={async () => {
        count.value = await incrementInWorker(count.value);
      }}
    >
      Increment
    </button>
  );
});
`,
    '/root/src/routes/index.tsx'
  );

  const deps = result?.meta?.qwikdeps;
  expect(deps?.length).toBeGreaterThan(0);

  const eventSegmentId = deps!.find((dep: any) => dep.includes('_q_e_click_'));
  expect(eventSegmentId).toBeTruthy();

  const loaded = await plugin.load({} as any, eventSegmentId!);
  const code = (loaded as { code: string }).code;
  expect(code).toContain('_qrlWithChunkDEV(');
  const workerQrlSentinel = '"__QWIK' + '_WORKER_QRL__:';
  expect(code.includes(workerQrlSentinel) || code.includes('?worker_file&type=module')).toBe(true);
});

test('load wraps non-worker QRL segment HMR with a runtime document guard', async () => {
  const plugin = await mockPlugin(process.platform, true);
  await plugin.normalizeOptions({ rootDir: '/root' });
  plugin.configureServer({
    hot: {},
    moduleGraph: {
      getModuleById: () => undefined,
      invalidateModule: () => undefined,
    },
  } as any);

  const result = await plugin.transform(
    {
      addWatchFile: () => undefined,
      emitFile: () => undefined,
    } as any,
    `import { component$ } from '@qwik.dev/core';
export default component$(() => <button onClick$={() => 'hello'}>hi</button>);
`,
    '/root/src/routes/index.tsx'
  );

  const deps = result?.meta?.qwikdeps;
  expect(deps?.length).toBeGreaterThan(0);

  const eventSegmentId = deps!.find((dep: any) => dep.includes('_q_e_click_'));
  expect(eventSegmentId).toBeTruthy();

  const loaded = await plugin.load({} as any, eventSegmentId!);
  expect((loaded as { code: string }).code).toContain(
    "if (import.meta.hot && typeof document !== 'undefined')"
  );
});

test('bundler annotations are not mistaken for decorators', () => {
  expect(mightContainDecorators('@Entity()\nclass User {}')).toBe(true);
  expect(mightContainDecorators('const a = (@Inject() b) => b;')).toBe(true);
  expect(mightContainDecorators('export const Each = /* @__PURE__ */ componentQrl(q);')).toBe(
    false
  );
  expect(mightContainDecorators('const f = /* @__NO_SIDE_EFFECTS__ */ () => 1;')).toBe(false);
});

describe('decorators follow tsconfig', () => {
  const decoratedComponent = `import { component$ } from '@qwik.dev/core';
const Entity = (): ClassDecorator => (target) => target;
const Inject = (): ParameterDecorator => () => {};
export default component$(() => {
  @Entity()
  class User {
    greet(@Inject() name: string) {
      return name;
    }
  }
  return <p>{new User().greet('hi')}</p>;
});
`;

  async function loadDecoratedSegment(compilerOptions: Record<string, unknown>) {
    const rootDir = await mkdtemp(path.join(tmpdir(), 'qwik-decorators-'));
    await writeFile(path.join(rootDir, 'tsconfig.json'), JSON.stringify({ compilerOptions }));
    const plugin = await mockPlugin(process.platform, true, true);
    await plugin.normalizeOptions({ rootDir });
    const result = await plugin.transform(
      { addWatchFile: () => undefined, emitFile: () => undefined } as any,
      decoratedComponent,
      path.join(rootDir, 'src/routes/index.tsx')
    );
    const segmentId = result!.meta!.qwikdeps.find((dep: string) => dep.includes('_component_'));
    const loaded = await plugin.load({} as any, segmentId!);
    return (loaded as { code: string }).code;
  }

  test('lowers legacy decorators with experimentalDecorators', async () => {
    const code = await loadDecoratedSegment({ experimentalDecorators: true });
    expect(code).not.toContain('@Entity');
    expect(code).not.toContain('@Inject');
    expect(code).toContain('_decorate(');
  });

  test('transforms prebuilt libraries without importing vite, as in the browser REPL', async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), 'qwik-decorators-'));
    const plugin = await mockPlugin(process.platform, true, true);
    plugin.getSys().dynamicImport = async (id) => {
      throw new Error(`no ${id} in the browser`);
    };
    await plugin.normalizeOptions({ rootDir });
    // The decorator probe imports vite natively, not through sys.dynamicImport.
    vi.doMock('vite', () => {
      throw new Error('no vite in the browser');
    });
    try {
      const result = await plugin.transform(
        { addWatchFile: () => undefined, emitFile: () => undefined } as any,
        `/** @public */
export const greet = () => 'hi';
`,
        path.join(rootDir, 'node_modules/lib/index.qwik.mjs')
      );
      expect(result?.code).toContain('greet');
    } finally {
      vi.doUnmock('vite');
    }
  });

  test('keeps standard decorators without experimentalDecorators', async () => {
    const code = await loadDecoratedSegment({});
    expect(code).toContain('@Entity()');
  });

  test('resolves vite even when the optimizer sys cannot import it', async () => {
    // Strict layouts (pnpm without hoisting, Yarn PnP, Nix) do not install vite
    // next to @qwik.dev/optimizer, so resolving vite through the optimizer's sys
    // fails there. The plugin must resolve vite from its own location instead.
    const rootDir = await mkdtemp(path.join(tmpdir(), 'qwik-decorators-'));
    await writeFile(path.join(rootDir, 'tsconfig.json'), JSON.stringify({ compilerOptions: {} }));
    const plugin = createQwikPlugin({
      tsOptimizer: true,
      sys: {
        cwd: () => process.cwd(),
        env: 'node',
        os: process.platform,
        dynamicImport: async (specifier: string) => {
          if (specifier === 'vite') {
            throw new Error(`Cannot find package 'vite'`);
          }
          return import(specifier);
        },
        strictDynamicImport: async (specifier: string) => import(specifier),
        path: path as any,
      },
    });
    await plugin.init();
    await plugin.normalizeOptions({ rootDir });
    const result = await plugin.transform(
      { addWatchFile: () => undefined, emitFile: () => undefined } as any,
      decoratedComponent,
      path.join(rootDir, 'src/routes/index.tsx')
    );
    const segmentId = result!.meta!.qwikdeps.find((dep: string) => dep.includes('_component_'));
    const loaded = await plugin.load({} as any, segmentId!);
    expect((loaded as { code: string }).code).toContain('@Entity()');
  });
});

test('transform omits sourcemaps for public virtual modules', async () => {
  const plugin = await mockPlugin(process.platform, true);
  await plugin.normalizeOptions({ rootDir: '/root', srcDir: '/root/src' });

  const result = await plugin.transform(
    {
      addWatchFile: () => undefined,
      emitFile: () => undefined,
    } as any,
    `export default p => <svg {...p} viewBox="0 0 1 1" />;`,
    'virtual:/root/src/components/favicon.svg.qwik.jsx'
  );

  expect(result).toBeTruthy();
  expect(result!.code).toContain('_jsxSplit');
  expect(result!.map).toBeNull();
});

test('isCompiledModule includes QRL segments registered by transform', async () => {
  const root = normalizePath(resolve(cwd, 'compiled-test'));
  const plugin = await mockPlugin(process.platform, true);
  await plugin.normalizeOptions({ rootDir: root });
  const result = await plugin.transform(
    { addWatchFile: () => undefined, emitFile: () => undefined } as any,
    `import { $ } from '@qwik.dev/core';
export const greet = $(() => 'hello');
`,
    `${root}/src/greet.ts`
  );
  const segmentId: string = result!.meta!.qwikdeps![0];

  expect(segmentId).toMatch(/greet\.ts_.*\.js$/);
  expect(plugin.isCompiledModule(segmentId)).toBe(true);
});

test('load bootstraps a cold QRL segment whose parent is not in the module graph', async () => {
  // Absolute, pre-normalized paths so parentId matches the optimizer's segment
  // keys on every platform (including Windows drive letters).
  const root = normalizePath(resolve(cwd, 'cold-test'));
  const parentId = `${root}/src/cold.tsx`;
  const code = `import { component$ } from '@qwik.dev/core';
export const Cold = component$(() => <div>hi</div>);
`;
  const transformCtx = {
    addWatchFile: () => undefined,
    emitFile: () => undefined,
  } as any;

  // Discover the real segment id the optimizer produces for this parent.
  const discovery = await mockPlugin(process.platform, true);
  await discovery.normalizeOptions({ rootDir: root });
  discovery.configureServer({
    hot: {},
    moduleGraph: { getModuleById: () => undefined, invalidateModule: () => undefined },
  } as any);
  const discovered = await discovery.transform(transformCtx, code, parentId);
  const segmentId: string = discovered!.meta!.qwikdeps![0];
  expect(segmentId).toContain('cold.tsx_');

  // Fresh plugin whose module graph never loaded the parent — the split
  // server/browser SSR case (SSR rendered in a different vite server).
  const plugin = await mockPlugin(process.platform, true);
  await plugin.normalizeOptions({ rootDir: root });
  const transformRequested: string[] = [];
  plugin.configureServer({
    hot: {},
    moduleGraph: { getModuleById: () => undefined, invalidateModule: () => undefined },
    // vite would transform the requested parent, populating the plugin's outputs
    transformRequest: async (reqId: string) => {
      transformRequested.push(reqId);
      await plugin.transform(transformCtx, code, parentId);
      return null;
    },
  } as any);

  // A browser fetch of the segment: resolveId records segment -> parent, no transform.
  await plugin.resolveId(
    { resolve: async () => ({ id: parentId }) } as any,
    segmentId,
    `${root}/index.html`
  );

  // Cold load must bootstrap the never-loaded parent by id and resolve the segment,
  // instead of erroring with "module does not exist in the build graph".
  const loaded = await plugin.load({} as any, segmentId);

  expect(transformRequested).toContain(parentId);
  expect((loaded as { code: string })?.code).toBeTypeOf('string');
});

async function mockPlugin(os = process.platform, useRealOptimizer = false, tsOptimizer = false) {
  const plugin = createQwikPlugin({
    tsOptimizer,
    sys: {
      cwd: () => process.cwd(),
      env: 'node',
      os,
      dynamicImport: async (path) => import(path),
      strictDynamicImport: async (path) => import(path),
      path: path as any,
    },
    ...(useRealOptimizer ? {} : { binding: { mockBinding: true } }),
  });
  await plugin.init();
  return plugin;
}

function parseImportsOnly(code: string) {
  const body = Array.from(
    code.matchAll(/(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)
  ).map(([, value]) => ({
    type: 'ImportDeclaration',
    importKind: 'value',
    source: { value },
  }));
  return { type: 'Program', body };
}

describe('transform: globalThis.__QWIK_MANIFEST__ replacement', () => {
  const sampleManifest: QwikManifest = {
    manifestHash: 'abc123',
    mapping: { symbol_abc: 'chunk.js' },
    symbols: {},
    bundles: {},
    version: '1',
  };

  test('replaces !globalThis.__QWIK_MANIFEST__ with false when no manifest is available', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({ target: 'ssr', buildMode: 'development' });

    const code = `if (!globalThis.__QWIK_MANIFEST__) { throw new Error('no manifest'); }`;
    const result = await plugin.transform({} as any, code, '/root/src/server.js');

    expect(result).toBeTruthy();
    expect(result!.code).toContain('false');
    expect(result!.code).not.toContain('!globalThis.__QWIK_MANIFEST__');
  });

  test('replaces globalThis.__QWIK_MANIFEST__ with manifest JSON when manifest is available', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({
      target: 'ssr',
      buildMode: 'development',
      manifestInput: sampleManifest,
    });

    const code = `const m = globalThis.__QWIK_MANIFEST__;`;
    const result = await plugin.transform({} as any, code, '/root/src/server.js');

    expect(result).toBeTruthy();
    expect(result!.code).not.toContain('globalThis.__QWIK_MANIFEST__');
    expect(result!.code).toContain('"manifestHash":"abc123"');
  });

  test("embeds the client build's bundle graph in the server bundle", async () => {
    const client = await mockPlugin();
    await client.normalizeOptions({ target: 'client', buildMode: 'production' });
    const assets = new Map<string, string>();
    const ctx = {
      resolve: async (id: string) => ({ id: `/resolved/${id}` }),
      emitFile: (file: { id?: string; name?: string; fileName?: string; source: string }) => {
        const fileName = file.fileName || `build/${file.name || file.id}`;
        assets.set(fileName, file.source);
        return fileName;
      },
      getFileName: (ref: string) => ref,
      getModuleInfo: () => null,
      meta: { rollupVersion: '' },
    };
    const chunk = (name: string, imports: string[]) => ({
      type: 'chunk',
      fileName: `build/${name}.js`,
      name,
      code: '',
      exports: [],
      imports,
      dynamicImports: [],
      moduleIds: [],
      modules: {},
      isEntry: false,
      isDynamicEntry: false,
    });
    const bundle = {
      'build/app.js': chunk('app', ['build/dep.js']),
      'build/dep.js': chunk('dep', []),
    };
    await client.buildStart(ctx as any);
    await client.generateManifest(ctx as any, bundle as any);
    const clientManifest = JSON.parse(assets.get('q-manifest.json')!) as QwikManifest;
    const bundleGraph = JSON.parse(assets.get(clientManifest.bundleGraphAsset!)!);

    const server = await mockPlugin();
    await server.normalizeOptions({
      target: 'ssr',
      buildMode: 'production',
      manifestInput: clientManifest,
    });
    const result = await server.transform(
      {} as any,
      `export default globalThis.__QWIK_MANIFEST__;`,
      '/root/src/server.js'
    );
    const serverManifest = JSON.parse(result!.code.replace(/^export default |;\s*$/g, ''));

    expect(bundleGraph).not.toEqual([]);
    expect(serverManifest.bundleGraph).toEqual(bundleGraph);
  });

  describe('bundle graph slices', () => {
    const ROUTES = {
      'about/': { dynamicImports: ['about.js'] },
      Layout: { dynamicImports: ['layout.js'] },
    };

    const buildClient = async (
      enableSlices: boolean,
      routes: Record<string, { imports?: string[]; dynamicImports?: string[] }> = ROUTES
    ) => {
      const client = await mockPlugin();
      await client.normalizeOptions({ target: 'client', buildMode: 'production' });
      if (enableSlices) {
        client.enableBundleGraphSlices();
      }
      const assets = new Map<string, string>();
      const ctx = {
        resolve: async (id: string) => ({ id: `/resolved/${id}` }),
        emitFile: (file: { name?: string; fileName?: string; source: string }) => {
          const fileName = file.fileName || `assets/${file.name}`;
          assets.set(fileName, file.source);
          return fileName;
        },
        getFileName: (ref: string) => ref,
        getModuleInfo: () => null,
        meta: { rollupVersion: '' },
      };
      const chunk = (name: string, isEntry = false, facadeModuleId: string | null = null) => ({
        type: 'chunk',
        fileName: `build/${name}.js`,
        name,
        facadeModuleId,
        code: '',
        exports: [],
        imports: [],
        dynamicImports: [],
        moduleIds: [],
        modules: {},
        isEntry,
        isDynamicEntry: false,
      });
      const bundle = {
        'build/root.js': chunk('root', true, resolve(process.cwd(), 'src/root.tsx')),
        // Rollup also marks the segment chunks the optimizer emits as entries
        'build/segment.js': chunk(
          'segment',
          true,
          resolve(process.cwd(), 'src/app.tsx_App_component_abc123.js')
        ),
        'build/about.js': chunk('about'),
        'build/layout.js': chunk('layout'),
      };
      await client.buildStart(ctx as any);
      await client.generateManifest(ctx as any, bundle as any, new Set([() => routes]));
      const manifest = JSON.parse(assets.get('q-manifest.json')!) as QwikManifest;
      const sliceOf = (key: string) => {
        const fileName = manifest.bundleGraphSlices!.files[key];
        return fileName && JSON.parse(assets.get(fileName)!);
      };
      return { assets, manifest, sliceOf };
    };

    test("starts the base slice from the build's input only: root.js is a base root, and a segment chunk Rollup also marks as an entry isn't", async () => {
      const { manifest } = await buildClient(true);

      expect(manifest.bundleGraphSlices?.baseRoots).toEqual(['root.js']);
    });

    test('emits the one graph and no slices when no plugin turns them on: a build without the router gives bundle-graph.json alone', async () => {
      const { assets, manifest } = await buildClient(false);

      expect(manifest.bundleGraphSlices).toBeUndefined();
      expect([...assets.keys()].filter((name) => name.endsWith('.json')).sort()).toEqual([
        'assets/bundle-graph.json',
        'q-manifest.json',
      ]);
    });

    test("emits a base slice and one slice per route and layout, and lists them in the manifest: 'about/' and 'Layout' give three files in assets/bundle-graph/", async () => {
      const { assets, manifest, sliceOf } = await buildClient(true);
      const { base, files } = manifest.bundleGraphSlices!;

      expect(Object.keys(files).sort()).toEqual(['Layout', 'about/']);
      expect([...assets.keys()].filter((name) => name.includes('/bundle-graph/')).sort()).toEqual(
        [base, files['about/'], files.Layout].sort()
      );
      expect(base).toMatch(/^assets\/bundle-graph\/[\w-]+\.json$/);
      expect(sliceOf('about/')).toEqual(['about.js', 'about/', -1, 0]);
    });

    test('names a slice file by its content, so any route path fits a file name: a 200-character Japanese route gets a short name', async () => {
      const longRoute = `docs/${'日本語'.repeat(66)}/`;
      const { manifest, sliceOf } = await buildClient(true, {
        [longRoute]: { dynamicImports: ['about.js'] },
      });

      expect(manifest.bundleGraphSlices!.files[longRoute]).toMatch(
        /^assets\/bundle-graph\/[\w-]{1,20}\.json$/
      );
      expect(sliceOf(longRoute)).toEqual(['about.js', longRoute, -1, 0]);
    });

    test("gives routes that differ only by case their own files: 'About/' and 'about/' don't clash on a case-insensitive filesystem", async () => {
      const { manifest } = await buildClient(true, {
        'About/': { dynamicImports: ['about.js'] },
        'about/': { dynamicImports: ['about.js'] },
      });
      const { files } = manifest.bundleGraphSlices!;

      expect(files['About/'].toLowerCase()).not.toBe(files['about/'].toLowerCase());
    });

    test("changes a slice's URL when only the graph changes: about/ importing layout.js too gets a new file", async () => {
      const before = (await buildClient(true)).manifest.bundleGraphSlices!.files['about/'];
      const after = (
        await buildClient(true, { 'about/': { dynamicImports: ['about.js', 'layout.js'] } })
      ).manifest.bundleGraphSlices!.files['about/'];

      expect(after).not.toBe(before);
    });
  });

  test('generates a fresh sourcemap after manifest replacement', async () => {
    const plugin = await mockPlugin();
    await plugin.normalizeOptions({
      target: 'ssr',
      buildMode: 'development',
      manifestInput: sampleManifest,
    });

    const code = `const m = globalThis.__QWIK_MANIFEST__;`;
    const result = await plugin.transform({} as any, code, '/root/src/server.js');

    expect(result).toBeTruthy();
    expect(result!.map).toBeTruthy();
  });
});
