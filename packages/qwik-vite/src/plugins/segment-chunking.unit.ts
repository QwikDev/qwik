import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import type { CodeSplittingOptions, OutputChunk } from 'rolldown';
import { describe, expect, test } from 'vitest';
import { normalizePath } from '../../../qwik/src/testing/util';
import type { SegmentAnalysis } from '../types';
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
export const _jsxSorted = () => null;
`;

const root = normalizePath(resolve(process.cwd(), 'segment-chunking-fixture'));
const componentId = root + '/component.tsx';
const entryId = root + '/entry.js';

type BundledFixture = {
  outDir: string;
  chunks: OutputChunk[];
  /** Segment module id and analysis, per segment of the component. */
  segments: [id: string, segment: SegmentAnalysis][];
};

/** Bundles a component for the client like a production build and hands over the chunks. */
const withBundledFixture = async (
  fixture: {
    tsOptimizer: boolean;
    component: string;
    entry: string;
    /** Other modules of the app, by file name. */
    files: Record<string, string>;
    otherComponents?: Record<string, string>;
    codeSplitting?: CodeSplittingOptions;
  },
  inspect: (bundled: BundledFixture) => void
) => {
  const plugin = createQwikPlugin({ tsOptimizer: fixture.tsOptimizer });
  await plugin.init();
  await plugin.normalizeOptions({
    target: 'client',
    buildMode: 'production',
    entryStrategy: { type: 'smart' },
    rootDir: root,
    srcDir: root,
  });
  const segmentEntries: any[] = [];
  const modules = new Map<string, any>([
    [entryId, { code: fixture.entry }],
    ['@qwik.dev/core', { code: coreStub }],
  ]);
  for (const [fileName, code] of Object.entries(fixture.files)) {
    modules.set(`${root}/${fileName}`, { code });
  }
  const components: [id: string, code: string][] = [
    [componentId, fixture.component],
    ...Object.entries(fixture.otherComponents ?? {}).map(([fileName, code]): [string, string] => [
      `${root}/${fileName}`,
      code,
    ]),
  ];
  const segmentIds: string[] = [];
  for (const [id, code] of components) {
    const transformed = await plugin.transform(
      { addWatchFile() {}, emitFile: (file: any) => segmentEntries.push(file) } as any,
      code,
      id
    );
    modules.set(id, transformed);
    for (const segmentId of transformed!.meta!.qwikdeps) {
      modules.set(segmentId, await plugin.load({} as any, segmentId));
      segmentIds.push(segmentId);
    }
  }
  const { rolldown } = await import('rolldown');
  const build = await rolldown({
    input: [entryId],
    preserveEntrySignatures: 'allow-extension',
    plugins: [
      {
        name: 'segment-chunking-fixture',
        buildStart() {
          // The plugin emits every segment as an entry; the stub context above only records them.
          segmentEntries.forEach((file) => this.emitFile(file));
        },
        resolveId(id, importer) {
          const resolved = normalizePath(id.startsWith('.') ? resolve(dirname(importer!), id) : id);
          return modules.has(resolved) ? resolved : null;
        },
        load: (id) => modules.get(id),
      },
    ],
  });
  const outDir = mkdtempSync(join(tmpdir(), 'segment-chunking-'));
  try {
    const { output } = await build.write(
      normalizeRolldownOutputObject(plugin, { codeSplitting: fixture.codeSplitting }, outDir)
    );
    inspect({
      outDir,
      chunks: output.filter((file) => file.type === 'chunk'),
      segments: segmentIds.map((id) => [id, modules.get(id).meta.segment]),
    });
  } finally {
    await build.close();
    rmSync(outDir, { recursive: true, force: true });
  }
};

const optimizers = [true, false];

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
      ({ chunks, segments }) => {
        const exportNames = new Set(chunks.flatMap((chunk) => chunk.exports));
        const symbolNames = segments.map(([, segment]) => segment.name);
        expect(symbolNames.filter((name) => !exportNames.has(name))).toEqual([]);
      }
    )
);

describe('a qrl of an imported function', () => {
  const trackComponent = (
    importLine = `import { track } from './analytics.js';`
  ) => `import { component$, useVisibleTask$ } from '@qwik.dev/core';
