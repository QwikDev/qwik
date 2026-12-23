import path, { resolve } from 'node:path';
import { build, parseAst, type BuildOptions, type Rolldown } from 'vite';
import { assert, describe, expect, test, vi } from 'vitest';
import { normalizePath } from '../../../qwik/src/testing/util';
import type { OptimizerOptions } from '../types';
import { flattenToChunkName } from './vite-utils';
import {
  qwikVite,
  stubRemovedChunkImports,
  type QwikVitePlugin,
  type QwikVitePluginOptions,
} from './vite';
import {
  createBuildWorkerCoreChunkResolver,
  createBuildWorkerQrlChunkResolver,
  createDevWorkerQrlChunkResolver,
  createRelativeBuildWorkerQrlChunkResolver,
  QWIK_WORKER_CORE_SENTINEL,
  QWIK_WORKER_QRL_SENTINEL,
  rewriteWorkerCorePlaceholders,
  rewriteWorkerQrlChunkPlaceholders,
} from './worker-qrl-chunks';

const cwd = process.cwd();

const chunkInfoMocks = [
  {
    exports: [''],
    name: 'chunk.tsx',
    facadeModuleId: 'chunk.tsx',
    moduleIds: ['chunk.tsx'],
  },
  {
    exports: [''],
    name: cwd + '/app/chunk.tsx',
    facadeModuleId: cwd + '/app/chunk.tsx',
    moduleIds: [cwd + '/app/chunk.tsx'],
  },
] as Rolldown.PreRenderedChunk[];

function mockOptimizerOptions(env: 'node' | 'deno' = 'node'): OptimizerOptions {
  return {
    sys: {
      cwd: () => process.cwd(),
      env,
      os: process.platform,
      dynamicImport: async (path) => import(path),
      strictDynamicImport: async (path) => import(path),
      path: path as any,
    },
    binding: { mockBinding: true },
  };
}

const includeDeps = undefined;
const noExternal = [
  '@qwik.dev/core',
  '@qwik.dev/core/internal',
  '@qwik.dev/core/internal/serializer',
  '@qwik.dev/core/server',
  '@qwik.dev/core/build',
];

const excludeDeps = [
  '@qwik.dev/core',
  '@qwik.dev/core/internal',
  '@qwik.dev/core/internal/serializer',
  '@qwik.dev/core/server',
  '@qwik.dev/core/jsx-runtime',
  '@qwik.dev/core/jsx-dev-runtime',
  '@qwik.dev/core/build',
  '@qwik-client-manifest',
  '@builder.io/qwik',
];

const getPlugin = (opts: QwikVitePluginOptions | undefined) =>
  (qwikVite(opts) as any)[0] as QwikVitePlugin;

// undefined for Vite 5 - 6, an object for Vite 7
const configHookPluginContext = undefined as any;

test('command: serve, mode: development', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  };
  const plugin = getPlugin(initOpts);
  const c = (await plugin.config.call(
    configHookPluginContext,
    {},
    { command: 'serve', mode: 'development' }
  ))!;
  const opts = await plugin.api?.getOptions();
  const build = c.build!;
  const rolldownOptions = build!.rolldownOptions!;
  const outputOptions = rolldownOptions.output as Rolldown.OutputOptions;
  const chunkFileNames = outputOptions.chunkFileNames as (
    chunkInfo: Rolldown.PreRenderedChunk
  ) => string;
  const entryFileNames = outputOptions.entryFileNames as (
    chunkInfo: Rolldown.PreRenderedChunk
  ) => string;

  assert.deepEqual(opts.target, 'client');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(opts.entryStrategy, { type: 'segment' });
  assert.deepEqual(opts.debug, false);

  assert.deepEqual(build.outDir, normalizePath(resolve(cwd, 'dist')));
  assert.deepEqual(rolldownOptions.input, [normalizePath(resolve(cwd, 'src', 'root'))]);

  assert.deepEqual(outputOptions.assetFileNames, 'assets/[hash]-[name].[ext]');
  assert.deepEqual(chunkFileNames(chunkInfoMocks[0]), `build/chunk.tsx.js`);
  assert.deepEqual(entryFileNames(chunkInfoMocks[0]), `build/chunk.tsx.js`);
  const relDev = path.relative(cwd, chunkInfoMocks[1].name);
  const sanitizedDev = flattenToChunkName(relDev);
  const expectedDevChunk = `build/${sanitizedDev}.js`;
  assert.deepEqual(chunkFileNames(chunkInfoMocks[1]), expectedDevChunk);
  assert.deepEqual(entryFileNames(chunkInfoMocks[1]), expectedDevChunk);
  assert.deepEqual(outputOptions.format, 'es');

  assert.deepEqual(build.dynamicImportVarsOptions?.exclude, [/./]);
  assert.deepEqual(build.ssr, undefined);
  assert.deepEqual(c.optimizeDeps?.include, includeDeps);
  assert.deepEqual(c.optimizeDeps?.exclude, excludeDeps);

  assert.deepEqual(c.ssr?.noExternal, noExternal);
});

test('command: serve, mode: production', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  };
  const plugin = getPlugin(initOpts);
  const c = (await plugin.config.call(
    configHookPluginContext,
    {},
    { command: 'serve', mode: 'production' }
  ))!;
  const opts = await plugin.api?.getOptions();
  const build = c.build!;
  const rolldownOptions = build!.rolldownOptions!;
  const outputOptions = rolldownOptions.output as Rolldown.OutputOptions;

  assert.deepEqual(opts.target, 'client');
  assert.deepEqual(opts.buildMode, 'production');
  assert.deepEqual(opts.entryStrategy, { type: 'segment' });
  assert.deepEqual(opts.debug, false);
  assert.deepEqual(opts.resolveQwikBuild, true);

  assert.deepEqual(build.outDir, normalizePath(resolve(cwd, 'dist')));
  assert.deepEqual(build.emptyOutDir, undefined);
  assert.deepEqual(rolldownOptions.input, [normalizePath(resolve(cwd, 'src', 'root'))]);
  assert.deepEqual(outputOptions.assetFileNames, 'assets/[hash]-[name].[ext]');
  assert.deepEqual(outputOptions.chunkFileNames, 'build/q-[hash].js');
  assert.deepEqual(outputOptions.entryFileNames, 'build/q-[hash].js');
  assert.deepEqual(outputOptions.format, 'es');

  assert.deepEqual(build.dynamicImportVarsOptions?.exclude, [/./]);
  assert.deepEqual(build.ssr, undefined);
  assert.deepEqual(c.optimizeDeps?.include, includeDeps);
  assert.deepEqual(c.optimizeDeps?.exclude, excludeDeps);
  assert.deepEqual(c.ssr?.noExternal, noExternal);
});

