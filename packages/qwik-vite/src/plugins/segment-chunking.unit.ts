import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import type { CodeSplittingOptions, OutputChunk } from 'rolldown';
import { parseAst } from 'vite';
import { expect, test } from 'vitest';
import { normalizePath } from '../../../qwik/src/testing/util';
import type { QwikManifest, SegmentAnalysis } from '../types';
import { createQwikPlugin } from './plugin';
import { normalizeRolldownOutputObject } from './rolldown';

// Loads a QRL whether the bundler resolves it to the module or straight to the symbol.
const coreStub = `
const loadQrl = async ({ load, symbol }) => {
  const loaded = await load();
  return loaded && typeof loaded === 'object' && symbol in loaded ? loaded[symbol] : loaded;
};
export const componentQrl = (renderQrl) => ({ render: () => loadQrl(renderQrl) });
export const useStylesQrl = (stylesQrl) => { globalThis.stylesQrl = stylesQrl; };
export const useVisibleTaskQrl = () => {};
export const loadStyles = () => loadQrl(globalThis.stylesQrl);
export const qrl = (load, symbol) => ({ load, symbol });
export const qrlDEV = qrl;
export const _noopQrl = (symbol) => ({ symbol });
export const _jsxSorted = () => null;
`;

const routerStub = `export const routeLoaderQrl = (qrl, options) => ({ qrl, options });`;

const root = normalizePath(resolve(process.cwd(), 'segment-chunking-fixture'));
const componentId = root + '/component.tsx';
const entryId = root + '/entry.js';

type BundledFixture = {
  outDir: string;
  chunks: OutputChunk[];
  /** Segment module id and analysis, per segment of the component. */
  segments: [id: string, segment: SegmentAnalysis][];
  manifest: QwikManifest;
  plugin: ReturnType<typeof createQwikPlugin>;
  parse: (code: string) => any;
  emittedSegmentIds: string[];
};

/** Bundles a component for the client like a production build and hands over the chunks. */
const withBundledFixture = async (
  fixture: {
    tsOptimizer: boolean;
    component: string;
    componentId?: string;
    entry: string;
    /** Other modules of the app, by file name. */
    files: Record<string, string>;
    codeSplitting?: CodeSplittingOptions;
    entries?: string[];
    buildMode?: 'production' | 'development';
  },
  inspect: (bundled: BundledFixture) => void
) => {
  const plugin = createQwikPlugin({ tsOptimizer: fixture.tsOptimizer });
  await plugin.init();
  await plugin.normalizeOptions({
    target: 'client',
    buildMode: fixture.buildMode ?? 'production',
    entryStrategy: { type: 'smart' },
    rootDir: root,
    srcDir: root,
  });
  await plugin.buildStart({ resolve: async () => null, emitFile: () => '' } as any);
  const segmentEntries: any[] = [];
  const transformed = await plugin.transform(
    {
      addWatchFile() {},
      emitFile: (file: any) => segmentEntries.push(file),
      parse: parseAst,
    } as any,
    fixture.component,
    fixture.componentId ?? componentId
  );
  const modules = new Map<string, any>([
    [entryId, { code: fixture.entry }],
    [fixture.componentId ?? componentId, transformed],
    ['@qwik.dev/core', { code: coreStub }],
    ['@qwik.dev/router', { code: routerStub }],
  ]);
  for (const [fileName, code] of Object.entries(fixture.files)) {
    modules.set(`${root}/${fileName}`, { code });
  }
  for (const id of transformed!.meta!.qwikdeps) {
    modules.set(id, await plugin.load({} as any, id));
  }
  const { rolldown } = await import('rolldown');
  let manifest: QwikManifest;
  let parse: (code: string) => any;
  const build = await rolldown({
    input: [entryId],
    transform: { define: { 'import.meta.env.SSR': 'false' } },
    preserveEntrySignatures: 'allow-extension',
    plugins: [
      {
        name: 'segment-chunking-fixture',
        buildStart() {
          segmentEntries.forEach((file) => this.emitFile(file));
          for (const fileName of fixture.entries ?? []) {
            this.emitFile({
              id: `${root}/${fileName}`,
              type: 'chunk',
              preserveSignature: 'allow-extension',
            });
          }
        },
        resolveId(id, importer) {
          const resolved = normalizePath(id.startsWith('.') ? resolve(dirname(importer!), id) : id);
          return modules.has(resolved) ? resolved : null;
        },
        load: (id) => modules.get(id),
        renderChunk(code, chunk) {
          parse ||= (this as any).parse;
          return plugin.renderChunk(this as any, code, chunk as any);
        },
        async generateBundle(_, bundle) {
          manifest = await plugin.generateManifest(this as any, bundle as any);
        },
      },
    ],
  });
  const outDir = mkdtempSync(join(tmpdir(), 'segment-chunking-'));
  try {
    const { output } = await build.write(
      normalizeRolldownOutputObject(
        plugin,
        { codeSplitting: fixture.codeSplitting, minify: true },
        outDir
      )
    );
    inspect({
      outDir,
      chunks: output.filter((file) => file.type === 'chunk'),
      segments: transformed!.meta!.qwikdeps.map((id: string) => [id, modules.get(id).meta.segment]),
      manifest: manifest!,
      plugin,
      parse: parse!,
      emittedSegmentIds: segmentEntries.map((file) => file.id),
    });
  } finally {
    await build.close();
    rmSync(outDir, { recursive: true, force: true });
  }
};