${importLine}
export const App = component$(() => {
  useVisibleTask$(track);
  return <div />;
});`;
  const appEntry = `export { App } from '${componentId}';`;
  const analytics = { 'analytics.js': `export const track = () => 'tracked';` };
  const analyticsId = root + '/analytics.js';
  const onlyTheQrlUsesTrack = { component: trackComponent(), entry: appEntry, files: analytics };
  const entryUsesTrackToo = {
    component: trackComponent(),
    entry: `${appEntry}\nexport { track } from './analytics.js';`,
    files: analytics,
  };

  const qrlSymbols = ({ segments }: BundledFixture) =>
    segments.filter(([, segment]) => segment.ctxName === 'useVisibleTask$').map(([, s]) => s.name);
  const chunkExporting = ({ chunks }: BundledFixture, symbol: string) =>
    chunks.find((chunk) => chunk.exports.includes(symbol));
  const qrlChunk = (bundled: BundledFixture) => chunkExporting(bundled, qrlSymbols(bundled)[0])!;
  const hasCode = (chunk: OutputChunk) =>
    chunk.code.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').trim() !== '';
  const holdsModule = (chunk: OutputChunk, id: string) => id in chunk.modules;
  const callFromItsChunk = (bundled: BundledFixture, symbol: string) => {
    const chunk = chunkExporting(bundled, symbol);
    if (!chunk) {
      return `no chunk exports ${symbol}`;
    }
    const url = JSON.stringify(pathToFileURL(join(bundled.outDir, chunk.fileName)).href);
    return execFileSync(process.execPath, [
      '--input-type=module',
      '-e',
      `console.log((await import(${url}))[${JSON.stringify(symbol)}]())`,
    ])
      .toString()
      .trim();
  };

  test.each(optimizers)(
    'loads one file when only the qrl uses the function: useVisibleTask$(track) gives a chunk that holds analytics.js, exports the symbol and imports no other chunk (TS=%s)',
    (tsOptimizer) =>
      withBundledFixture({ tsOptimizer, ...onlyTheQrlUsesTrack }, (bundled) => {
        const chunk = qrlChunk(bundled);
        expect(holdsModule(chunk, analyticsId)).toBe(true);
        expect(chunk.imports).toEqual([]);
      })
  );

  test.each(optimizers)(
    "loads no empty chunk when other code imports the function too: the qrl's file re-exports the symbol from the chunk that holds track, and imports nothing else (TS=%s)",
    (tsOptimizer) =>
      withBundledFixture({ tsOptimizer, ...entryUsesTrackToo }, (bundled) => {
        const trackChunk = bundled.chunks.find((chunk) => holdsModule(chunk, analyticsId))!;
        expect(qrlChunk(bundled).imports).toEqual([trackChunk.fileName]);
      })
  );

  test.each(
    optimizers.flatMap((tsOptimizer) => [
      { tsOptimizer, track: 'used only by the qrl', fixture: onlyTheQrlUsesTrack },
      { tsOptimizer, track: 'shared', fixture: entryUsesTrackToo },
    ])
  )(
    'leaves no chunk without code in the build: with track $track, every chunk has code (TS=$tsOptimizer)',
    ({ tsOptimizer, fixture }) =>
      withBundledFixture({ tsOptimizer, ...fixture }, ({ chunks }) => {
        expect(chunks.filter((chunk) => !hasCode(chunk)).map((chunk) => chunk.fileName)).toEqual(
          []
        );
      })
  );

  test.each(optimizers)(
    "runs when its file is the first one loaded: a fresh Node process that imports the qrl's file and calls the symbol gets 'tracked' (TS=%s)",
    (tsOptimizer) =>
      withBundledFixture({ tsOptimizer, ...entryUsesTrackToo }, (bundled) => {
        expect(callFromItsChunk(bundled, qrlSymbols(bundled)[0])).toBe('tracked');
      })
  );

  test.each(optimizers)(
    "keeps the bundler's runtime helpers out of the qrl's file: with a component that makes Rolldown emit its runtime module, no chunk that fronts the qrl holds it (TS=%s)",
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
          entry: entryUsesTrackToo.entry,
          files: analytics,
        },
        (bundled) => {
          const isRuntime = (id: string) => id.includes('rolldown/runtime');
          const runtimeChunks = bundled.chunks.filter((chunk) =>
            Object.keys(chunk.modules).some(isRuntime)
          );
          const reExportChunk = chunkExporting(
            bundled,
            bundled.segments.find(([id]) => id.includes('analytics_js_track'))![1].name
          )!;
          expect(runtimeChunks).not.toEqual([]);
          expect(runtimeChunks).not.toContain(reExportChunk);
          expect(
            bundled.chunks.filter((chunk) => chunk.imports.includes(reExportChunk.fileName))
          ).toEqual([]);
        }
      )
  );

  test.each(optimizers)(
    "works for a default import: useVisibleTask$(track) with `import track from './analytics'` gives one file that holds the function (TS=%s)",
    (tsOptimizer) =>
      withBundledFixture(
        {
          tsOptimizer,
          component: trackComponent(`import track from './analytics.js';`),
          entry: appEntry,
          files: { 'analytics.js': `export default () => 'tracked';` },
        },
        (bundled) => {
          const chunk = qrlChunk(bundled);
          expect(holdsModule(chunk, analyticsId)).toBe(true);
          expect(chunk.imports).toEqual([]);
          expect(callFromItsChunk(bundled, qrlSymbols(bundled)[0])).toBe('tracked');
        }
      )
  );

  test.each(optimizers)(
    "resolves in two components that use the same function: each one's symbol is exported by a chunk and returns 'tracked' (TS=%s)",
    (tsOptimizer) =>
      withBundledFixture(
        {
          tsOptimizer,
          component: trackComponent(),
          otherComponents: {
            'other.tsx': trackComponent().replace('export const App', 'export const Other'),
          },
          entry: `${appEntry}\nexport { Other } from './other.tsx';`,
          files: analytics,
        },
        (bundled) => {
          const symbols = qrlSymbols(bundled);
          expect(symbols).toHaveLength(2);
          expect(symbols.map((symbol) => callFromItsChunk(bundled, symbol))).toEqual([
            'tracked',
            'tracked',
          ]);
        }
      )
  );

  test.each(optimizers)(
    "resolves a function that a barrel file re-exports: with `export { track } from './impl'`, the symbol is exported and returns 'tracked' (TS=%s)",
    (tsOptimizer) =>
      withBundledFixture(
        {
          tsOptimizer,
          component: trackComponent(`import { track } from './barrel.js';`),
          entry: `${appEntry}\nexport { track } from './impl.js';`,
          files: {
            'barrel.js': `export { track } from './impl.js';\nexport const other = () => 'other';`,
            'impl.js': `export const track = () => 'tracked';`,
          },
        },
        (bundled) => {
          expect(callFromItsChunk(bundled, qrlSymbols(bundled)[0])).toBe('tracked');
        }
      )
  );

  test.each(optimizers)(
    "resolves a function from a CommonJS module: with `exports.track = …`, the symbol is exported and returns 'tracked' (TS=%s)",
    (tsOptimizer) =>
      withBundledFixture(
        {
          tsOptimizer,
          component: trackComponent(`import { track } from './analytics.cjs';`),
          entry: appEntry,
          files: { 'analytics.cjs': `exports.track = () => 'tracked';` },
        },
        (bundled) => {
          expect(callFromItsChunk(bundled, qrlSymbols(bundled)[0])).toBe('tracked');
        }
      )
  );

  test.each(optimizers)(
    "resolves when an app's own group takes the function's module: a 'vendor' group that holds analytics.js leaves the symbol exported (TS=%s)",
    (tsOptimizer) =>
      withBundledFixture(
        {
          tsOptimizer,
          ...onlyTheQrlUsesTrack,
          codeSplitting: {
            groups: [{ name: (id) => (id === analyticsId ? 'vendor' : null), priority: 1 }],
          },
        },
        (bundled) => {
          expect(callFromItsChunk(bundled, qrlSymbols(bundled)[0])).toBe('tracked');
        }
      )
  );

  test.each(optimizers)(
    "resolves when an app's own group takes the qrl's segment: a group that holds the segment but not analytics.js leaves the symbol exported (TS=%s)",
    (tsOptimizer) =>
      withBundledFixture(
        {
          tsOptimizer,
          ...entryUsesTrackToo,
          codeSplitting: {
            groups: [{ name: (id) => (/analytics_js_track/.test(id) ? 'app' : null), priority: 2 }],
          },
        },
        (bundled) => {
          expect(callFromItsChunk(bundled, qrlSymbols(bundled)[0])).toBe('tracked');
        }
      )
  );

  test.each(optimizers)(
    'loads imported styles with no chunk cycle: for useStyles$(styles), no chunk reaches itself through static imports (TS=%s)',
    (tsOptimizer) =>
      withBundledFixture(
        {
          tsOptimizer,
          component: `import { component$, useStyles$ } from '@qwik.dev/core';
import styles from './styles.js';
export const App = component$(() => {
  useStyles$(styles);
  return <div />;
});`,
          entry: `${appEntry}\nexport { loadStyles } from '@qwik.dev/core';`,
          files: { 'styles.js': `export default 'STYLES_TEXT';` },
        },
        ({ chunks }) => {
          const importsOf = (fileName: string) =>
            chunks.find((chunk) => chunk.fileName === fileName)?.imports ?? [];
          const reachesItself = (start: string) => {
            const seen = new Set<string>();
            const toVisit = [...importsOf(start)];
            while (toVisit.length) {
              const fileName = toVisit.pop()!;
              if (fileName === start) {
                return true;
              }
              if (!seen.has(fileName)) {
                seen.add(fileName);
                toVisit.push(...importsOf(fileName));
              }
            }
            return false;
          };
          expect(chunks.filter((chunk) => reachesItself(chunk.fileName))).toEqual([]);
        }
      )
  );
});