test('command: build, mode: development', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  };
  const plugin = getPlugin(initOpts);
  const c = (await plugin.config.call(
    configHookPluginContext,
    {},
    { command: 'build', mode: 'development' }
  ))!;
  const opts = await plugin.api?.getOptions();
  const build = c.build!;
  const rolldownOptions = build!.rolldownOptions!;
  const outputOptions = rolldownOptions.output as Rolldown.OutputOptions;
  const chunkFileNames = outputOptions.chunkFileNames as (
    chunkInfo: Rolldown.PreRenderedChunk
  ) => string;
  const entryFileNames = outputOptions.entryFileNames as (
    chunkInfo: Rolldown.PreRenderedChunk
  ) => string;

  assert.deepEqual(opts.target, 'client');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(opts.entryStrategy, { type: 'segment' });
  assert.deepEqual(opts.debug, false);
  assert.deepEqual(opts.resolveQwikBuild, true);

  assert.deepEqual(plugin.enforce, 'pre');
  assert.deepEqual(build.outDir, normalizePath(resolve(cwd, 'dist')));
  assert.deepEqual(build.emptyOutDir, undefined);
  assert.deepEqual((rolldownOptions.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'root')),
  ]);

  assert.deepEqual(outputOptions.assetFileNames, 'assets/[hash]-[name].[ext]');
  assert.deepEqual(chunkFileNames(chunkInfoMocks[0]), `build/chunk.tsx.js`);
  assert.deepEqual(entryFileNames(chunkInfoMocks[0]), `build/chunk.tsx.js`);
  const relBuildDev = path.relative(cwd, chunkInfoMocks[1].name);
  const sanitizedBuildDev = flattenToChunkName(relBuildDev);
  const expectedBuildDevChunk = `build/${sanitizedBuildDev}.js`;
  assert.deepEqual(chunkFileNames(chunkInfoMocks[1]), expectedBuildDevChunk);
  assert.deepEqual(entryFileNames(chunkInfoMocks[1]), expectedBuildDevChunk);

  assert.deepEqual(build.dynamicImportVarsOptions?.exclude, [/./]);
  assert.deepEqual(build.ssr, undefined);
  assert.deepEqual(c.optimizeDeps?.include, includeDeps);
  assert.deepEqual(c.optimizeDeps?.exclude, excludeDeps);
  assert.deepEqual(c.ssr?.noExternal, noExternal);
});

test('command: build, mode: production', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  };
  const plugin = getPlugin(initOpts);
  const c = (await plugin.config.call(
    configHookPluginContext,
    {},
    { command: 'build', mode: 'production' }
  ))!;
  const opts = await plugin.api?.getOptions();
  const build = c.build!;
  const rolldownOptions = build!.rolldownOptions!;
  const outputOptions = rolldownOptions.output as Rolldown.OutputOptions;

  assert.deepEqual(opts.target, 'client');
  assert.deepEqual(opts.buildMode, 'production');
  assert.deepEqual(opts.entryStrategy, { type: 'smart' });
  assert.deepEqual(opts.debug, false);
  assert.deepEqual(opts.resolveQwikBuild, true);

  assert.deepEqual(plugin.enforce, 'pre');
  assert.deepEqual(build.outDir, normalizePath(resolve(cwd, 'dist')));
  assert.deepEqual(build.emptyOutDir, undefined);
  assert.deepEqual((rolldownOptions.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'root')),
  ]);

  assert.deepEqual(outputOptions.assetFileNames, 'assets/[hash]-[name].[ext]');
  assert.deepEqual(outputOptions.chunkFileNames, 'build/q-[hash].js');
  assert.deepEqual(outputOptions.entryFileNames, 'build/q-[hash].js');

  assert.deepEqual(build.outDir, normalizePath(resolve(cwd, 'dist')));
  assert.deepEqual(build.dynamicImportVarsOptions?.exclude, [/./]);
  assert.deepEqual(build.ssr, undefined);
  assert.deepEqual(c.optimizeDeps?.include, includeDeps);
  assert.deepEqual(c.optimizeDeps?.exclude, excludeDeps);
  assert.deepEqual(c.ssr?.noExternal, noExternal);
});

test('command: build, --mode production (client)', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    client: {
      devInput: resolve(cwd, 'src', 'dev.entry.tsx'),
      outDir: resolve(cwd, 'client-dist'),
    },
  };

  const plugin = getPlugin(initOpts);
  const c: any = (await plugin.config.call(
    configHookPluginContext,
    {},
    { command: 'build', mode: 'production' }
  ))!;
  const opts = await plugin.api?.getOptions();
  const build = c.build!;
  const rolldownOptions = build!.rolldownOptions!;
  assert.deepEqual(opts.resolveQwikBuild, true);

  assert.deepEqual(opts.target, 'client');
  assert.deepEqual(opts.buildMode, 'production');
  assert.deepEqual((rolldownOptions.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'root')),
  ]);
  assert.deepEqual(build.outDir, normalizePath(resolve(cwd, 'client-dist')));
  assert.deepEqual(build.emptyOutDir, undefined);
});

test('command: build, --ssr entry.server.tsx', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  };
  const plugin = getPlugin(initOpts);
  const c = (await plugin.config.call(
    configHookPluginContext,
    { build: { ssr: resolve(cwd, 'src', 'entry.server.tsx') } },
    { command: 'build', mode: '' }
  ))!;
  const opts = await plugin.api?.getOptions();
  const build = c.build!;
  const rolldownOptions = build!.rolldownOptions!;
  const outputOptions = rolldownOptions.output as Rolldown.OutputOptions;

  assert.deepEqual(opts.target, 'ssr');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(opts.entryStrategy, { type: 'hoist' });
  assert.deepEqual(opts.debug, false);
  assert.deepEqual(opts.resolveQwikBuild, true);

  assert.deepEqual(plugin.enforce, 'pre');
  assert.deepEqual(build.outDir, normalizePath(resolve(cwd, 'server')));
  assert.deepEqual(build.emptyOutDir, undefined);
  assert.deepEqual((rolldownOptions.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'entry.server.tsx')),
  ]);

  assert.deepEqual(outputOptions.assetFileNames, 'assets/[hash]-[name].[ext]');
  assert.isFunction(outputOptions.chunkFileNames);
  assert.deepEqual((outputOptions.chunkFileNames as any)({ name: 'hello' }), 'build/hello.js');
  assert.deepEqual(outputOptions.entryFileNames, undefined);

  assert.deepEqual(build.outDir, normalizePath(resolve(cwd, 'server')));
  assert.deepEqual(build.dynamicImportVarsOptions?.exclude, [/./]);
  assert.deepEqual(build.ssr, true);
  assert.deepEqual(c.optimizeDeps?.include, includeDeps);
  assert.deepEqual(c.optimizeDeps?.exclude, excludeDeps);
  assert.deepEqual(c.publicDir, false);
});

test('command: serve, --mode ssr', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    ssr: {
      input: resolve(cwd, 'src', 'renderz.tsx'),
      outDir: resolve(cwd, 'ssr-dist'),
    },
  };
  const plugin = getPlugin(initOpts);
  const c: any = (await plugin.config.call(
    configHookPluginContext,
    { build: { emptyOutDir: true } },
    { command: 'serve', mode: 'ssr' }
  ))!;
  const opts = await plugin.api?.getOptions();
  const build = c.build!;
  const rolldownOptions = build!.rolldownOptions!;

  assert.deepEqual(opts.target, 'ssr');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(build.minify, undefined);
  assert.deepEqual(build.ssr, undefined);
  assert.deepEqual((rolldownOptions.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'renderz.tsx')),
  ]);
  assert.deepEqual(c.build.outDir, normalizePath(resolve(cwd, 'ssr-dist')));
  assert.deepEqual(build.emptyOutDir, undefined);
  assert.deepEqual(c.publicDir, undefined);
  assert.deepEqual(opts.resolveQwikBuild, true);
});

test('command: serve, --mode ssr with build.assetsDir', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    ssr: {
      input: resolve(cwd, 'src', 'renderz.tsx'),
      outDir: resolve(cwd, 'ssr-dist'),
    },
  };
  const plugin = getPlugin(initOpts);
  const c: any = (await plugin.config.call(
    configHookPluginContext,
    { build: { emptyOutDir: true, assetsDir: 'my-assets-dir' } },
    { command: 'serve', mode: 'ssr' }
  ))!;
  const opts = plugin.api?.getOptions();
  const build = c.build!;
  const rolldownOptions = build!.rolldownOptions!;

  assert.deepEqual(opts.target, 'ssr');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(build.minify, undefined);
  assert.deepEqual(build.ssr, undefined);
  assert.deepEqual((rolldownOptions.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'renderz.tsx')),
  ]);
  assert.deepEqual(c.build.outDir, normalizePath(resolve(cwd, 'ssr-dist')));
  assert.deepEqual(build.emptyOutDir, undefined);
  assert.deepEqual(c.publicDir, undefined);
  assert.deepEqual(opts.resolveQwikBuild, true);
});

