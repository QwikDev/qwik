import path, { resolve } from 'node:path';
import {
  normalizeRolldownOutputObject,
  qwikRolldown,
  type QwikRolldownPluginOptions,
} from './rolldown';
import type { Rolldown } from 'vite';
import type { OptimizerOptions, SegmentAnalysis } from '../types';
import { createQwikPlugin, type NormalizedQwikPluginOptions } from './plugin';
import { assert, describe, expect, test, vi } from 'vitest';
import { normalizePath } from '../../../qwik/src/testing/util';
import { flattenToChunkName, shortenChunkName } from './vite-utils';

const cwd = process.cwd();

function mockOptimizerOptions(): OptimizerOptions {
  return {
    sys: {
      cwd: () => process.cwd(),
      env: 'node',
      os: process.platform,
      dynamicImport: async (path) => import(path),
      strictDynamicImport: async (path) => import(path),
      path: path as any,
    },
    binding: { mockBinding: true },
  };
}

test('rolldown default input options, client', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  };
  const plugin = qwikRolldown(initOpts);
  const rolldownInputOpts: Rolldown.InputOptions = await plugin.options!({});

  assert.deepEqual((rolldownInputOpts.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'root')),
  ]);
});

test('rolldown default input options, ssr', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    target: 'ssr',
  } as any;
  const plugin = qwikRolldown(initOpts);
  const rolldownInputOpts: Rolldown.InputOptions = await plugin.options!({});
  const opts: NormalizedQwikPluginOptions = plugin.api.getOptions();

  assert.deepEqual(rolldownInputOpts.treeshake, undefined);
  assert.deepEqual((rolldownInputOpts.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'entry.ssr')),
  ]);
  assert.deepEqual((opts.input as string[]).map(normalizePath), [
    normalizePath(resolve(cwd, 'src', 'entry.ssr')),
  ]);
});

test('rolldown default set input options, ssr', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    target: 'ssr',
  } as any;
  const plugin = qwikRolldown(initOpts);
  const input = normalizePath(resolve(cwd, 'src', 'my.ssr.tsx'));
  const rolldownInputOpts: Rolldown.InputOptions = await plugin.options!({
    input,
  });
  const opts: NormalizedQwikPluginOptions = plugin.api.getOptions();
  assert.deepEqual(rolldownInputOpts.treeshake, undefined);
  assert.deepEqual(rolldownInputOpts.input, [input]);
  assert.deepEqual(opts.input, [input]);
});

test('rolldown default output options, client', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  } as any;
  const plugin = qwikRolldown(initOpts);
  await plugin.options!({});
  const rolldownOutputOpts: Rolldown.OutputOptions = await plugin.outputOptions!({});

  assert.deepEqual(rolldownOutputOpts.dir, normalizePath(resolve(cwd, 'dist')));
  assert.deepEqual(rolldownOutputOpts.format, 'es');
});

test('rolldown default output options, ssr', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    target: 'ssr',
  } as any;
  const plugin = qwikRolldown(initOpts);
  await plugin.options!({});
  const rolldownOutputOpts: Rolldown.OutputOptions = await plugin.outputOptions!({
    format: 'cjs',
  });

  assert.deepEqual(rolldownOutputOpts.dir, normalizePath(resolve(cwd, 'server')));
  assert.deepEqual(rolldownOutputOpts.exports, 'auto');
});

test('rolldown input, default', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
  } as any;
  const plugin = qwikRolldown(initOpts);
  await plugin.options!({});

  const opts: NormalizedQwikPluginOptions = plugin.api.getOptions();
  assert.deepEqual(opts.target, 'client');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(opts.entryStrategy, { type: 'segment' });
  assert.deepEqual(opts.rootDir, normalizePath(cwd));
  assert.deepEqual(opts.srcDir, normalizePath(resolve(cwd, 'src')));
});

test('rolldown input, client default', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    target: 'client',
  } as any;
  const plugin = qwikRolldown(initOpts);
  await plugin.options!({});

  const opts: NormalizedQwikPluginOptions = plugin.api.getOptions();
  assert.deepEqual(opts.target, 'client');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(opts.entryStrategy, { type: 'segment' });
});