const optimizers = [true, false];

test.each(optimizers)(
  "drops segments of an unused component: exporting only Used from a module that also exports Unused keeps Unused's big import out of every chunk (TS=%s)",
  (tsOptimizer) =>
    withBundledFixture(
      {
        tsOptimizer,
        component: `import { component$ } from '@qwik.dev/core';
import { big, small } from './lib.js';
export const Used = component$(() => <button onClick$={() => small()}>used</button>);
export const Unused = component$(() => <button onClick$={() => big()}>unused</button>);`,
        entry: `export { Used } from '${componentId}';`,
        files: {
          'lib.js': `export const small = () => 'small';
export const big = () => 'big';`,
        },
      },
      ({ chunks, segments, manifest }) => {
        const symbols = (part: string) =>
          segments.filter(([id]) => id.includes(part)).map(([, segment]) => segment.name);
        expect(chunks.filter((chunk) => chunk.code.includes('big'))).toEqual([]);
        expect(symbols('_Unused_').filter((symbol) => manifest.mapping[symbol])).toEqual([]);
        expect(symbols('_Used_').filter((symbol) => !manifest.mapping[symbol])).toEqual([]);
      }
    )
);

test.each(optimizers)('drops a shared handler qrl of an unused component (TS=%s)', (tsOptimizer) =>
  withBundledFixture(
    {
      tsOptimizer,
      component: `import { $, component$ } from '@qwik.dev/core';
import { big, small } from './lib.js';
const unusedClick = $(() => big());
export const Used = component$(() => <button onClick$={() => small()}>used</button>);
export const Unused = component$(() => <button onClick$={unusedClick}>unused</button>);`,
      entry: `export { Used } from '${componentId}';`,
      files: {
        'lib.js': `export const small = () => 'small';
export const big = () => 'big';`,
      },
    },
    ({ chunks, segments, manifest }) => {
      const symbols = (part: string) =>
        segments.filter(([id]) => id.includes(part)).map(([, segment]) => segment.name);
      expect(chunks.filter((chunk) => chunk.code.includes('big'))).toEqual([]);
      expect(symbols('_Unused_').filter((symbol) => manifest.mapping[symbol])).toEqual([]);
      expect(symbols('_unusedClick_').filter((symbol) => manifest.mapping[symbol])).toEqual([]);
    }
  )
);