test('should use the dist/ fallback with client target', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  };
  const plugin = getPlugin(initOpts);
  const c: any = (await plugin.config.call(
    configHookPluginContext,
    { build: {} },
    { command: 'serve', mode: 'development' }
  ))!;

  assert.equal(c.build.outDir, normalizePath(resolve(cwd, `dist`)));
});

test('should use build.outDir config with client target', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  };
  const plugin = getPlugin(initOpts);
  const c: any = (await plugin.config.call(
    configHookPluginContext,
    { build: { outDir: 'my-dist/' } },
    { command: 'serve', mode: 'development' }
  ))!;

  assert.equal(c.build.outDir, normalizePath(resolve(cwd, `my-dist`)));
});

test('build.assetsDir is ignored: it no longer relocates Qwik output', async () => {
  const plugin = getPlugin({ optimizerOptions: mockOptimizerOptions() });
  const c: any = (await plugin.config.call(
    configHookPluginContext,
    { build: { assetsDir: 'q' } },
    { command: 'build', mode: 'production' }
  ))!;
  const outputOptions = c.build.rolldownOptions.output as Rolldown.OutputOptions;
  // assets stay at the default dir and chunks stay at build/ — assetsDir has no effect on Qwik output
  assert.deepEqual(outputOptions.assetFileNames, 'assets/[hash]-[name].[ext]');
  assert.deepEqual(outputOptions.chunkFileNames, 'build/q-[hash].js');
});

test('user output.assetFileNames relocates assets but keeps chunks at build/', async () => {
  const plugin = getPlugin({ optimizerOptions: mockOptimizerOptions() });
  const c: any = (await plugin.config.call(
    configHookPluginContext,
    {
      build: { rolldownOptions: { output: { assetFileNames: 'q/assets/[hash]-[name][extname]' } } },
    },
    { command: 'build', mode: 'production' }
  ))!;
  const outputOptions = c.build.rolldownOptions.output as Rolldown.OutputOptions;
  assert.deepEqual(outputOptions.assetFileNames, 'q/assets/[hash]-[name][extname]');
  assert.deepEqual(outputOptions.chunkFileNames, 'build/q-[hash].js');
  assert.deepEqual(outputOptions.entryFileNames, 'build/q-[hash].js');
});

test('user output.assetFileNames also applies to the SSR build (client/SSR stay in sync)', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    ssr: {
      input: resolve(cwd, 'src', 'entry.ssr.tsx'),
      outDir: resolve(cwd, 'server'),
    },
  };
  const plugin = getPlugin(initOpts);
  const c: any = (await plugin.config.call(
    configHookPluginContext,
    {
      build: { rolldownOptions: { output: { assetFileNames: 'q/assets/[hash]-[name][extname]' } } },
    },
    { command: 'serve', mode: 'ssr' }
  ))!;
  const outputOptions = c.build.rolldownOptions.output as Rolldown.OutputOptions;
  assert.deepEqual(outputOptions.assetFileNames, 'q/assets/[hash]-[name][extname]');
});

test('command: build, mode: production (deno)', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions('deno'),
  };
  const plugin = getPlugin(initOpts);
  const c = (await plugin.config.call(
    configHookPluginContext,
    {},
    { command: 'build', mode: 'production' }
  ))!;
  const opts = await plugin.api?.getOptions();

  assert.deepEqual(opts.target, 'client');
  assert.deepEqual(opts.buildMode, 'production');
  assert.deepEqual(opts.resolveQwikBuild, true);

  // Deno should produce the same config shape as Node
  const build = c.build!;
  assert.deepEqual(build.outDir, normalizePath(resolve(cwd, 'dist')));
  assert.deepEqual(build.dynamicImportVarsOptions?.exclude, [/./]);
  assert.deepEqual(build.ssr, undefined);
});

test('command: build, --ssr entry.server.tsx (deno)', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions('deno'),
  };
  const plugin = getPlugin(initOpts);
  const c = (await plugin.config.call(
    configHookPluginContext,
    { build: { ssr: resolve(cwd, 'src', 'entry.server.tsx') } },
    { command: 'build', mode: '' }
  ))!;
  const opts = await plugin.api?.getOptions();

  assert.deepEqual(opts.target, 'ssr');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(opts.entryStrategy, { type: 'hoist' });

  const build = c.build!;
  assert.deepEqual(build.outDir, normalizePath(resolve(cwd, 'server')));
  assert.deepEqual(build.ssr, true);
  assert.deepEqual(c.publicDir, false);
});

test('command: build, --mode lib', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  };
  const plugin = getPlugin(initOpts);
  const c: any = (await plugin.config.call(
    configHookPluginContext,
    {
      build: {
        lib: {
          entry: './src/index.ts',
          formats: ['es', 'cjs'],
        },
      },
    },
    { command: 'build', mode: 'lib' }
  ))!;
  const opts = await plugin.api?.getOptions();
  const build = c.build!;
  const rolldownOptions = build!.rolldownOptions!;
  const outputOptions = rolldownOptions.output as Rolldown.OutputOptions;

  assert.deepEqual(opts.target, 'lib');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(build.minify, false);
  assert.deepEqual(build.ssr, undefined);
  assert.deepEqual(rolldownOptions.input, undefined);

  assert.deepEqual(outputOptions.assetFileNames, 'assets/[hash]-[name].[ext]');
  assert.isFunction(outputOptions.chunkFileNames);
  assert.deepEqual((outputOptions.chunkFileNames as any)({ name: 'hello' }), 'build/hello.js');

  assert.deepEqual(c.build.outDir, normalizePath(resolve(cwd, 'lib')));
  assert.deepEqual(build.emptyOutDir, undefined);
  assert.deepEqual(opts.resolveQwikBuild, true);
});

describe('client manifest output', () => {
  const srcDir = resolve(import.meta.dirname, 'fixtures');
  const entry = resolve(srcDir, 'manifest-entry.tsx');

  const buildFixture = async (
    mode: 'lib' | 'production',
    buildOptions: BuildOptions,
    options?: QwikVitePluginOptions
  ) => {
    const result = await build({
      configFile: false,
      publicDir: false,
      root: resolve(import.meta.dirname, '../../../..'),
      mode,
      logLevel: 'silent',
      plugins: [qwikVite({ ...options, srcDir, tsOptimizer: true })],
      build: { ...buildOptions, write: false },
    });
    const outputs = Array.isArray(result) ? result : [result as Rolldown.RolldownOutput];
    return outputs.flatMap(({ output }) => output);
  };

  test('skips client manifest assets and warnings when Qwik is external to a library', async ({
    onTestFinished,
  }) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => {
      warn.mockRestore();
    });
    const transformedModuleOutput = vi.fn();
    const output = await buildFixture(
      'lib',
      { lib: { entry, formats: ['es'] } },
      { transformedModuleOutput }
    );

    expect(output.flatMap((file) => (file.type === 'chunk' ? file.imports : []))).toContain(
      '@qwik.dev/core'
    );
    expect(transformedModuleOutput).toHaveBeenCalledOnce();
    expect
      .soft(output.filter((file) => file.type === 'asset').map((file) => file.fileName))
      .toEqual([]);
    expect
      .soft(warn)
      .not.toHaveBeenCalledWith(expect.stringContaining('Client manifest generation:'));
  });

  test('emits the manifest and bundle graph for a client build', async () => {
    const output = await buildFixture('production', { rolldownOptions: { input: entry } });
    const assetNames = output.filter((file) => file.type === 'asset').map((file) => file.fileName);

    expect(assetNames).toContain('q-manifest.json');
    expect(assetNames).toContainEqual(expect.stringMatching(/-bundle-graph\.json$/));
  });
});