test('rolldown input, client/production default', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    target: 'client',
    buildMode: 'production',
  } as any;
  const plugin = qwikRolldown(initOpts);
  await plugin.options!({});

  const opts: NormalizedQwikPluginOptions = plugin.api.getOptions();
  assert.deepEqual(opts.target, 'client');
  assert.deepEqual(opts.buildMode, 'production');
  assert.deepEqual(opts.entryStrategy, { type: 'smart' });
});

test('rolldown input, ssr/development default', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    target: 'ssr',
    buildMode: 'development',
  } as any;
  const plugin = qwikRolldown(initOpts);
  await plugin.options!({});

  const opts: NormalizedQwikPluginOptions = plugin.api.getOptions();
  assert.deepEqual(opts.target, 'ssr');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(opts.entryStrategy, { type: 'hoist' });
});

test('rolldown input, ssr/production default', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    target: 'ssr',
    buildMode: 'production',
  } as any;
  const plugin = qwikRolldown(initOpts);
  await plugin.options!({});

  const opts: NormalizedQwikPluginOptions = plugin.api.getOptions();
  assert.deepEqual(opts.target, 'ssr');
  assert.deepEqual(opts.buildMode, 'production');
  assert.deepEqual(opts.entryStrategy, { type: 'hoist' });
});

test('rolldown input, lib/production default', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    target: 'lib',
    buildMode: 'production',
  } as any;
  const plugin = qwikRolldown(initOpts);
  await plugin.options!({});

  const opts: NormalizedQwikPluginOptions = plugin.api.getOptions();
  assert.deepEqual(opts.target, 'lib');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(opts.entryStrategy, { type: 'inline' });
});

test('rolldown input, forceFullBuild true', async () => {
  const initOpts = {
    optimizerOptions: mockOptimizerOptions(),
    target: 'ssr',
    buildMode: 'development',
  } as any;
  const plugin = qwikRolldown(initOpts);
  await plugin.options!({});

  const opts: NormalizedQwikPluginOptions = plugin.api.getOptions();
  assert.deepEqual(opts.target, 'ssr');
  assert.deepEqual(opts.buildMode, 'development');
  assert.deepEqual(opts.entryStrategy, { type: 'hoist' });
});

type CodeSplitting = Exclude<Rolldown.OutputOptions['codeSplitting'], boolean | undefined>;

async function clientCodeSplitting(output: Rolldown.OutputOptions) {
  const plugin = qwikRolldown({ optimizerOptions: mockOptimizerOptions() });
  await plugin.options!({});
  const outputOpts: Rolldown.OutputOptions = await plugin.outputOptions!(output);
  return outputOpts.codeSplitting as CodeSplitting;
}

test.each([undefined, { click123: 'manual_click', visible123: 'manual_visible' }])(
  'smart groups by entry and honours manual groups (%s)',
  async (manual) => {
    const plugin = qwikRolldown({
      optimizerOptions: mockOptimizerOptions(),
      entryStrategy: { type: 'smart', manual },
    });
    await plugin.options!({});
    const output = (await plugin.outputOptions!({})) as Rolldown.OutputOptions;
    const groups = (output.codeSplitting as CodeSplitting).groups!;
    const name = groups[2].name as Rolldown.CodeSplittingNameFunction;
    const ctx = {
      getModuleInfo: () => ({
        meta: {
          segment: {
            hash: 'click123',
            canonicalFilename: 'app.tsx_App_component_click_click123',
            ctxName: 'event$',
            ctxKind: 'function',
            entry: 'app.tsx_entry_App',
          },
        },
      }),
    } as any;
    assert.equal(name('/src/click.js', ctx), manual?.click123 ?? 'app.tsx_entry_App');
    ctx.getModuleInfo = () => ({
      meta: {
        segment: {
          hash: 'computed123',
          ctxName: 'useComputed$',
          ctxKind: 'function',
          entry: 'app.tsx_entry_App',
        },
      },
    });
    assert.equal(name('/src/computed.js', ctx), 'app.tsx_entry_App');
    ctx.getModuleInfo = () => ({
      meta: {
        segment: {
          hash: 'visible123',
          ctxName: 'useVisibleTask$',
          entry: 'app.tsx_entry_App',
        },
      },
    });
    assert.equal(name('/src/visible.js', ctx), manual?.visible123 ?? 'app.tsx_entry_App');
    ctx.getModuleInfo = () => ({
      meta: { segment: { hash: 'read123', ctxName: '$', ctxKind: 'function', entry: null } },
    });
    assert.equal(name('/src/read.js', ctx), null);
  }
);

