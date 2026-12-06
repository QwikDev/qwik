import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addRouteLoaderHash,
  clearRouteLoaderHashes,
  findRouteLoaderSourceFiles,
  getServerEntryIds,
  invalidateRouterConfigModules,
  isServerEntryId,
  isRouterSourceFilePath,
  qwikRouter,
  replaceLoaderPlaceholders,
} from './plugin';
import { normalizePath } from '../../utils/fs';
import { getRouterChunkName } from './router-chunk';

describe('qwikRouter plugin', () => {
  describe('defaultLoadersSerializationStrategy', () => {
    it('defaults loader serialization to auto', async () => {
      const plugins = qwikRouter();
      await expect((plugins[0] as any)?.config?.({}, { command: 'build' })).resolves.toMatchObject({
        define: {
          'globalThis.__DEFAULT_LOADERS_SERIALIZATION_STRATEGY__': '"auto"',
        },
      });
    });

    it.each(['always', 'never', 'auto'] as const)(
      'preserves an explicit %s default',
      async (strategy) => {
        const plugins = qwikRouter({ defaultLoadersSerializationStrategy: strategy });

        await expect(
          (plugins[0] as any)?.config?.({}, { command: 'build' })
        ).resolves.toMatchObject({
          define: {
            'globalThis.__DEFAULT_LOADERS_SERIALIZATION_STRATEGY__': JSON.stringify(strategy),
          },
        });
      }
    );
  });

  describe('route loader source discovery', () => {
    it('discovers re-exported and factory source files through the resolver', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'qwik-router-'));
      try {
        const routeDir = join(dir, 'src/routes/[id]');
        const loadersDir = join(dir, 'src/loaders');
        await mkdir(routeDir, { recursive: true });
        await mkdir(loadersDir, { recursive: true });

        const layout = join(routeDir, 'layout.tsx');
        const barrel = join(loadersDir, 'barrel.ts');
        const data = join(loadersDir, 'data.ts');
        const plugin = join(dir, 'src/routes/plugin@auth.ts');
        const auth = join(loadersDir, 'auth.ts');
        await writeFile(layout, `export { useDadJoke } from '~/loaders/barrel';`);
        await writeFile(barrel, `export { useDadJoke } from './data';`);
        await writeFile(data, `export const useDadJoke = 1;`);
        await writeFile(
          plugin,
          `import { QwikAuth$ } from '~/loaders/auth'; export const { useSession } = QwikAuth$<Session>();`
        );
        await writeFile(auth, `export const QwikAuth$ = () => ({ useSession: true });`);

        const ctx = {
          routeTrie: {
            _files: [
              {
                type: 'layout',
                extlessName: 'layout',
                ext: '.tsx',
                dirPath: routeDir,
                dirName: '[id]',
                filePath: layout,
                fileName: 'layout.tsx',
              },
            ],
            children: new Map(),
          },
          serverPlugins: [{ filePath: plugin }],
        } as any;

        const sources = await findRouteLoaderSourceFiles(ctx, async (specifier, importer) => {
          if (specifier.startsWith('~/')) {
            return join(dir, 'src', specifier.slice(2)) + '.ts';
          }
          if (specifier.startsWith('.')) {
            return join(dirname(importer), specifier) + '.ts';
          }
        });

        expect(sources.get(layout)).toEqual([
          barrel.replaceAll(/\\/g, '/'),
          data.replaceAll(/\\/g, '/'),
        ]);
        expect(sources.get(plugin)).toEqual([auth.replaceAll(/\\/g, '/')]);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });

    it('discovers a loader imported and then re-exported, under its own name or another', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'qwik-router-'));
      try {
        const routeDir = join(dir, 'src/routes/target');
        await mkdir(routeDir, { recursive: true });
        const route = join(routeDir, 'index.tsx');
        const data = join(routeDir, 'data.ts');
        const other = join(routeDir, 'other.ts');
        const unrelated = join(routeDir, 'unrelated.ts');
        await writeFile(
          route,
          [
            `import { useData } from './data';`,
            `import { useOther as useOtherLocal } from './other';`,
            `import { helper } from './unrelated';`,
            `const url = 'https://example.com/*not a comment*/';`,
            `const quote = /"/;`,
            `export {`,
            `  /* the page's data, not the } that ends the list */ useData,`,
            `  // under the name the route uses`,
            `  useOtherLocal as useOtherData,`,
            `};`,
            `export default component$(() => <p>{helper}</p>);`,
          ].join('\n')
        );
        await writeFile(data, `export const useData = 1;`);
        await writeFile(other, `export const useOther = 1;`);
        await writeFile(unrelated, `export const helper = 1;`);
        const ctx = {
          routeTrie: {
            _files: [{ type: 'route', filePath: route, fileName: 'index.tsx' }],
            children: new Map(),
          },
          serverPlugins: [],
        } as any;

        const sources = await findRouteLoaderSourceFiles(ctx, async (specifier, importer) =>
          specifier.startsWith('.') ? join(dirname(importer), specifier) + '.ts' : undefined
        );

        expect(sources.get(route)).toEqual([
          data.replaceAll(/\\/g, '/'),
          other.replaceAll(/\\/g, '/'),
        ]);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });

    it("reads an MDX route's ESM: `export … from` and a local re-export, never a code sample", async () => {
      const dir = await mkdtemp(join(tmpdir(), 'qwik-router-'));
      try {
        const routeDir = join(dir, 'src/routes/docs');
        await mkdir(routeDir, { recursive: true });
        const route = join(routeDir, 'index.mdx');
        const data = join(routeDir, 'data.ts');
        const shared = join(routeDir, 'shared.ts');
        const sample = join(routeDir, 'sample.ts');
        await writeFile(
          route,
          [
            `import { useShared } from './shared';`,
            ``,
            `export { useDocs } from './data';`,
            ``,
            `export { /* shared loader */ useShared };`,
            ``,
            `# Docs`,
            ``,
            '```ts',
            `import { useSample } from './sample';`,
            ``,
            `export { useSample };`,
            '```',
            ``,
            `<Note>{props.x}</Note>`,
          ].join('\n')
        );
        await writeFile(data, `export const useDocs = 1;`);
        await writeFile(shared, `export const useShared = 1;`);
        await writeFile(sample, `export const useSample = 1;`);
        const ctx = {
          routeTrie: {
            _files: [{ type: 'route', filePath: route, fileName: 'index.mdx' }],
            children: new Map(),
          },
          serverPlugins: [],
        } as any;

        const sources = await findRouteLoaderSourceFiles(ctx, async (specifier, importer) =>
          specifier.startsWith('.') ? join(dirname(importer), specifier) + '.ts' : undefined
        );

        expect(sources.get(route)).toEqual([
          data.replaceAll(/\\/g, '/'),
          shared.replaceAll(/\\/g, '/'),
        ]);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  });

  describe('config hook', () => {
    it('should include ssr config for legacy vite build --ssr compatibility', async () => {
      const plugins = qwikRouter();
      const config = await (plugins[0] as any)?.config?.({}, { command: 'build' });
      expect(config.ssr.noExternal).toContain('@qwik.dev/router');
      expect(config.ssr.noExternal).toContain('zod');
      expect(config.ssr.external).toContain('node:async_hooks');
    });
  });

  describe('configEnvironment', () => {
    it('should set noExternal and external for server environments', () => {
      const plugins = qwikRouter();
      const hook = (plugins[0] as any).configEnvironment;
      expect(hook).toBeTypeOf('function');

      const result = hook('ssr', { consumer: 'server' }, { command: 'serve', mode: 'development' });
      expect(result.resolve.noExternal).toContain('@qwik.dev/router');
      expect(result.resolve.noExternal).toContain('zod');
      expect(result.resolve.external).toContain('node:async_hooks');
    });

    it('should give an adapter ssg environment the same externalization as ssr', () => {
      const plugins = qwikRouter();
      const hook = (plugins[0] as any).configEnvironment;

      const result = hook('ssg', { consumer: 'server' }, { command: 'build', mode: 'production' });
      expect(result.resolve.noExternal).toContain('@qwik.dev/router');
      expect(result.resolve.noExternal).toContain('zod');
      expect(result.resolve.external).toContain('node:async_hooks');
    });

    it('should return empty config for client environments', () => {
      const plugins = qwikRouter();
      const hook = (plugins[0] as any).configEnvironment;

      const result = hook(
        'client',
        { consumer: 'client' },
        { command: 'serve', mode: 'development' }
      );
      expect(result).toEqual({});
    });
  });

  describe('outputOptions', () => {
    const outputOptions = (consumer: 'client' | 'server', output: object) =>
      (qwikRouter()[0] as any).outputOptions.call(
        { environment: { config: { consumer } } },
        output
      );

    it("adds the router's chunk group to each output of a client build: { dir: 'out-a' } keeps its dir and gains the group", () => {
      expect(outputOptions('client', { dir: 'out-a' })).toEqual({
        dir: 'out-a',
        codeSplitting: {
          groups: [
            expect.objectContaining({
              name: getRouterChunkName,
              priority: Number.MAX_SAFE_INTEGER,
            }),
          ],
        },
      });
    });

    it("leaves a server build's outputs as they are: the hook returns nothing for { dir: 'server' }", () => {
      expect(outputOptions('server', { dir: 'server' })).toBeNull();
    });
  });

  describe('routeLoader$ dev cache', () => {
    it('matches extended-length Windows loader paths', () => {
      const loadersByFile = new Map<string, string[]>();
      const loaderPath = String.raw`\\?\C:\deep\project\src\routes\index.tsx`;
      addRouteLoaderHash(loadersByFile, loaderPath, 'loader_hash');

      for (const placeholderPath of [loaderPath, 'C:/deep/project/src/routes/index.tsx']) {
        for (const field of ['_R', '_D']) {
          const code = `{ ${field}: ${JSON.stringify(`__LOADERS:${placeholderPath}__`)}, }`;
          expect(replaceLoaderPlaceholders(code, loadersByFile)).toContain(
            `${field}: ["loader_hash"],`
          );
          expect(replaceLoaderPlaceholders(code, new Map())).not.toContain('__LOADERS:');
        }
      }
    });

    it('matches optimized dependency ids with Vite query parameters', () => {
      const loadersByFile = new Map<string, string[]>();
      const filePath = '/app/node_modules/@auth/qwik/index.qwik.js';

      addRouteLoaderHash(loadersByFile, `${filePath}?v=123`, 'session');

      expect(loadersByFile.get(filePath)).toEqual(['session']);
      expect(clearRouteLoaderHashes(loadersByFile, `${filePath}?v=456`)).toBe(true);
    });

    it('dedupes hashes and can replace stale file entries', () => {
      const loadersByFile = new Map<string, string[]>();

      expect(addRouteLoaderHash(loadersByFile, '/app/src/routes/index.tsx', 'aaa')).toBe(true);
      expect(addRouteLoaderHash(loadersByFile, '/app/src/routes/index.tsx', 'aaa')).toBe(false);
      expect(addRouteLoaderHash(loadersByFile, '/app/src/routes/index.tsx', 'bbb')).toBe(true);
      expect(loadersByFile.get('/app/src/routes/index.tsx')).toEqual(['aaa', 'bbb']);

      expect(clearRouteLoaderHashes(loadersByFile, '/app/src/routes/index.tsx')).toBe(true);
      expect(addRouteLoaderHash(loadersByFile, '/app/src/routes/index.tsx', 'ccc')).toBe(true);
      expect(loadersByFile.get('/app/src/routes/index.tsx')).toEqual(['ccc']);
    });

    it('recognizes all router source files that can affect the route config', () => {
      expect(isRouterSourceFilePath('/app/src/routes/index.tsx')).toBe(true);
      expect(isRouterSourceFilePath('/app/src/routes/index!.tsx')).toBe(true);
      expect(isRouterSourceFilePath('/app/src/routes/index@admin.tsx')).toBe(true);
      expect(isRouterSourceFilePath('/app/src/routes/404.tsx')).toBe(true);
      expect(isRouterSourceFilePath('/app/src/routes/error.tsx')).toBe(true);
      expect(isRouterSourceFilePath('/app/src/routes/layout-main.tsx')).toBe(true);
      expect(isRouterSourceFilePath('/app/src/routes/layout!.tsx')).toBe(true);
      expect(isRouterSourceFilePath('/app/src/routes/menu.md')).toBe(true);
      expect(isRouterSourceFilePath('/app/src/routes/plugin@auth.ts')).toBe(true);

      expect(isRouterSourceFilePath('/app/src/routes/plugin.unit.ts')).toBe(false);
      expect(isRouterSourceFilePath('/app/src/routes/component.tsx')).toBe(false);
    });

    it('invalidates router config modules in all dev module graphs', () => {
      const createGraph = () => {
        const mod = { id: '@qwik-router-config' };
        return {
          mod,
          invalidated: [] as any[],
          getModuleById: (id: string) => (id === '@qwik-router-config' ? mod : undefined),
          invalidateModule(module: any) {
            this.invalidated.push(module);
          },
        };
      };
      const mainGraph = createGraph();
      const clientGraph = createGraph();
      const ssrGraph = createGraph();
      const server = {
        moduleGraph: mainGraph,
        environments: {
          client: { moduleGraph: clientGraph },
          ssr: { moduleGraph: ssrGraph },
        },
      } as any;

      const modules = invalidateRouterConfigModules(server);

      expect(modules).toEqual([mainGraph.mod, clientGraph.mod, ssrGraph.mod]);
      expect(mainGraph.invalidated).toEqual([mainGraph.mod]);
      expect(clientGraph.invalidated).toEqual([clientGraph.mod]);
      expect(ssrGraph.invalidated).toEqual([ssrGraph.mod]);
    });
  });
});

describe('server entries that register the router config', () => {
  it('collects the ssr entry, the build.ssr input and the rolldown inputs', () => {
    // Absolute like Vite's module ids, which carry a drive letter on Windows.
    const abs = (path: string) => normalizePath(resolve(path));
    const ids = getServerEntryIds(abs('/app'), abs('/app/src'), 'src/entry.express.tsx', {
      main: abs('/app/src/entry.node.ts'),
    });

    expect(ids).toEqual([
      abs('/app/src/entry.ssr'),
      abs('/app/src/entry.express'),
      abs('/app/src/entry.node'),
    ]);
    expect(isServerEntryId(abs('/app/src/entry.ssr.tsx'), ids)).toBe(true);
    expect(isServerEntryId(`${abs('/app/src/entry.express.tsx')}?v=1`, ids)).toBe(true);
    expect(isServerEntryId(abs('/app/src/root.tsx'), ids)).toBe(false);
  });

  it('keeps virtual entry ids as they are', () => {
    const ids = getServerEntryIds('/app', undefined, '@router-ssr-entry', undefined);

    expect(ids).toEqual(['@router-ssr-entry']);
    expect(isServerEntryId('@router-ssr-entry', ids)).toBe(true);
  });
});