test('command: build, --mode lib with multiple outputs', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  };
  const plugin = getPlugin(initOpts);
  const c: any = (await plugin.config.call(
    configHookPluginContext,
    {
      build: {
        lib: {
          entry: './src/index.ts',
        },
        rolldownOptions: {
          output: [
            {
              format: 'es',
              entryFileNames: 'index.esm.js',
            },
            {
              format: 'es',
              entryFileNames: 'index.mjs',
            },
            {
              format: 'cjs',
              entryFileNames: 'index.cjs.js',
            },
            {
              format: 'cjs',
              entryFileNames: 'index.cjs',
            },
          ],
        },
      },
    },
    { command: 'build', mode: 'lib' }
  ))!;
  const opts = await plugin.api?.getOptions();
  const build = c.build!;
  const rolldownOptions = build!.rolldownOptions!;
  const outputOptions = rolldownOptions.output as Rolldown.OutputOptions[];

  assert.deepEqual(opts.target, 'lib');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(build.minify, false);
  assert.deepEqual(build.ssr, undefined);
  assert.deepEqual(rolldownOptions.input, undefined);

  assert.ok(Array.isArray(outputOptions));
  assert.lengthOf(outputOptions, 4);

  outputOptions.forEach((outputOptionsObj) => {
    assert.deepEqual(outputOptionsObj.assetFileNames, 'assets/[hash]-[name].[ext]');
    assert.isFunction(outputOptionsObj.chunkFileNames);
    assert.deepEqual((outputOptionsObj.chunkFileNames as any)({ name: 'hello' }), 'build/hello.js');
  });

  assert.deepEqual(c.build.outDir, normalizePath(resolve(cwd, 'lib')));
  assert.deepEqual(build.emptyOutDir, undefined);
  assert.deepEqual(opts.resolveQwikBuild, true);
});

describe('input config', () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    client: {
      input: './src/widget/counter.tsx',
      outDir: './dist/client',
    },
    ssr: {
      input: './src/widget/ssr.tsx',
      outDir: './dist/server',
    },
  } as QwikVitePluginOptions;
  test('should handle client target', async () => {
    const plugin = getPlugin(initOpts);
    const c: any = (await plugin.config.call(
      configHookPluginContext,
      {},
      { command: 'build', mode: 'development' }
    ))!;
    assert.deepEqual(c.build.rolldownOptions.input, ['./src/widget/counter.tsx']);
  });
  test('should handle ssr target', async () => {
    const plugin = getPlugin(initOpts);
    const c: any = (await plugin.config.call(
      configHookPluginContext,
      {},
      { command: 'build', mode: 'ssr' }
    ))!;
    assert.deepEqual(c.build.rolldownOptions.input, ['./src/widget/ssr.tsx']);
  });
});

describe('clientPublicOutDir', () => {
  test('clientPublicOutDir should equal clientOutDir when base is set', async () => {
    const initOpts = {
      optimizerOptions: mockOptimizerOptions(),
    };
    const plugin = getPlugin(initOpts);

    // Simulate a config with a base path that might cause duplication
    const viteConfig = {
      base: '/frameworks/keyed/qwik2/',
      build: {
        outDir: 'dist',
      },
    };

    await plugin.config.call(configHookPluginContext, viteConfig, {
      command: 'build',
      mode: 'production',
    });

    const clientOutDir = plugin.api.getClientOutDir();
    const clientPublicOutDir = plugin.api.getClientPublicOutDir();

    // clientPublicOutDir should be the same as clientOutDir
    // The base path should NOT be appended to the filesystem path
    assert.equal(clientPublicOutDir, clientOutDir);
  });

  test('clientPublicOutDir should equal clientOutDir without base', async () => {
    const initOpts = {
      optimizerOptions: mockOptimizerOptions(),
    };
    const plugin = getPlugin(initOpts);

    const viteConfig = {
      build: {
        outDir: 'dist',
      },
    };

    await plugin.config.call(configHookPluginContext, viteConfig, {
      command: 'build',
      mode: 'production',
    });

    const clientOutDir = plugin.api.getClientOutDir();
    const clientPublicOutDir = plugin.api.getClientPublicOutDir();

    assert.equal(clientPublicOutDir, clientOutDir);
  });

  test('clientPublicOutDir should equal clientOutDir with base="/"', async () => {
    const initOpts = {
      optimizerOptions: mockOptimizerOptions(),
    };
    const plugin = getPlugin(initOpts);

    const viteConfig = {
      base: '/',
      build: {
        outDir: 'dist',
      },
    };

    await plugin.config.call(configHookPluginContext, viteConfig, {
      command: 'build',
      mode: 'production',
    });

    const clientOutDir = plugin.api.getClientOutDir();
    const clientPublicOutDir = plugin.api.getClientPublicOutDir();

    assert.equal(clientPublicOutDir, clientOutDir);
  });

  test('clientPublicOutDir should not duplicate custom outDir with nested base path', async () => {
    const initOpts = {
      optimizerOptions: mockOptimizerOptions(),
      client: {
        outDir: 'frameworks/keyed/qwik2/dist',
      },
    };
    const plugin = getPlugin(initOpts);

    const viteConfig = {
      base: '/frameworks/keyed/qwik2/',
      build: {
        outDir: 'frameworks/keyed/qwik2/dist',
      },
    };

    await plugin.config.call(configHookPluginContext, viteConfig, {
      command: 'build',
      mode: 'production',
    });

    const clientPublicOutDir = plugin.api.getClientPublicOutDir();

    // Should be the outDir, not outDir + base
    assert.equal(
      normalizePath(clientPublicOutDir!),
      normalizePath(resolve(cwd, 'frameworks/keyed/qwik2/dist'))
    );

    // Should NOT be duplicated like: frameworks/keyed/qwik2/dist/frameworks/keyed/qwik2
    assert.notMatch(clientPublicOutDir!, /frameworks.*frameworks/);
  });
});

describe('configEnvironment', () => {
  test('should set noExternal for server environments', async () => {
    const plugin = getPlugin({ optimizerOptions: mockOptimizerOptions() });
    // Initialize the plugin first
    await plugin.config.call(
      configHookPluginContext,
      {},
      { command: 'serve', mode: 'development' }
    );

    const hook = (plugin as any).configEnvironment;
    assert.isFunction(hook);

    const result = await hook(
      'ssr',
      { consumer: 'server' },
      { command: 'serve', mode: 'development' }
    );
    assert.deepEqual(result.resolve.noExternal, noExternal);
  });

  test('should preserve Vite default conditions for the production client', async () => {
    const plugin = getPlugin({ optimizerOptions: mockOptimizerOptions() });
    await plugin.config.call(configHookPluginContext, {}, { command: 'build', mode: 'production' });

    const hook = (plugin as any).configEnvironment;
    const result = await hook('client', {}, { command: 'build', mode: 'production' });
    assert.deepEqual(result.resolve.conditions, [
      'module',
      'browser',
      'development|production',
      'min',
    ]);
  });

  test.each([{ conditions: ['custom'] }, { conditions: [] }])(
    'should only append min to explicit client conditions ($conditions)',
    async ({ conditions }) => {
      const plugin = getPlugin({ optimizerOptions: mockOptimizerOptions() });
      const env = { command: 'build', mode: 'production' } as const;
      await plugin.config.call(configHookPluginContext, {}, env);

      const hook = (plugin as any).configEnvironment;
      const result = await hook('client', { resolve: { conditions } }, env);
      assert.deepEqual(result.resolve.conditions, ['min']);
    }
  );

  test('should return empty config for client environments in development', async () => {
    const plugin = getPlugin({ optimizerOptions: mockOptimizerOptions() });
    await plugin.config.call(
      configHookPluginContext,
      {},
      { command: 'serve', mode: 'development' }
    );

    const hook = (plugin as any).configEnvironment;
    const result = await hook(
      'client',
      { consumer: 'client' },
      { command: 'serve', mode: 'development' }
    );
    // In development, we don't set conditions to avoid overriding adapter-provided conditions
    // (e.g. ['webworker', 'worker'] for edge adapters). Empty object is the correct result.
    assert.deepEqual(result, {});
  });
});