test('smart rendering never imports a future interaction library through bundler helpers', async () => {
  const plugin = qwikRolldown({
    optimizerOptions: mockOptimizerOptions(),
    entryStrategy: { type: 'smart' },
  });
  await plugin.options!({});
  const output = (await plugin.outputOptions!({})) as Rolldown.OutputOptions;
  const source: Record<string, string> = {
    main: `import('render').then(console.log); import('click').then(console.log);`,
    render: `export const value = 1; export const self = () => import('render');`,
    click: `export { default } from 'heavy-library';`,
    'heavy-library': `exports.feature = () => console.log('future interaction');`,
  };
  const { rolldown } = await import('rolldown');
  const build = await rolldown({
    input: 'main',
    preserveEntrySignatures: 'allow-extension',
    plugins: [
      {
        name: 'fixture',
        resolveId: (id) => (id in source ? id : null),
        load: (id) =>
          id in source
            ? {
                code: source[id],
                meta:
                  id === 'render' || id === 'click'
                    ? {
                        segment: {
                          hash: id,
                          canonicalFilename: `app.tsx_App_component_${id}`,
                          ctxName: id === 'render' ? 'component$' : 'event$',
                          entry: id === 'render' ? 'app.tsx_render_App' : 'app.tsx_entry_App',
                        },
                      }
                    : {},
              }
            : null,
      },
    ],
  });
  try {
    const { output: chunks } = await build.generate({
      format: 'es',
      codeSplitting: output.codeSplitting,
    });
    const byName = new Map(
      chunks.filter((chunk) => chunk.type === 'chunk').map((chunk) => [chunk.fileName, chunk])
    );
    const render = [...byName.values()].find((chunk) => 'render' in chunk.modules)!;
    const visited = new Set<string>();
    const visit = (name: string) => {
      if (visited.has(name)) {
        return;
      }
      visited.add(name);
      const chunk = byName.get(name)!;
      expect(Object.keys(chunk.modules)).not.toContain('heavy-library');
      chunk.imports.forEach(visit);
    };
    visit(render.fileName);
  } finally {
    await build.close();
  }
});