test.each(optimizers)('keeps a route loader qrl of a rendered route (TS=%s)', (tsOptimizer) =>
  withBundledFixture(
    {
      tsOptimizer,
      component: `import { component$ } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';
export const useData = routeLoader$(() => 'data');
export const App = component$(() => {
  useData();
  return <div />;
});`,
      entry: `export { App } from '${componentId}';`,
      files: {},
    },
    ({ segments, manifest }) => {
      const loaderSymbols = segments
        .filter(([, segment]) => segment.ctxName === 'routeLoader$')
        .map(([, segment]) => segment.name);
      expect(loaderSymbols).toHaveLength(1);
      expect(loaderSymbols.filter((symbol) => !manifest.mapping[symbol])).toEqual([]);
    }
  )
);

test.each(
  optimizers.flatMap((tsOptimizer) =>
    ['production', 'development'].map((buildMode) => ({ tsOptimizer, buildMode }) as const)
  )
)(
  'keeps server-rendered event qrls of a rendered component (TS=$tsOptimizer, $buildMode)',
  ({ tsOptimizer, buildMode }) =>
    withBundledFixture(
      {
        tsOptimizer,
        buildMode,
        component: `import { component$, isServer } from '@qwik.dev/core';
import { big, small } from './lib.js';
export const App = component$(() =>
  isServer ? (
    <button onClick$={() => big()}>server</button>
  ) : (
    <button onClick$={() => small()}>client</button>
  )
);`,
        entry: `export { App } from '${componentId}';`,
        files: {
          'lib.js': `export const small = () => 'small';
export const big = () => 'big';`,
        },
      },
      ({ segments, manifest }) => {
        const clickSymbols = segments
          .filter(([, segment]) => segment.ctxName === 'onClick$')
          .map(([, segment]) => segment.name);
        expect(clickSymbols).toHaveLength(2);
        expect(clickSymbols.filter((symbol) => !manifest.mapping[symbol])).toEqual([]);
      }
    )
);

test.each(
  optimizers.flatMap((tsOptimizer) =>
    ['styles', '`${styles}`'].map((stylesExpression) => ({ tsOptimizer, stylesExpression }))
  )
)(
  'a useStyles$ qrl resolves to the imported styles (TS=$tsOptimizer, $stylesExpression)',
  ({ tsOptimizer, stylesExpression }) =>
    withBundledFixture(
      {
        tsOptimizer,
        component: `import { component$, useStyles$ } from '@qwik.dev/core';
import styles from './styles.js';
export const App = component$(() => {
  useStyles$(${stylesExpression});
  return <div />;
});`,
        entry: `export { App } from '${componentId}';\nexport { loadStyles } from '@qwik.dev/core';`,
        files: { 'styles.js': `export default 'STYLES_TEXT';` },
      },
      ({ outDir, chunks, segments }) => {
        const entryChunk = chunks.find((chunk) => chunk.facadeModuleId === entryId)!;
        const [stylesSegmentId] = segments.find(([, segment]) => segment.ctxName === 'useStyles$')!;
        // The qrl imports the segment's facade chunk when it has one.
        const stylesChunk =
          chunks.find((chunk) => chunk.facadeModuleId === stylesSegmentId) ??
          chunks.find((chunk) => stylesSegmentId in chunk.modules)!;
        const toUrl = (fileName: string) =>
          JSON.stringify(pathToFileURL(join(outDir, fileName)).href);
        // A plain Node process runs the chunks in real ES module order, unlike vitest's loader.
        const styles = execFileSync(process.execPath, [
          '--input-type=module',
          '-e',
          // Resolving the styles qrl before anything else is what exposes the chunk cycle.
          `await import(${toUrl(stylesChunk.fileName)});
         const { App, loadStyles } = await import(${toUrl(entryChunk.fileName)});
         (await App.render())();
         console.log(String(await loadStyles()));`,
        ])
          .toString()
          .trim();
        expect(styles).toBe('STYLES_TEXT');
      }
    )
);