describe('hotUpdate', () => {
  const sentHmrFiles = (modules: { url: string; importers?: string[] }[]) => {
    // configureServer and hotUpdate live on the post plugin
    const plugin = qwikVite({
      optimizerOptions: mockOptimizerOptions(),
      devTools: { imageDevTools: false },
    })[1];
    const sent: { data: { files: string[] } }[] = [];
    plugin.configureServer({
      environments: { client: { hot: { send: (payload: any) => sent.push(payload) } } },
    });
    const ctx = {
      modules: modules.map(({ url, importers = [] }) => ({
        url,
        type: 'js',
        importers: new Set(importers.map((importer) => ({ url: importer, type: 'js' }))),
      })),
      timestamp: 1,
    };
    plugin.hotUpdate.call({ environment: { name: 'ssr' } }, ctx);
    return sent.map((payload) => payload.data.files);
  };

  test('sends a changed source file', () => {
    assert.deepEqual(sentHmrFiles([{ url: '/src/a.tsx' }]), [['/src/a.tsx']]);
  });

  test('sends the importers of a ?inline stylesheet', () => {
    assert.deepEqual(sentHmrFiles([{ url: '/src/a.css?inline', importers: ['/src/a.tsx'] }]), [
      ['/src/a.tsx'],
    ]);
  });

  test('sends the importers of a css module', () => {
    assert.deepEqual(sentHmrFiles([{ url: '/src/a.module.css', importers: ['/src/a.tsx'] }]), [
      ['/src/a.tsx'],
    ]);
  });

  test.each([
    '/src/a.css',
    '/src/a.scss',
    '/src/a.pcss',
    '/src/a.postcss',
    '/src/a.sss',
    '/src/theme.module.dark.css',
  ])('sends nothing for the plain stylesheet %s', (url) => {
    assert.deepEqual(sentHmrFiles([{ url, importers: ['/src/a.tsx'] }]), []);
  });
});

describe('stubRemovedChunkImports', () => {
  const createChunk = (fileName: string, code: string, dynamicImports: string[]) => ({
    type: 'chunk',
    fileName,
    code,
    dynamicImports,
  });
  const stubImports = (chunk: ReturnType<typeof createChunk>, keptFiles: string[] = []) => {
    const bundle: Record<string, unknown> = { [chunk.fileName]: chunk };
    for (const file of keptFiles) {
      bundle[file] = { type: 'asset' };
    }
    const fileNamesBeforeCssCleanup = new Set([chunk.fileName, ...chunk.dynamicImports]);
    stubRemovedChunkImports(
      bundle as unknown as Rolldown.OutputBundle,
      fileNamesBeforeCssCleanup,
      parseAst
    );
  };

  test('stubs dynamic imports of chunks removed from the bundle', () => {
    const chunk = createChunk(
      'build/q-segment.js',
      'await import(`./q-css.js`);await import("./q-kept.js");',
      ['build/q-css.js', 'build/q-kept.js']
    );

    stubImports(chunk, ['build/q-kept.js']);

    assert.equal(chunk.code, 'await Promise.resolve({ });await import("./q-kept.js");');
  });

  test('keeps the code length so source maps stay valid', () => {
    const code = 'await import("./q-BvRk9kiK.js");throw Error();';
    const chunk = createChunk('build/q-segment.js', code, ['build/q-BvRk9kiK.js']);

    stubImports(chunk);

    assert.equal(chunk.code.length, code.length);
    assert.equal(chunk.code.indexOf('throw'), code.indexOf('throw'));
  });

  test('keeps strings that look like a removed import', () => {
    const chunk = createChunk(
      'build/q-segment.js',
      'await import("./probe.js");export const s = "import(\'./probe.js\')";',
      ['build/probe.js']
    );

    stubImports(chunk);

    assert.equal(
      chunk.code,
      'await Promise.resolve({ });export const s = "import(\'./probe.js\')";'
    );
  });

  test('keeps relative external dynamic imports', () => {
    const externalImports = 'await import("../widget.js");await import("./worker%.js");';
    const chunk = createChunk(
      'build/q-segment.js',
      `await import("./q-css.js");${externalImports}`,
      ['build/q-css.js', 'widget.js', 'worker%.js']
    );
    const bundle = { [chunk.fileName]: chunk };

    stubRemovedChunkImports(
      bundle as unknown as Rolldown.OutputBundle,
      new Set([chunk.fileName, 'build/q-css.js']),
      parseAst
    );

    assert.equal(chunk.code, `await Promise.resolve({ });${externalImports}`);
  });

  test('matches the full path of a removed chunk, not its basename', () => {
    const chunk = createChunk(
      'build/js/q-segment.js',
      'await import("../css/shared.js");await import("./shared.js");',
      ['build/css/shared.js', 'build/js/shared.js']
    );

    stubImports(chunk, ['build/js/shared.js']);

    assert.equal(chunk.code, 'await Promise.resolve({       });await import("./shared.js");');
  });
});