test.each(
  [
    { tsOptimizer: true, minify: false },
    { tsOptimizer: false, minify: false },
    { tsOptimizer: true, minify: true },
    { tsOptimizer: false, minify: true },
  ].flatMap((options) =>
    (['native', 'win32'] as const).map((pathStyle) => ({ ...options, pathStyle }))
  )
)(
  'smart separates client-only code ($tsOptimizer, $minify, $pathStyle)',
  async ({ tsOptimizer, minify, pathStyle }) => {
    const fixturePath = pathStyle === 'win32' ? path.win32 : path;
    const rootDir = normalizePath(resolve(cwd, 'fixture'));
    const srcDir = `${rootDir}/src`;
    const clientFeatureId = `${srcDir}/client-feature`;
    const plugin = createQwikPlugin({ tsOptimizer });
    await plugin.init();
    await plugin.normalizeOptions({
      target: 'client',
      buildMode: 'production',
      entryStrategy: { type: 'smart' },
      rootDir,
      srcDir,
    });
    const parent = `${srcDir}/app.tsx`;
    const transformed = await plugin.transform(
      { addWatchFile() {}, emitFile() {} } as any,
      `import { $, component$, event$, useTask$, useVisibleTask$ as visible } from '@qwik.dev/core';
     import { clientFeature } from './client-feature';
     function useCustomHook() {
       const value = 1;
       useTask$(() => console.log('shared', value));
       visible(() => clientFeature(value));
       return event$(() => clientFeature(value));
     }
     export const App = component$(() => {
       const value = 1;
       const read = $(() => value);
       read();
       const click = useCustomHook();
       return <>
         <button onClick$={click}>ready</button>
         <button onClick$={() => clientFeature(value)}>inline</button>
       </>;
     });`,
      parent
    );
    const modules = new Map<string, any>([[parent, transformed]]);
    for (const id of transformed!.meta!.qwikdeps) {
      modules.set(id, await plugin.load({} as any, id));
    }
    const { rolldown } = await import('rolldown');
    const build = await rolldown({
      input: [...modules.keys()],
      external: (id) => id.startsWith('@qwik.dev/'),
      preserveEntrySignatures: 'allow-extension',
      plugins: [
        {
          name: 'custom-hook-fixture',
          resolveId(id, importer) {
            const resolved = normalizePath(
              id.startsWith('.') ? fixturePath.resolve(fixturePath.dirname(importer!), id) : id
            );
            if (modules.has(resolved)) {
              return resolved;
            }
            if (resolved === clientFeatureId) {
              return resolved;
            }
            return null;
          },
          load(id) {
            if (id === clientFeatureId) {
              return 'exports.clientFeature = () => "CLIENT_ONLY_HEAVY";';
            }
            return modules.get(id);
          },
        },
      ],
    });
    try {
      const { output } = await build.generate({
        format: 'es',
        minify,
        codeSplitting: { ...plugin.codeSplitting(), includeDependenciesRecursively: false },
      });
      const chunks = output.filter((chunk) => chunk.type === 'chunk');
      const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
      const componentId = [...modules].find(
        ([, output]) => output?.meta?.segment?.ctxName === 'component$'
      )![0];
      const render = chunks.find((chunk) => componentId in chunk.modules)!;
      const readId = [...modules].find(([, output]) => output?.meta?.segment?.ctxName === '$')![0];
      expect(readId in render.modules).toBe(false);
      const visited = new Set<string>();
      const visit = (file: string) => {
        if (visited.has(file)) {
          return;
        }
        visited.add(file);
        const chunk = byName.get(file);
        if (!chunk) {
          return;
        }
        expect(Object.keys(chunk.modules)).not.toContain(clientFeatureId);
        chunk.imports.forEach(visit);
      };
      visit(render.fileName);
      expect(chunks.some((chunk) => chunk.code.includes('CLIENT_ONLY_HEAVY'))).toBe(true);
    } finally {
      await build.close();
    }
  }
);

async function buildSmartDebugClient(
  tsOptimizer: boolean,
  sources: Record<string, string>,
  inputs = Object.keys(sources)
) {
  const debugLog = vi.spyOn(console, 'debug').mockImplementation(() => {});
  const srcDir = normalizePath(resolve(cwd, 'fixture', 'src'));
  const plugin = createQwikPlugin({ tsOptimizer });
  await plugin.init();
  await plugin.normalizeOptions({
    target: 'client',
    buildMode: 'production',
    debug: true,
    entryStrategy: { type: 'smart' },
    rootDir: path.dirname(srcDir),
    srcDir,
  });
  const files = new Map(Object.entries(sources).map(([file, code]) => [`${srcDir}/${file}`, code]));
  const segments = new Map<string, SegmentAnalysis>();
  const { rolldown } = await import('rolldown');
  const build = await rolldown({
    input: inputs.map((file) => `${srcDir}/${file}`),
    external: (id) => id.startsWith('@qwik.dev/'),
    preserveEntrySignatures: 'allow-extension',
    plugins: [
      {
        name: 'qwik-fixture',
        resolveId: (id, importer) => {
          if (!importer) {
            return id;
          }
          return id.startsWith('.')
            ? normalizePath(path.resolve(path.dirname(importer), id))
            : null;
        },
        async load(id) {
          if (files.has(id)) {
            return files.get(id);
          }
          const segment = await plugin.load(this as any, id);
          segments.set(id, segment!.meta!.segment);
          return segment;
        },
        transform(code, id) {
          return files.has(id) ? plugin.transform(this as any, code, id) : null;
        },
      },
    ],
  });
  try {
    const { output } = await build.generate(normalizeRolldownOutputObject(plugin, {}));
    const chunks = output.filter((chunk) => chunk.type === 'chunk');
    const segmentChunks = [...segments].map(([id, segment]) => ({
      segment,
      fileName: chunks.find((chunk) => id in chunk.modules)?.fileName,
    }));
    return { chunks, segmentChunks };
  } finally {
    await build.close();
    debugLog.mockRestore();
  }
}