// The manifest and qwikloader both find a qrl by its symbol's export name.
test.each(optimizers)(
  'a qrl of a function that other chunks import is exported under its symbol name (TS=%s)',
  (tsOptimizer) =>
    withBundledFixture(
      {
        tsOptimizer,
        component: `import { component$, useVisibleTask$ } from '@qwik.dev/core';
import { track } from './analytics.js';
export const App = component$(() => {
  useVisibleTask$(track);
  useVisibleTask$(() => console.log('visible'));
  return <div />;
});`,
        // The entry imports it too, so the function lives in a chunk both share.
        entry: `export { App } from '${componentId}';\nexport { track } from './analytics.js';`,
        files: { 'analytics.js': `export const track = () => 'tracked';` },
      },
      ({ chunks, segments, manifest }) => {
        const exportNames = new Set(chunks.flatMap((chunk) => [...staticallyExportedNames(chunk)]));
        const symbolNames = segments.map(([, segment]) => segment.name);
        expect(symbolNames.filter((name) => !exportNames.has(name))).toEqual([]);
        expect(symbolNames.filter((name) => !manifest.mapping[name])).toEqual([]);
      }
    )
);

// Rolldown does not reflect renderChunk-added exports in OutputChunk.exports.
const staticallyExportedNames = (chunk: OutputChunk) => {
  const names = new Set(chunk.exports);
  for (const [, list] of chunk.code.matchAll(/export\s*\{([^}]+)\}\s*;?/g)) {
    for (const item of list.split(',')) {
      const exported = item
        .trim()
        .split(/\s+as\s+/)
        .at(-1);
      if (exported) {
        names.add(exported);
      }
    }
  }
  return names;
};

const coreId = root + '/node_modules/@qwik.dev/core/dist/core.min.qwik.mjs';
const coreWithHandlers = {
  component: `import { inlinedQrl as _inlinedQrl } from '@qwik.dev/core';
export function run() { return 'ran'; }
export function res() { return 'resumed'; }
export const runQrl = /*#__PURE__*/ _inlinedQrl(run, "run_qrl_run_runHash");
export const resQrl = /*#__PURE__*/ _inlinedQrl(res, "bind_handlers_res_resHash");
export const eachQrl = /*#__PURE__*/ _inlinedQrl(() => 'each', "Each_component_useTask_eachHash");`,
  componentId: coreId,
  entry: `export { run, res, runQrl, resQrl, eachQrl } from '${coreId}';`,
  files: {},
};

test.each(optimizers)(
  'keeps a qrl created by server-only code when its export is used (TS=%s)',
  (tsOptimizer) => {
    const libraryId = root + '/node_modules/library/index.qwik.mjs';
    return withBundledFixture(
      {
        tsOptimizer,
        componentId: libraryId,
        component: `import { inlinedQrl as _inlinedQrl, isServer } from '@qwik.dev/core';
export function useSetup() {
  if (!isServer) throw new Error('server only');
  const handler = /*#__PURE__*/ _inlinedQrl(() => 'setup', "useSetup_handler_handlerHash");
  globalThis.handler = handler;
}`,
        entry: `export { useSetup } from '${libraryId}';`,
        files: {},
      },
      ({ segments, manifest }) => {
        const handlerSymbols = segments
          .filter(([id]) => id.includes('_useSetup_handler'))
          .map(([, segment]) => segment.name);
        expect(handlerSymbols).toHaveLength(1);
        expect(handlerSymbols.filter((symbol) => !manifest.mapping[symbol])).toEqual([]);
      }
    );
  }
);