describe('worker qrl chunk rewrites', () => {
  const workerPlaceholderCode = (importPath: string) =>
    `const chunk = "${QWIK_WORKER_QRL_SENTINEL}${importPath}";`;

  test('rewrites worker chunk placeholders to dev served qrl urls', () => {
    const resolver = createDevWorkerQrlChunkResolver('/e2e/src/routes/worker/index.tsx');

    const code = workerPlaceholderCode('./index.tsx_incrementInWorker_worker_abcd.js');
    const rewritten = rewriteWorkerQrlChunkPlaceholders(code, resolver);

    assert.equal(
      rewritten,
      'const chunk = "/e2e/src/routes/worker/index.tsx_incrementInWorker_worker_abcd.js?worker_file&type=module";'
    );
  });

  test('stops the placeholder match at an escaped quote', () => {
    const resolver = createDevWorkerQrlChunkResolver('/e2e/src/routes/worker/index.tsx');

    // A placeholder inside a double-quoted literal ends with \" — the
    // backslash must not be swallowed into the import path.
    const code = `const chunk = "\\"${QWIK_WORKER_QRL_SENTINEL}./index.tsx_incrementInWorker_worker_abcd.js\\";";`;
    const rewritten = rewriteWorkerQrlChunkPlaceholders(code, resolver);

    assert.equal(
      rewritten,
      'const chunk = "\\"/e2e/src/routes/worker/index.tsx_incrementInWorker_worker_abcd.js?worker_file&type=module\\";";'
    );
  });

  test('rewrites worker chunk placeholders to dev served qrl urls with query suffixes', () => {
    const resolver = createDevWorkerQrlChunkResolver('/e2e/src/routes/worker/index.tsx');

    const code = workerPlaceholderCode('./index.tsx_incrementInWorker_worker_abcd.js?v=123');
    const rewritten = rewriteWorkerQrlChunkPlaceholders(code, resolver);

    assert.equal(
      rewritten,
      'const chunk = "/e2e/src/routes/worker/index.tsx_incrementInWorker_worker_abcd.js?worker_file&type=module&v=123";'
    );
  });

  test('rewrites worker chunk placeholders to final bundle files', () => {
    const resolver = createBuildWorkerQrlChunkResolver(
      {
        manifestHash: 'hash',
        version: '1',
        mapping: {
          workerSymbol: 'q-worker.js',
        },
        symbols: {
          workerSymbol: {
            canonicalFilename: 'index_worker_abcd',
            origin: 'src/routes/index.tsx',
            displayName: 'workerSymbol',
            hash: 'workerSymbol',
            ctxKind: 'function',
            ctxName: 'worker$',
            captures: false,
            parent: null,
            loc: [0, 0],
          },
        },
        bundles: {},
      },
      '/app/'
    );

    const code = workerPlaceholderCode('./index_worker_abcd.js');
    const rewritten = rewriteWorkerQrlChunkPlaceholders(code, resolver);

    assert.equal(rewritten, 'const chunk = "/app/build/q-worker.js";');
  });

  test('rewrites worker chunk placeholders to relative final bundle files', () => {
    const resolver = createRelativeBuildWorkerQrlChunkResolver({
      manifestHash: 'hash',
      version: '1',
      mapping: {
        workerSymbol: 'q-worker.js',
      },
      symbols: {
        workerSymbol: {
          canonicalFilename: 'index_worker_abcd',
          origin: 'src/routes/index.tsx',
          displayName: 'workerSymbol',
          hash: 'workerSymbol',
          ctxKind: 'function',
          ctxName: 'worker$',
          captures: false,
          parent: null,
          loc: [0, 0],
        },
      },
      bundles: {},
    });

    const code = workerPlaceholderCode('./index_worker_abcd.js');
    const rewritten = rewriteWorkerQrlChunkPlaceholders(code, resolver);

    assert.equal(rewritten, 'const chunk = "build/q-worker.js";');
  });

  test('rewrites worker chunk placeholders to final bundle files with paths relative to build', () => {
    const resolver = createBuildWorkerQrlChunkResolver(
      {
        manifestHash: 'hash',
        version: '1',
        mapping: {
          workerSymbol: '../assets/build/q-worker.js',
        },
        symbols: {
          workerSymbol: {
            canonicalFilename: 'index_worker_abcd',
            origin: 'src/routes/index.tsx',
            displayName: 'workerSymbol',
            hash: 'workerSymbol',
            ctxKind: 'function',
            ctxName: 'worker$',
            captures: false,
            parent: null,
            loc: [0, 0],
          },
        },
        bundles: {},
      },
      '/app/'
    );

    const code = workerPlaceholderCode('./index_worker_abcd.js');
    const rewritten = rewriteWorkerQrlChunkPlaceholders(code, resolver);

    assert.equal(rewritten, 'const chunk = "/app/assets/build/q-worker.js";');
  });
});

describe('writeBundle entry facade', () => {
  test('writes the .js facade into the bundle output dir, not the plugin outDir', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'qwik-vite-facade-'));
    try {
      const serverOutDir = path.join(tmp, 'server');
      const ssgOutDir = path.join(tmp, 'ssg-cache');
      await fs.promises.mkdir(serverOutDir, { recursive: true });
      await fs.promises.mkdir(ssgOutDir, { recursive: true });
      // The real deployed entry emitted earlier by the ssr environment build.
      const deployedEntry = path.join(serverOutDir, 'entry.cloudflare-pages.js');
      const deployedCode = 'export const fetch = () => {};';
      await fs.promises.writeFile(deployedEntry, deployedCode);

      const plugins = qwikVite({ optimizerOptions: mockOptimizerOptions() }) as any[];
      const [prePlugin, postPlugin] = plugins;
      await prePlugin.config.call(
        configHookPluginContext,
        {
          build: { ssr: resolve(cwd, 'src', 'entry.cloudflare-pages.tsx'), outDir: serverOutDir },
        },
        { command: 'build', mode: '' }
      );

      // Simulate the ssg environment writing its own bundle to a throwaway dir.
      await postPlugin.writeBundle.call(
        { environment: { config: { consumer: 'server' } } },
        { dir: ssgOutDir },
        { 'entry.cloudflare-pages.mjs': { type: 'chunk' } }
      );

      assert.equal(
        await fs.promises.readFile(deployedEntry, 'utf-8'),
        deployedCode,
        'deployed server entry must not be clobbered by another environment'
      );
      assert.equal(
        await fs.promises.readFile(path.join(ssgOutDir, 'entry.cloudflare-pages.js'), 'utf-8'),
        'export * from "./entry.cloudflare-pages.mjs";'
      );
    } finally {
      await fs.promises.rm(tmp, { recursive: true, force: true });
    }
  });
});

describe('worker core chunk rewrites', () => {
  const workerCorePlaceholderCode = () =>
    `import { setPlatform, _deserialize } from "${QWIK_WORKER_CORE_SENTINEL}";`;

  test('rewrites worker core placeholders to relative build chunks from browser workers', () => {
    const resolver = createBuildWorkerCoreChunkResolver('build/qwik-worker-core-abcd.js');
    const code = workerCorePlaceholderCode();
    const rewritten = rewriteWorkerCorePlaceholders(code, () => resolver('assets/worker-1234.js'));

    assert.equal(
      rewritten,
      'import { setPlatform, _deserialize } from "../build/qwik-worker-core-abcd.js";'
    );
  });

  test('rewrites worker core placeholders to relative build chunks from node workers', () => {
    const resolver = createBuildWorkerCoreChunkResolver('build/qwik-worker-core-abcd.js');
    const code = workerCorePlaceholderCode();
    const rewritten = rewriteWorkerCorePlaceholders(code, () =>
      resolver('assets/worker.node-1234.js')
    );

    assert.equal(
      rewritten,
      'import { setPlatform, _deserialize } from "../build/qwik-worker-core-abcd.js";'
    );
  });

  test('rewrites worker core placeholders with same-directory relative imports', () => {
    const resolver = createBuildWorkerCoreChunkResolver('build/qwik-worker-core-abcd.js');
    const code = workerCorePlaceholderCode();
    const rewritten = rewriteWorkerCorePlaceholders(code, () => resolver('build/worker-1234.js'));

    assert.equal(
      rewritten,
      'import { setPlatform, _deserialize } from "./qwik-worker-core-abcd.js";'
    );
  });
});