async function readableChunkFileNames(
  options: Pick<QwikRolldownPluginOptions, 'buildMode' | 'debug'>
) {
  const plugin = qwikRolldown({ optimizerOptions: mockOptimizerOptions(), ...options });
  await plugin.options!({});
  const output: Rolldown.OutputOptions = await plugin.outputOptions!({});
  return output.chunkFileNames as (chunk: Rolldown.PreRenderedChunk) => string;
}

test.each([true, false])(
  'smart builds a render chunk that holds only the render segment and its styles (tsOptimizer: %s)',
  async (tsOptimizer) => {
    const { chunks, segmentChunks } = await buildSmartDebugClient(tsOptimizer, {
      'app.tsx': `import { $, component$, useComputed$, useSignal, useStylesScoped$, useTask$ } from '@qwik.dev/core';
       export const App = component$(() => {
         useStylesScoped$('.app { color: red }');
         const count = useSignal(0);
         const double = useComputed$(() => count.value * 2);
         const reset = $(() => (count.value = 0));
         useTask$(({ track }) => console.log(track(count)));
         return <>
           <button onClick$={() => count.value++}>{double.value}</button>
           <button onClick$={reset}>reset</button>
         </>;
       });`,
    });
    const ctxNamesIn = (fileName: string) =>
      segmentChunks
        .filter((segmentChunk) => segmentChunk.fileName === fileName)
        .map(({ segment }) => segment.ctxName)
        .sort();
    const chunkOf = (ctxName: string) =>
      segmentChunks.find(({ segment }) => segment.ctxName === ctxName)!.fileName!;
    const renderChunk = chunkOf('component$');
    const interactionChunk = chunkOf('useTask$');

    expect(ctxNamesIn(renderChunk)).toEqual(['component$', 'useStylesScoped$']);
    expect(ctxNamesIn(interactionChunk)).toEqual(['$', 'onClick$', 'useComputed$', 'useTask$']);
    expect(chunks.find((chunk) => chunk.fileName === renderChunk)!.imports).not.toContain(
      interactionChunk
    );
  }
);