test.each(optimizers)(
  'keeps a qrl referenced only from an import.meta.env.SSR conditional (TS=%s)',
  (tsOptimizer) =>
    withBundledFixture(
      {
        tsOptimizer,
        component: `import { $, component$ } from '@qwik.dev/core';
export const handler = import.meta.env.SSR ? $(() => 'SERVER_HANDLER') : undefined;
export const App = component$(() => <div />);`,
        entry: `export { App } from '${componentId}';`,
        files: {},
      },
      ({ chunks, segments, manifest }) => {
        const handlerSymbols = segments
          .filter(([id]) => id.includes('_handler_'))
          .map(([, segment]) => segment.name);
        expect(chunks.some((chunk) => chunk.code.includes('SERVER_HANDLER'))).toBe(true);
        expect(handlerSymbols).toHaveLength(1);
        expect(handlerSymbols.filter((symbol) => !manifest.mapping[symbol])).toEqual([]);
      }
    )
);

test.each(optimizers)(
  'preserves qrl pure annotation text inside string and template literals (TS=%s)',
  (tsOptimizer) =>
    withBundledFixture(
      {
        tsOptimizer,
        component: `import { component$ } from '@qwik.dev/core';
export const literal = '/*#__PURE__*/ qrl(';
export const template = \`/*#__PURE__*/ qrl(\`;
export const App = component$(() => <div />);`,
        entry: `export { App, literal, template } from '${componentId}';`,
        files: {},
      },
      ({ outDir, chunks }) => {
        const entryChunk = chunks.find((chunk) => chunk.facadeModuleId === entryId)!;
        const entryUrl = JSON.stringify(pathToFileURL(join(outDir, entryChunk.fileName)).href);
        const result = execFileSync(process.execPath, [
          '--input-type=module',
          '-e',
          `const { literal, template } = await import(${entryUrl});
           console.log(JSON.stringify([literal, template]));`,
        ])
          .toString()
          .trim();
        expect(JSON.parse(result)).toEqual(['/*#__PURE__*/ qrl(', '/*#__PURE__*/ qrl(']);
      }
    )
);

test.each(optimizers)(
  'emits a component qrl whose implementation imports its parent module (TS=%s)',
  (tsOptimizer) =>
    withBundledFixture(
      {
        tsOptimizer,
        component: `import { component$ } from '@qwik.dev/core';
export const Child = component$(() => <span />);
export const App = component$(() => <div><Child /></div>);`,
        entry: `export { App } from '${componentId}';`,
        files: {},
      },
      ({ emittedSegmentIds, segments }) => {
        const [id] = segments.find(([id]) => id.includes('_App_component_'))!;
        expect(emittedSegmentIds).toContain(id);
      }
    )
);

test.each(optimizers)(
  'does not treat import text inside a segment literal as a circular import (TS=%s)',
  (tsOptimizer) =>
    withBundledFixture(
      {
        tsOptimizer,
        component: `import { component$ } from '@qwik.dev/core';
export const Child = component$(() => {
  const text = String.raw\`import './component.tsx'\`;
  return <span>{text}</span>;
});
export const App = component$(() => <div><Child /></div>);`,
        entry: `export { App } from '${componentId}';`,
        files: {},
      },
      ({ emittedSegmentIds, segments }) => {
        const [id] = segments.find(([id]) => id.includes('_Child_component_'))!;
        expect(emittedSegmentIds).not.toContain(id);
      }
    )
);

test.each(optimizers)(
  'restores a missing namespace object for a segment facade: a chunk exporting the facade namespace can resolve the segment symbol (TS=%s)',
  (tsOptimizer) =>
    withBundledFixture(
      {
        tsOptimizer,
        component: `import { component$ } from '@qwik.dev/core';
export const App = component$(() => <div />);`,
        entry: `export { App } from '${componentId}';`,
        files: {},
      },
      ({ plugin, parse, segments }) => {
        const [id, segment] = segments.find(([, segment]) => !segment.parent)!;
        const basename = id.slice(id.lastIndexOf('/') + 1).replace(/\.js$/, '');
        const namespace = `${basename.replace(/\W/g, '_')}_exports`;
        const code = `import { implementation as ${segment.name} } from './implementation.js';
export { ${segment.name}, ${namespace} as t };
`;
        const result = plugin.renderChunk({ parse, getModuleInfo: () => undefined } as any, code, {
          fileName: 'q-test.js',
          exports: ['t'],
          modules: {},
        } as any);
        expect(result?.code).toContain(`var ${namespace} = Object.defineProperty`);
        expect(result?.code).toContain(`get: () => ${segment.name}`);
      }
    )
);