describe('qwik libraries as server externals', () => {
  const writeInstalledPackage = async (
    fs: typeof import('node:fs'),
    root: string,
    name: string,
    pkg: Record<string, unknown>
  ) => {
    const dir = path.join(root, 'node_modules', name);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(
      path.join(dir, 'package.json'),
      JSON.stringify({ name, qwik: './index.qwik.mjs', ...pkg })
    );
  };

  const createExternalsPlugin = async () =>
    (qwikVite({ optimizerOptions: mockOptimizerOptions() }) as any)[2];

  const runConfigHook = async (
    root: string,
    command: 'build' | 'serve',
    nodeEnv: string,
    externalsPlugin?: any
  ) => {
    externalsPlugin ||= await createExternalsPlugin();
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = nodeEnv;
    try {
      return await externalsPlugin.config.handler({ root }, { command });
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
    }
  };

  test('only builds that bundle the development core bundle the libraries', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'qwik-vite-externals-'));
    try {
      await fs.promises.writeFile(
        path.join(root, 'package.json'),
        JSON.stringify({
          name: 'app',
          dependencies: { 'core-lib': '*', 'plain-dep': '*' },
          devDependencies: { 'dev-lib': '*' },
        })
      );
      await writeInstalledPackage(fs, root, 'core-lib', {
        peerDependencies: { '@qwik.dev/core': '*' },
      });
      await writeInstalledPackage(fs, root, 'dev-lib', {
        devDependencies: { '@qwik.dev/core': '*' },
      });
      await writeInstalledPackage(fs, root, 'plain-dep', { qwik: undefined });
      const libraries = ['core-lib', 'dev-lib'];

      // A production build leaves externals to Vite's defaults and the user's config
      const production = await runConfigHook(root, 'build', 'production');
      assert.deepEqual([...production.optimizeDeps.exclude].sort(), libraries);
      assert.deepEqual(production.ssr.noExternal, []);

      // The dev server and development builds bundle the development core, so every library too
      const devServer = await runConfigHook(root, 'serve', 'development');
      assert.deepEqual([...devServer.ssr.noExternal].sort(), libraries);
      const devBuild = await runConfigHook(root, 'build', 'development');
      assert.deepEqual([...devBuild.ssr.noExternal].sort(), libraries);
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });

  test('warns when a production server could not load an external library', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'qwik-vite-externals-'));
    try {
      await fs.promises.writeFile(
        path.join(root, 'package.json'),
        JSON.stringify({
          name: 'app',
          dependencies: {
            '@qwik.dev/core': '*',
            'ok-lib': '*',
            'nested-lib': '*',
            'v1-lib': '*',
            'v1-dev-lib': '*',
          },
          devDependencies: { 'dev-lib': '*' },
        })
      );
      await writeInstalledPackage(fs, root, '@qwik.dev/core', { version: '2.0.0' });
      const qwik2Peer = { peerDependencies: { '@qwik.dev/core': '*' } };
      await writeInstalledPackage(fs, root, 'ok-lib', qwik2Peer);
      await writeInstalledPackage(fs, root, 'dev-lib', qwik2Peer);
      await writeInstalledPackage(fs, root, 'nested-lib', qwik2Peer);
      await writeInstalledPackage(
        fs,
        path.join(root, 'node_modules', 'nested-lib'),
        '@qwik.dev/core',
        {
          version: '2.0.0-beta.1',
        }
      );
      await writeInstalledPackage(fs, root, 'v1-lib', {
        peerDependencies: { '@builder.io/qwik': '*' },
      });
      // Like @auth/qwik, which only lists Qwik 1 as a devDependency
      await writeInstalledPackage(fs, root, 'v1-dev-lib', {
        devDependencies: { '@builder.io/qwik': '*' },
      });

      const externalsPlugin = await createExternalsPlugin();
      await runConfigHook(root, 'build', 'production', externalsPlugin);
      externalsPlugin.configResolved({ root });
      const warningsFor = async (library: string, environmentName = 'ssr') => {
        const warnings: string[] = [];
        const context = {
          environment: { name: environmentName, config: { consumer: 'server' } },
          resolve: async (id: string) => ({ id, external: true }),
          warn: (message: string) => warnings.push(message),
        };
        const importer = path.join(root, 'src', 'entry.ssr.tsx');
        await externalsPlugin.resolveId.handler.call(context, library, importer, {});
        return warnings;
      };

      assert.deepEqual(await warningsFor('ok-lib'), []);
      const [devWarning] = await warningsFor('dev-lib');
      assert.match(devWarning, /imports dev-lib at runtime.*"devDependencies"/);
      const [nestedWarning] = await warningsFor('nested-lib');
      assert.match(nestedWarning, /@qwik\.dev\/core 2\.0\.0-beta\.1, while the app uses 2\.0\.0/);
      const [v1Warning] = await warningsFor('v1-lib');
      assert.match(v1Warning, /built with Qwik 1/);
      const [v1DevWarning] = await warningsFor('v1-dev-lib');
      assert.match(v1DevWarning, /built with Qwik 1/);
      // Static site generation runs during the build, with devDependencies installed
      assert.deepEqual(await warningsFor('dev-lib', 'ssg'), []);
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });

  test('bundles JSR Qwik libraries and optimizes their source modules', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'qwik-vite-externals-'));
    try {
      await fs.promises.writeFile(
        path.join(root, 'package.json'),
        JSON.stringify({
          name: 'app',
          dependencies: { '@jsr/greet__lib': '*', 'plain-lib': '*', 'helper-lib': '*' },
        })
      );
      await writeInstalledPackage(fs, root, '@jsr/greet__lib', {
        peerDependencies: { '@qwik.dev/core': '*' },
        dependencies: { '@jsr/deep__lib': '*' },
      });
      await writeInstalledPackage(fs, root, 'plain-lib', {
        peerDependencies: { '@qwik.dev/core': '*' },
      });
      // A non-Qwik dependency can carry a JSR Qwik package deeper in the graph
      await writeInstalledPackage(fs, root, 'helper-lib', {
        qwik: undefined,
        dependencies: { '@jsr/deep__lib': '*' },
      });
      await writeInstalledPackage(fs, root, '@jsr/deep__lib', {
        peerDependencies: { '@qwik.dev/core': '*' },
      });

      const [prePlugin, , externalsFactory] = qwikVite({
        optimizerOptions: mockOptimizerOptions(),
      }) as any[];
      const externalsPlugin = await externalsFactory;
      // JSR packages distribute source keeping `$()`, so even a production build bundles them
      const production = await runConfigHook(root, 'build', 'production', externalsPlugin);
      assert.deepEqual([...production.resolve.noExternal].sort(), [
        '@jsr/deep__lib',
        '@jsr/greet__lib',
      ]);
      // Every discovered package keeps its source out of dep optimization
      assert.deepEqual([...production.optimizeDeps.exclude].sort(), [
        '@jsr/deep__lib',
        '@jsr/greet__lib',
        'plain-lib',
      ]);

      let generateCacheKey: (ctx: { id: string }) => string | false | undefined = () => '';
      prePlugin.configureVitest({
        defineCacheKeyGenerator: (generator: typeof generateCacheKey) =>
          (generateCacheKey = generator),
      });
      const isCompiled = (id: string) => generateCacheKey({ id }) === false;
      assert.isTrue(isCompiled(path.join(root, 'node_modules', '@jsr/greet__lib', 'index.js')));
      // Transitive JSR Qwik packages are optimized too
      assert.isTrue(isCompiled(path.join(root, 'node_modules', '@jsr/deep__lib', 'index.js')));
      // Non-JSR libraries only get their prebuilt `.qwik.mjs` output optimized
      assert.isFalse(isCompiled(path.join(root, 'node_modules', 'plain-lib', 'index.js')));
      assert.isTrue(isCompiled(path.join(root, 'node_modules', 'plain-lib', 'index.qwik.mjs')));
      assert.isFalse(isCompiled(path.join(root, 'node_modules', 'helper-lib', 'index.js')));
      // Non-js files are never optimized
      assert.isFalse(isCompiled(path.join(root, 'node_modules', '@jsr/greet__lib', 'styles.css')));
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });

  test.skipIf(process.platform === 'win32')(
    'optimizes JSR library modules under their resolved install paths',
    async () => {
      const fs = await import('node:fs');
      const os = await import('node:os');
      const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'qwik-vite-externals-'));
      try {
        await fs.promises.writeFile(
          path.join(root, 'package.json'),
          JSON.stringify({ name: 'app', dependencies: { '@jsr/greet__lib': '*' } })
        );
        // A pnpm-style install: the store keeps the real package, node_modules only symlinks to it
        await writeInstalledPackage(
          fs,
          path.join(root, 'node_modules', '.pnpm', '@jsr+greet__lib@1.0.0'),
          '@jsr/greet__lib',
          { peerDependencies: { '@qwik.dev/core': '*' } }
        );
        const storeDir = path.join(
          root,
          'node_modules',
          '.pnpm',
          '@jsr+greet__lib@1.0.0',
          'node_modules',
          '@jsr',
          'greet__lib'
        );
        const linkDir = path.join(root, 'node_modules', '@jsr');
        await fs.promises.mkdir(linkDir, { recursive: true });
        await fs.promises.symlink(storeDir, path.join(linkDir, 'greet__lib'), 'dir');

        const [prePlugin, , externalsFactory] = qwikVite({
          optimizerOptions: mockOptimizerOptions(),
        }) as any[];
        const externalsPlugin = await externalsFactory;
        await runConfigHook(root, 'build', 'production', externalsPlugin);

        let generateCacheKey: (ctx: { id: string }) => string | false | undefined = () => '';
        prePlugin.configureVitest({
          defineCacheKeyGenerator: (generator: typeof generateCacheKey) =>
            (generateCacheKey = generator),
        });
        const isCompiled = (id: string) => generateCacheKey({ id }) === false;
        // Modules match both the install path and the resolved store path behind the symlink
        assert.isTrue(isCompiled(path.join(root, 'node_modules', '@jsr/greet__lib', 'index.js')));
        assert.isTrue(isCompiled(path.join(storeDir, 'index.js')));
        // A store copy the dependency scan never identified stays outside the optimizer
        assert.isFalse(
          isCompiled(
            path.join(
              root,
              'node_modules',
              '.pnpm',
              '@jsr+unused@1.0.0',
              'node_modules',
              '@jsr',
              'unused',
              'index.js'
            )
          )
        );
      } finally {
        await fs.promises.rm(root, { recursive: true, force: true });
      }
    }
  );

  test('bundles JSR Qwik libraries installed under npm aliases', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'qwik-vite-externals-'));
    try {
      // e.g. "@yozora-tech/qfluent": "npm:@jsr/yozora-tech__qfluent@^0.1.4"
      await fs.promises.writeFile(
        path.join(root, 'package.json'),
        JSON.stringify({
          name: 'app',
          dependencies: { '@yozora-tech/qfluent': 'npm:@jsr/yozora-tech__qfluent@^0.1.4' },
        })
      );
      // The alias sets the install path while the package keeps its @jsr name;
      // JSR source distributions list core as a plain dependency
      await writeInstalledPackage(fs, root, '@yozora-tech/qfluent', {
        name: '@jsr/yozora-tech__qfluent',
        qwik: undefined,
        dependencies: { '@fluent/bundle': '^0.19.1', '@qwik.dev/core': '^2.0.0-rc.5' },
      });
      await writeInstalledPackage(fs, root, '@fluent/bundle', { qwik: undefined });
      await writeInstalledPackage(fs, root, '@qwik.dev/core', {
        qwik: undefined,
        version: '2.0.0-rc.5',
      });

      const [prePlugin, , externalsFactory] = qwikVite({
        optimizerOptions: mockOptimizerOptions(),
      }) as any[];
      const externalsPlugin = await externalsFactory;
      const production = await runConfigHook(root, 'build', 'production', externalsPlugin);
      // Everything keys off the alias name the app imports, not the @jsr package name
      assert.deepEqual(production.resolve.noExternal, ['@yozora-tech/qfluent']);
      assert.deepEqual(production.optimizeDeps.exclude, ['@yozora-tech/qfluent']);

      let generateCacheKey: (ctx: { id: string }) => string | false | undefined = () => '';
      prePlugin.configureVitest({
        defineCacheKeyGenerator: (generator: typeof generateCacheKey) =>
          (generateCacheKey = generator),
      });
      const isCompiled = (id: string) => generateCacheKey({ id }) === false;
      assert.isTrue(
        isCompiled(path.join(root, 'node_modules', '@yozora-tech', 'qfluent', 'src', 'mod.js'))
      );
      // Plain npm dependencies of the library stay outside the optimizer
      assert.isFalse(isCompiled(path.join(root, 'node_modules', '@fluent', 'bundle', 'index.js')));
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });
});