describe('debug chunk names', () => {
  test.each([true, false])(
    'names smart chunks after their group (tsOptimizer: %s)',
    async (tsOptimizer) => {
      const { segmentChunks } = await buildSmartDebugClient(tsOptimizer, {
        'app.tsx': `import { $, component$, event$, useSignal, useVisibleTask$ } from '@qwik.dev/core';
         export const App = component$(() => {
           const count = useSignal(0);
           const reset = $(() => (count.value = 0));
           const log = event$(() => console.log(count.value));
           useVisibleTask$(() => console.log(count.value));
           return <>
             <button onClick$={() => count.value++}>increment</button>
             <button onClick$={reset}>reset</button>
             <button onClick$={log}>log</button>
           </>;
         });`,
      });
      const fileNamesOf = (ctxName: string) =>
        segmentChunks
          .filter(({ segment }) => segment.ctxName === ctxName)
          .map(({ fileName }) => fileName);

      expect(fileNamesOf('component$')).toEqual(['build/app.tsx_render_App.js']);
      expect(['$', 'event$', 'onClick$', 'useVisibleTask$'].flatMap(fileNamesOf)).toEqual(
        Array(4).fill('build/app.tsx_entry_App.js')
      );
    }
  );

  test.each([true, false])(
    "keeps same-named components' visible tasks in separate chunks (tsOptimizer: %s)",
    async (tsOptimizer) => {
      const page = `import { component$, useVisibleTask$ } from '@qwik.dev/core';
       export const Page = component$(() => {
         useVisibleTask$(() => console.log('one'));
         useVisibleTask$(() => console.log('two'));
         return <div />;
       });`;
      const { segmentChunks } = await buildSmartDebugClient(tsOptimizer, {
        'a/page.tsx': page,
        'b/page.tsx': page,
      });
      const visibleTasks = segmentChunks.filter(
        ({ segment }) => segment.ctxName === 'useVisibleTask$'
      );

      expect(visibleTasks).toHaveLength(4);
      expect(new Set(visibleTasks.map(({ segment }) => segment.displayName)).size).toBe(2);
      expect(new Set(visibleTasks.map(({ fileName }) => fileName)).size).toBe(2);
    }
  );

  test.each([true, false])(
    "keeps the smart chunk's name and groups a visible task's dependency into it (tsOptimizer: %s)",
    async (tsOptimizer) => {
      const { chunks, segmentChunks } = await buildSmartDebugClient(
        tsOptimizer,
        {
          'root.tsx': `export const load = () => import('./routes/page.tsx');`,
          'routes/page.tsx': `import { component$, useVisibleTask$ } from '@qwik.dev/core';
           import { confetti } from './confetti';
           export const Page = component$(() => {
             useVisibleTask$(() => confetti());
             return <div />;
           });`,
          'routes/confetti': `export const confetti = () => console.log('CONFETTI');`,
        },
        ['root.tsx']
      );
      const { segment, fileName } = segmentChunks.find(
        ({ segment }) => segment.ctxName === 'useVisibleTask$'
      )!;
      // The dependency joins the group chunk (issue #9882): left to the bundler it lands in the
      // segment's entry chunk, which cycles with the group chunk.
      const segmentChunk = chunks.find((chunk) =>
        Object.keys(chunk.modules).some(
          (id) => path.basename(id) === `${segment.canonicalFilename}.js`
        )
      )!;

      expect(fileName).toBe('build/routes-page.tsx_entry_Page.js');
      expect(
        Object.keys(segmentChunk.modules)
          .map((id) => path.basename(id))
          .sort()
      ).toEqual([segment.canonicalFilename + '.js', 'confetti'].sort());
      expect(
        chunks.find((chunk) => chunk.fileName === `build/${segment.canonicalFilename}-entry.js`)
      ).toBeUndefined();
    }
  );

  test.each(['core.qwik.mjs', 'core.prod.qwik.mjs', 'core.min.qwik.mjs'])(
    'names the chunk holding %s build/core.js',
    async (file) => {
      const chunkFileNames = await readableChunkFileNames({ buildMode: 'production', debug: true });
      const moduleIds = [`/app/node_modules/@qwik.dev/core/dist/${file}`];

      expect(chunkFileNames({ name: 'app', moduleIds } as any)).toBe('build/core.js');
    }
  );

  test('adds -entry to an entry chunk whose module lives in another chunk', async () => {
    const chunkFileNames = await readableChunkFileNames({ buildMode: 'production', debug: true });
    const name = 'app.tsx_App_component_button_q_e_click_abc123';
    const facadeModuleId = `/src/${name}.js`;

    expect(chunkFileNames({ name, facadeModuleId, moduleIds: ['/src/confetti.ts'] } as any)).toBe(
      `build/${name}-entry.js`
    );
    expect(chunkFileNames({ name, facadeModuleId, moduleIds: [facadeModuleId] } as any)).toBe(
      `build/${name}.js`
    );
  });

  test.each([
    { buildMode: 'production', debug: true },
    { buildMode: 'development', debug: false },
  ] as const)('shortens long chunk file names ($buildMode, debug: $debug)', async (options) => {
    const chunkFileNames = await readableChunkFileNames(options);
    const name = `app.tsx_App_component_${'div_'.repeat(60)}button_q_e_click_ppvuTaDoEGk`;

    expect(chunkFileNames({ name, moduleIds: [] } as any)).toBe(
      `build/${shortenChunkName(name)}.js`
    );
  });

  test('flattens, then shortens, long path-like chunk names', async () => {
    const chunkFileNames = await readableChunkFileNames({ buildMode: 'production', debug: true });
    const relativeName = `node_modules/.pnpm/${'@scope+lib@1.0.0_'.repeat(10)}/node_modules/@scope/lib/index.qwik.mjs_entry_Widget`;
    const fileName = chunkFileNames({ name: resolve(cwd, relativeName), moduleIds: [] } as any);

    expect(fileName).toBe(`build/${shortenChunkName(flattenToChunkName(relativeName))}.js`);
    expect(fileName.slice('build/'.length)).not.toContain('/');
  });
});