test.each(optimizers)(
  'core\'s chunk exports every core QRL of an imported function under its symbol name: a core.min.qwik.mjs with inlinedQrl(run, "run_qrl_run_runHash") and inlinedQrl(res, "bind_handlers_res_resHash") gives one chunk that holds core and exports s_runHash and s_resHash (TS=%s)',
  (tsOptimizer) =>
    withBundledFixture({ tsOptimizer, ...coreWithHandlers }, ({ chunks }) => {
      const coreChunk = chunks.find((chunk) => coreId in chunk.modules)!;
      expect(chunks.filter((chunk) => staticallyExportedNames(chunk).has('s_runHash'))).toEqual([
        coreChunk,
      ]);
      expect(chunks.filter((chunk) => staticallyExportedNames(chunk).has('s_resHash'))).toEqual([
        coreChunk,
      ]);
    })
);

test.each(optimizers)(
  'a handler grouped with core loads when it is imported before core: importing the chunk and reading s_runHash gives the run function (TS=%s)',
  (tsOptimizer) =>
    withBundledFixture({ tsOptimizer, ...coreWithHandlers }, ({ outDir, chunks }) => {
      const entryChunk = chunks.find((chunk) => chunk.facadeModuleId === entryId)!;
      const handlerChunk = chunks.find((chunk) => staticallyExportedNames(chunk).has('s_runHash'))!;
      const toUrl = (fileName: string) =>
        JSON.stringify(pathToFileURL(join(outDir, fileName)).href);
      const results = execFileSync(process.execPath, [
        '--input-type=module',
        '-e',
        `const handlers = await import(${toUrl(handlerChunk.fileName)});
         console.log(handlers.s_runHash());
         const { runQrl } = await import(${toUrl(entryChunk.fileName)});
         console.log((await runQrl.load())[runQrl.symbol]());`,
      ])
        .toString()
        .trim();
      expect(results).toBe('ran\nran');
    })
);

test.each(optimizers)(
  "a core QRL that holds its own code keeps its own file: inlinedQrl(() => 'each', \"Each_component_useTask_eachHash\") is exported by a chunk other than core's (TS=%s)",
  (tsOptimizer) =>
    withBundledFixture({ tsOptimizer, ...coreWithHandlers }, ({ chunks }) => {
      const coreChunk = chunks.find((chunk) => coreId in chunk.modules)!;
      const eachChunks = chunks.filter((chunk) => staticallyExportedNames(chunk).has('s_eachHash'));
      expect(eachChunks).toHaveLength(1);
      expect(eachChunks[0]).not.toBe(coreChunk);
    })
);

test.each(
  optimizers.flatMap((tsOptimizer) =>
    [
      { minSize: 1e9 },
      { minModuleSize: 1e6 },
      { minShareCount: 5 },
      { maxSize: 10 },
      { maxModuleSize: 10 },
    ].map((limits) => ({ tsOptimizer, limits }))
  )
)(
  "an app's chunk size limits don't take core's handlers out of core's chunk: with codeSplitting $limits, one chunk holds core and exports s_runHash (TS=$tsOptimizer)",
  ({ tsOptimizer, limits }) =>
    withBundledFixture(
      { tsOptimizer, ...coreWithHandlers, codeSplitting: limits },
      ({ chunks }) => {
        const coreChunk = chunks.find((chunk) => coreId in chunk.modules)!;
        expect(chunks.filter((chunk) => staticallyExportedNames(chunk).has('s_runHash'))).toEqual([
          coreChunk,
        ]);
      }
    )
);