test('opts Qwik-compiled modules out of the vitest module cache', () => {
  const plugin = getPlugin({ optimizerOptions: mockOptimizerOptions() }) as any;
  let generateCacheKey: (ctx: { id: string }) => string | false | undefined = () => '';
  plugin.configureVitest({
    defineCacheKeyGenerator: (generator: typeof generateCacheKey) => (generateCacheKey = generator),
  });

  assert.equal(generateCacheKey({ id: '/app/src/routes/index.tsx' }), false);
  assert.equal(generateCacheKey({ id: '/app/node_modules/lib/index.qwik.mjs' }), false);
  assert.notEqual(generateCacheKey({ id: '/app/node_modules/lodash/index.js' }), false);
});

const cacheKeyFor = (opts: QwikVitePluginOptions) => {
  const [plugin] = qwikVite(opts) as any[];
  let generateCacheKey: (ctx: { id: string }) => string | false | undefined = () => '';
  plugin.configureVitest({
    defineCacheKeyGenerator: (generator: typeof generateCacheKey) => (generateCacheKey = generator),
  });
  return generateCacheKey;
};

test('leaves unrelated JSR packages outside the optimizer', () => {
  const generateCacheKey = cacheKeyFor({ optimizerOptions: mockOptimizerOptions() });
  // No dependency scan identified these install paths
  assert.notEqual(
    generateCacheKey({
      id: '/app/node_modules/.pnpm/@jsr+greet__lib@1.0.0/node_modules/@jsr/greet__lib/index.js',
    }),
    false
  );
  assert.notEqual(generateCacheKey({ id: '/app/node_modules/@jsr/greet__lib/index.js' }), false);
});

test('optimizes modules marked by optimizerOptions.isLibraryModule', () => {
  const generateCacheKey = cacheKeyFor({
    optimizerOptions: {
      ...mockOptimizerOptions(),
      isLibraryModule: (pathId: string) => pathId.startsWith('/app/vendor/'),
    },
  });
  assert.equal(generateCacheKey({ id: '/app/vendor/widget.js' }), false);
  assert.notEqual(generateCacheKey({ id: '/app/src/widget.js' }), false);
  // the prebuilt library rule still applies alongside the user hook
  assert.equal(generateCacheKey({ id: '/app/node_modules/prebuilt/index.qwik.mjs' }), false);
});

test('keys cached modules by the experimental flags the transform bakes in', async () => {
  const keyFor = async (experimental: string[]) => {
    const plugin = getPlugin({ optimizerOptions: mockOptimizerOptions(), experimental } as any);
    await plugin.config.call(configHookPluginContext, {}, { command: 'serve', mode: 'test' });
    let generateCacheKey: (ctx: { id: string }) => string | false | undefined = () => '';
    plugin.configureVitest({
      defineCacheKeyGenerator: (generator: typeof generateCacheKey) =>
        (generateCacheKey = generator),
    });
    return generateCacheKey({ id: '/app/node_modules/@qwik.dev/core/dist/serializer.mjs' });
  };

  assert.notEqual(await keyFor(['binaryState']), await keyFor([]));
});

test('supports vitest 4 cache key generator name and older vitest without one', () => {
  const plugin = getPlugin({ optimizerOptions: mockOptimizerOptions() }) as any;
  let generateCacheKey: (ctx: { id: string }) => string | false | undefined = () => '';
  plugin.configureVitest({
    experimental_defineCacheKeyGenerator: (generator: typeof generateCacheKey) =>
      (generateCacheKey = generator),
  });

  assert.equal(generateCacheKey({ id: '/app/src/routes/index.tsx' }), false);
  assert.doesNotThrow(() => plugin.configureVitest({}));
});