test('codeSplitting starts with the qwik groups and disables dependency recursion', async () => {
  const codeSplitting = await clientCodeSplitting({});

  assert.deepEqual(codeSplitting.includeDependenciesRecursively, false);
  assert.deepEqual(
    codeSplitting.groups!.map((group) => typeof group.name),
    ['string', 'string', 'function', 'function']
  );
  assert.deepEqual(codeSplitting.groups![0].name, 'qwik-preloader');
  assert.deepEqual(codeSplitting.groups![1].name, 'qwikloader');
  assert.deepEqual(
    codeSplitting
      .groups!.filter((group) => typeof group.name === 'function')
      .map((group) => group.debugName),
    ['qwik-segments', 'qwik-core']
  );
  assert.deepEqual(
    codeSplitting.groups!.map((group) => group.includeDependenciesRecursively),
    [false, false, false, false]
  );
});

test('codeSplitting appends the user groups after the qwik groups', async () => {
  const vendor = { name: 'vendor', test: /node_modules/ };
  const codeSplitting = await clientCodeSplitting({ codeSplitting: { groups: [vendor] } });

  assert.deepEqual(codeSplitting.groups!.length, 5);
  assert.deepEqual(codeSplitting.groups![4], vendor);
});

test('codeSplitting keeps the user top-level options without touching the qwik groups', async () => {
  const codeSplitting = await clientCodeSplitting({
    codeSplitting: { includeDependenciesRecursively: true, minSize: 20000 },
  });

  assert.deepEqual(codeSplitting.includeDependenciesRecursively, true);
  assert.deepEqual(codeSplitting.minSize, 20000);
  assert.deepEqual(
    codeSplitting.groups!.map((group) => group.includeDependenciesRecursively),
    [false, false, false, false]
  );
});

test('codeSplitting true is the default and keeps the qwik groups', async () => {
  const codeSplitting = await clientCodeSplitting({ codeSplitting: true });

  assert.deepEqual(codeSplitting.groups!.length, 4);
});

test('codeSplitting false throws', async () => {
  await expect(clientCodeSplitting({ codeSplitting: false })).rejects.toThrow(/lazy loading/);
});

describe("the qwikloader's and the preloader's groups", () => {
  const groupTakes = async (index: number, id: string) => {
    const group = (await clientCodeSplitting({})).groups![index];
    return typeof group.test === 'function' ? !!group.test(id) : group.test!.test(id);
  };

  test("take Qwik's own files: node_modules/@qwik.dev/core/dist/qwikloader.js and preloader.mjs each go to their group", async () => {
    const dist = '/app/node_modules/@qwik.dev/core/dist/';

    expect(await groupTakes(0, dist + 'preloader.mjs')).toBe(true);
    expect(await groupTakes(1, dist + 'qwikloader.js')).toBe(true);
  });

  test("leave a library's files of the same names alone: packages/core/dist/qwikloader.js and preloader.mjs match neither group", async () => {
    const dist = '/app/packages/core/dist/';

    expect(await groupTakes(0, dist + 'preloader.mjs')).toBe(false);
    expect(await groupTakes(1, dist + 'qwikloader.js')).toBe(false);
  });
});