test.each(optimizers)(
  "keeps core's handlers in core's chunk when an app's own group takes core: with a 'vendor-esm' group at priority 2 that matches core.min.qwik.mjs, the chunk that holds core exports s_runHash, s_taskHash, s_valHash and s_chkHash (TS=%s)",
  (tsOptimizer) =>
    withBundledFixture(
      {
        tsOptimizer,
        component: `import { inlinedQrl as _inlinedQrl } from '@qwik.dev/core';
export function run() { return 'ran'; }
export function task() { return 'task'; }
export function val() { return 'val'; }
export function chk() { return 'chk'; }
export const runQrl = /*#__PURE__*/ _inlinedQrl(run, "run_qrl_run_runHash");
export const taskQrl = /*#__PURE__*/ _inlinedQrl(task, "use_task_scheduleTask_taskHash");
export const valQrl = /*#__PURE__*/ _inlinedQrl(val, "bind_handlers_val_valHash");
export const chkQrl = /*#__PURE__*/ _inlinedQrl(chk, "bind_handlers_chk_chkHash");`,
        componentId: coreId,
        entry: `export { runQrl, taskQrl, valQrl, chkQrl } from '${coreId}';`,
        files: {},
        codeSplitting: {
          groups: [{ name: 'vendor-esm', priority: 2, test: /core(?:\.prod|\.min)?\.qwik\.mjs$/ }],
        },
      },
      ({ chunks }) => {
        const coreChunk = chunks.find((chunk) => coreId in chunk.modules)!;
        expect(
          ['s_runHash', 's_taskHash', 's_valHash', 's_chkHash'].filter(
            (symbol) => !staticallyExportedNames(coreChunk).has(symbol)
          )
        ).toEqual([]);
      }
    )
);

test.each(optimizers)(
  "keeps the qwikloader and the preloader in chunks of their own when an app's own group takes Qwik's files: with a 'vendor' group that matches node_modules, the 'qwikloader' chunk holds only qwikloader.js and the 'qwik-preloader' chunk only preloader.mjs (TS=%s)",
  (tsOptimizer) => {
    const loader = 'node_modules/@qwik.dev/core/dist/qwikloader.js';
    const preloader = 'node_modules/@qwik.dev/core/dist/preloader.mjs';
    return withBundledFixture(
      {
        tsOptimizer,
        component: `import { component$ } from '@qwik.dev/core';
export const App = component$(() => <div />);`,
        entry: `export { App } from '${componentId}';`,
        files: {
          [loader]: `globalThis.qwikloader = true;`,
          [preloader]: `export const l = () => 'l';\nexport const p = () => 'p';`,
        },
        entries: [loader, preloader],
        codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/, priority: 1 }] },
      },
      ({ chunks }) => {
        const modulesOf = (name: string) =>
          Object.keys(chunks.find((chunk) => chunk.name === name)?.modules ?? {});
        expect(modulesOf('qwikloader')).toEqual([`${root}/${loader}`]);
        expect(modulesOf('qwik-preloader')).toEqual([`${root}/${preloader}`]);
      }
    );
  }
);

test.each(
  optimizers.flatMap((tsOptimizer) =>
    ['probe-optional/core.qwik.mjs', 'packages/core/dist/core.qwik.mjs'].map((file) => ({
      tsOptimizer,
      file,
    }))
  )
)(
  "keeps an app or library file named core.qwik.mjs out of core's chunk: a dynamically imported $file lands in a chunk without core (TS=$tsOptimizer)",
  ({ tsOptimizer, file }) =>
    withBundledFixture(
      {
        tsOptimizer,
        ...coreWithHandlers,
        entry: `export { runQrl } from '${coreId}';\nexport const loadProbe = () => import('./${file}');`,
        files: { [file]: `export const probe = () => 'probe';` },
      },
      ({ chunks }) => {
        const probeChunk = chunks.find((chunk) => `${root}/${file}` in chunk.modules)!;
        expect(Object.keys(probeChunk.modules)).not.toContain(coreId);
      }
    )
);