describe("core's chunk group", () => {
  const getCoreGroup = async () => (await clientCodeSplitting({})).groups![3];
  const reExport = 'export { _run as s_2xRpqnukrhk } from "./core.min.qwik.mjs";';
  const getCoreChunkName = async (id: string, code = reExport) =>
    (
      (await getCoreGroup()).name as (
        id: string,
        ctx: { getModuleInfo: (id: string) => { code: string } }
      ) => string | null
    )(id, { getModuleInfo: () => ({ code }) });
  const dist = '/app/node_modules/@qwik.dev/core/dist/';

  test("puts core and its QRLs of imported functions in one chunk: core.min.qwik.mjs and its run_qrl_run, use_task_scheduleTask, bind_handlers_val, bind_handlers_chk, bind_handlers_res, use_resource_rsc and use_hmr_hmr segments all give 'qwik-core'", async () => {
    const ids = [
      'core.min.qwik.mjs',
      'core.min.qwik.mjs_run_qrl_run_2xRpqnukrhk.js',
      'core.min.qwik.mjs_use_task_scheduleTask_PyxKkEFlC7M.js',
      'core.min.qwik.mjs_bind_handlers_val_B2vU6UNE6y8.js',
      'core.min.qwik.mjs_bind_handlers_chk_VRJwCulekQc.js',
      'core.min.qwik.mjs_bind_handlers_res_NIxJWwqJ4ds.js',
      'core.min.qwik.mjs_use_resource_rsc_zIzd52N038I.js',
      'core.min.qwik.mjs_use_hmr_hmr_r0TGipmztEg.js',
    ];

    const names = await Promise.all(ids.map((id) => getCoreChunkName(dist + id)));

    expect(names).toEqual(ids.map(() => 'qwik-core'));
  });

  test("takes every build of core: core.qwik.mjs, core.min.qwik.mjs and core.prod.qwik.mjs give 'qwik-core'", async () => {
    const ids = ['core.qwik.mjs', 'core.min.qwik.mjs', 'core.prod.qwik.mjs'];

    const names = await Promise.all(ids.map((id) => getCoreChunkName(dist + id)));

    expect(names).toEqual(['qwik-core', 'qwik-core', 'qwik-core']);
  });

  test("finds core on Windows: a path with backslashes gives 'qwik-core'", async () => {
    const windowsDist = 'C:\\app\\node_modules\\@qwik.dev\\core\\dist\\';

    expect(await getCoreChunkName(windowsDist + 'core.min.qwik.mjs')).toBe('qwik-core');
    expect(
      await getCoreChunkName(windowsDist + 'core.min.qwik.mjs_run_qrl_run_2xRpqnukrhk.js')
    ).toBe('qwik-core');
  });

  test("leaves out core's QRLs that hold their own code: Each's useTask segment, whose code is `export const s_x = () => {}`, gives no chunk", async () => {
    expect(
      await getCoreChunkName(
        dist + 'core.min.qwik.mjs_Each_component_useTask_qbDzn8ZMo9Q.js',
        'export const s_qbDzn8ZMo9Q = () => {};'
      )
    ).toBeNull();
  });

  test("takes a file only when its id ends with core's file or one of its segments: core.min.qwik.mjs.evil.js gives no chunk", async () => {
    expect(await getCoreChunkName(dist + 'core.min.qwik.mjs.evil.js')).toBeNull();
    expect(await getCoreChunkName('/app/src/my-core.qwik.mjs')).toBeNull();
  });

  test("leaves an app file named like core out of core's chunk: src/probe-optional/core.qwik.mjs gives no chunk", async () => {
    expect(await getCoreChunkName('/app/src/probe-optional/core.qwik.mjs')).toBeNull();
  });

  test("leaves a library's file named like core out of core's chunk: a workspace library's packages/core/dist/core.qwik.mjs gives no chunk", async () => {
    expect(await getCoreChunkName('/app/packages/core/dist/core.qwik.mjs')).toBeNull();
  });

  test("takes Qwik's own build in the Qwik repo: packages/qwik/dist/core.min.qwik.mjs gives 'qwik-core'", async () => {
    expect(await getCoreChunkName('/qwik/packages/qwik/dist/core.min.qwik.mjs')).toBe('qwik-core');
  });

  test("wins over a segment's own group and over the app's own groups: the group has the highest priority, Number.MAX_SAFE_INTEGER", async () => {
    expect((await getCoreGroup()).priority).toBe(Number.MAX_SAFE_INTEGER);
  });
});

test('warns that manualChunks and advancedChunks are ignored', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

  await clientCodeSplitting({ manualChunks: () => null });
  await clientCodeSplitting({ advancedChunks: { groups: [] } });
  await clientCodeSplitting({});

  assert.deepEqual(warn.mock.calls.length, 2);
  assert.match(warn.mock.calls[0][0], /codeSplitting\.groups/);
  warn.mockRestore();
});
