import { rolldown, type OutputAsset, type OutputChunk } from '@rolldown/browser';
// Browser builds of the TS optimizer's runtime deps, bundled into this worker by vite.
// Rolldown embeds the same oxc version, so reusing its parser saves 4.5MB of extra wasm.
// `/experimental` re-exports these as deprecated aliases; move to `/utils` once that
// subpath ships a `browser` condition (absent as of @rolldown/browser 1.2.19).
import * as rolldownOxc from '@rolldown/browser/experimental';
import * as oxcWalker from 'oxc-walker';
import * as magicRegexp from 'magic-regexp';
import * as magicString from 'magic-string';
import * as pathe from 'pathe';
import type { PkgUrls, ReplInputOptions, ReplModuleOutput, ReplResult } from '../types';
import { replCss, replMinify, replResolver, replWorkerQrlChunks } from './rolldown-plugins';
import { QWIK_PKG_NAME_V1 } from '../repl-constants';
import { cacheTransforms } from './transform-cache';

// Worker message types
interface MessageBase {
  type: string;
}

export interface InitMessage extends MessageBase {
  type: 'init';
  version: string;
  rustOptimizer: boolean;
  deps: PkgUrls;
}

export interface BundleMessage extends MessageBase {
  type: 'bundle';
  buildId: number;
  data: Omit<ReplInputOptions, 'version' | 'serverUrl'>;
}

export interface ReadyMessage extends MessageBase {
  type: 'ready';
}

export interface ResultMessage extends MessageBase {
  type: 'result';
  buildId: number;
  result: ReplResult;
}

export interface ErrorMessage extends MessageBase {
  type: 'error';
  buildId: number;
  error: string;
  stack?: string;
  /** The optimizer failed to load, so this worker can't build anymore. */
  isFatal?: boolean;
}

type IncomingMessage = InitMessage | BundleMessage;
export type OutgoingMessage = ReadyMessage | ResultMessage | ErrorMessage;

let qwikOptimizerModule: typeof import('@qwik.dev/optimizer') | null = null;
let qwikViteModule: typeof import('@qwik.dev/core/optimizer') | null = null;
let binding: any = null;
let loaded: Promise<void> | null = null;
let deps: PkgUrls;

self.onmessage = async (e: MessageEvent<IncomingMessage>) => {
  const { type } = e.data;

  switch (type) {
    case 'init':
      deps = e.data.deps;
      loaded = loadOptimizer(e.data.rustOptimizer);
      // A failure is reported by the next build.
      loaded.catch(() => {});
      break;

    case 'bundle':
      try {
        await loaded;
      } catch (error) {
        postError(e.data.buildId, error, true);
        break;
      }
      try {
        const result = await performBundle(e.data);
        const message: ResultMessage = {
          type: 'result',
          buildId: e.data.buildId,
          result,
        };
        self.postMessage(message);
      } catch (error) {
        postError(e.data.buildId, error);
      }
      break;

    default:
      console.warn('Unknown message type:', type);
  }
};

function postError(buildId: number, error: unknown, isFatal = false) {
  console.error(`Bundler worker for %s failed`, deps[QWIK_PKG_NAME_V1].version, error);
  const message: ErrorMessage = {
    type: 'error',
    buildId,
    error: (error as Error)?.message || String(error),
    stack: (error as Error)?.stack,
    isFatal,
  };
  self.postMessage(message);
}

let version: number[];

/**
 * The per-version `ts-optimizer.mjs` imports its runtime deps by bare specifier. A worker has no
 * import map, so each dep bundled into this worker is re-exported through a generated Blob module,
 * and the fetched code's import specifiers are rewritten to those Blob URLs before importing.
 */
const shimUrls = new Map<string, string>();
function getDepShimUrl(specifier: string, mod: Record<string, unknown>): string {
  let url = shimUrls.get(specifier);
  if (url) {
    return url;
  }
  const globalKey = `__replTsOptimizerDep_${specifier.replace(/\W/g, '_')}`;
  (globalThis as Record<string, unknown>)[globalKey] = mod;
  const lines = [`const m = globalThis[${JSON.stringify(globalKey)}];`];
  for (const name of Object.keys(mod)) {
    if (name === 'default') {
      lines.push('export default m.default;');
    } else {
      lines.push(`export const ${name} = m[${JSON.stringify(name)}];`);
    }
  }
  url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/javascript' }));
  shimUrls.set(specifier, url);
  return url;
}

type OxcTransform = (
  filename: string,
  sourceText: string,
  options?: { cwd?: string },
  ...rest: any[]
) => unknown;

// Workaround for rolldown/rolldown#11956: transform falls back to process.cwd(), missing here.
const withRootCwd = <Transform extends OxcTransform>(transform: Transform) =>
  ((filename, sourceText, options, ...rest) =>
    transform(filename, sourceText, { cwd: '/', ...options }, ...rest)) as Transform;

const TS_OPTIMIZER_DEPS: Record<string, Record<string, unknown>> = {
  'oxc-parser': rolldownOxc,
  'oxc-transform': {
    ...rolldownOxc,
    transform: withRootCwd(rolldownOxc.transform),
    transformSync: withRootCwd(rolldownOxc.transformSync),
  },
  'oxc-walker': oxcWalker,
  'magic-regexp': magicRegexp,
  'magic-string': magicString,
  pathe: pathe,
};

function shimDepImports(code: string, deps: Record<string, Record<string, unknown>>) {
  for (const [specifier, mod] of Object.entries(deps)) {
    code = code.replaceAll(
      new RegExp(`from\\s*(['"])${specifier}\\1`, 'g'),
      () => `from ${JSON.stringify(getDepShimUrl(specifier, mod))}`
    );
  }
  return code;
}

async function loadTsOptimizer(url: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }
  const code = shimDepImports(await response.text(), TS_OPTIMIZER_DEPS);
  const blobUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try {
    return await import(/* @vite-ignore */ blobUrl);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

async function loadOptimizer(rustOptimizer: boolean) {
  const qwikDeps = deps[QWIK_PKG_NAME_V1];
  version = qwikDeps.version.split('.').map((v) => parseInt(v, 10));

  const tsOptimizerUrl = qwikDeps['/dist/ts-optimizer.mjs'];
  let tsOptimizerLoaded = false;
  if (tsOptimizerUrl && !rustOptimizer) {
    // This core version ships the TS optimizer — no Rust wasm needed.
    // Versions predating it 404 here and fall back to the Rust wasm.
    try {
      qwikOptimizerModule = await loadTsOptimizer(tsOptimizerUrl);
      tsOptimizerLoaded = true;
    } catch (e) {
      console.warn(`ts-optimizer not loadable for ${qwikDeps.version}, using Rust wasm`, e);
    }
  }
  if (!tsOptimizerLoaded) {
    const optimizerDeps = deps['@qwik.dev/optimizer'];
    const wasmLoader = await import(/* @vite-ignore */ optimizerDeps['/bindings/qwik.wasm.mjs']);

    const wasmBuffer = await fetch(optimizerDeps['/bindings/qwik_wasm_bg.wasm']).then((r) =>
      r.arrayBuffer()
    );
    const wasm = await WebAssembly.compile(wasmBuffer);
    await wasmLoader.default(wasm);
    binding = wasmLoader;

    qwikOptimizerModule = await import(/* @vite-ignore */ optimizerDeps['/dist/index.mjs']);
  }
  qwikOptimizerModule = cacheTransforms(qwikOptimizerModule!);

  // A worker has no import map, so shim the entry's bare imports.
  const optimizerEntryUrl = qwikDeps['/dist/optimizer.mjs'];
  const entryResponse = await fetch(optimizerEntryUrl);
  const entryCode = shimDepImports(await entryResponse.text(), {
    '@qwik.dev/optimizer': qwikOptimizerModule ?? {},
    'magic-string': magicString,
  });
  const entryBlobUrl = URL.createObjectURL(new Blob([entryCode], { type: 'text/javascript' }));
  qwikViteModule = await import(/* @vite-ignore */ entryBlobUrl);
  console.warn(
    `Bundler for ${qwikDeps.version} ready (${tsOptimizerLoaded ? 'ts-optimizer' : 'rust optimizer'})`
  );
}

const REPL_EXPERIMENTAL = [
  'each',
  'show',
  'pendingBoundary',
  'catchBoundary',
  'binaryState',
] as const satisfies readonly string[];

const VNODE_TREE_ENTRY = '/repl-vnode-tree.ts';
const VNODE_TREE_SOURCE = `import * as internal from '@qwik.dev/core/internal';
export const getVNodeTree = (doc) => {
  const container = internal._getDomContainer(doc.documentElement);
  const print = () =>
    internal._vnode_toString.call(container.rootVNode, Number.MAX_SAFE_INTEGER, '', true, false, false);
  // The container reads its state in the background; older versions read it at once.
  return internal._whenContainerDataReady ? internal._whenContainerDataReady(container, print) : print();
};
`;
let vnodeTreeModule: Promise<string> | null = null;

/**
 * The docs site's own core cannot read the state of every selectable version, so the VNode tree is
 * printed by the version that rendered it. Empty for versions without these internals.
 */
async function buildVNodeTreeModule(): Promise<string> {
  const srcInputs = [{ path: VNODE_TREE_ENTRY, code: VNODE_TREE_SOURCE }];
  try {
    // The qwik plugin would split the client build into chunks; one module is all we need.
    const build = await rolldown({
      cwd: '/',
      input: VNODE_TREE_ENTRY,
      plugins: [replResolver(deps, { srcInputs, buildMode: 'development', replId: '' }, 'client')],
      onwarn: () => {},
    });
    const flags = REPL_EXPERIMENTAL.map((flag) => `${flag}: true`).join(', ');
    const bundle = await build.generate({
      format: 'es',
      inlineDynamicImports: true,
      // What the qwik plugin would have replaced, for this module only.
      banner: `const __EXPERIMENTAL__ = { ${flags} };`,
    });
    return bundle.output.length === 1 && bundle.output[0].type === 'chunk'
      ? bundle.output[0].code
      : '';
  } catch (e) {
    console.warn(`No VNode tree for ${deps[QWIK_PKG_NAME_V1].version}`, e);
    return '';
  }
}

const getOutput = (o: OutputChunk | OutputAsset) => {
  const f: ReplModuleOutput = {
    path: o.fileName,
    expansionKey:
      o.type !== 'chunk'
        ? o.fileName
        : o.facadeModuleId
          ? JSON.stringify(['facade', o.facadeModuleId])
          : o.moduleIds.length
            ? JSON.stringify(['modules', ...[...o.moduleIds].sort()])
            : o.fileName,
    code: '',
    size: '',
  };
  if (o.type === 'chunk') {
    f.code = o.code || '';
  } else if (o.type === 'asset') {
    f.code = String(o.source || '');
  }
  f.size = `${f.code.length} B`;
  return f;
};

async function performBundle(message: BundleMessage): Promise<ReplResult> {
  const { buildId } = message;
  const { srcInputs, buildMode, entryStrategy: _entryStrategy, replId, debug } = message.data;

  // Handle the renamed entry strategy for older Qwik versions
  const entryStrategy =
    _entryStrategy?.type === 'segment' && version[0] < 2 && version[1] < 8
      ? { type: 'hook' as 'segment' }
      : _entryStrategy;

  let start = performance.now();

  const baseUrl = `/repl/client/${replId}/`;
  const defines = {
    'import.meta.env.BASE_URL': JSON.stringify(baseUrl),
    // Also covers `import.meta.env?.BASE_URL`, which the preloader reads.
    'import.meta.env': `({BASE_URL:${JSON.stringify(baseUrl)}})`,
  };

  const onwarn = (warning: any) => {
    const diagnostic: ReplResult['diagnostics'][number] = {
      scope: 'rollup-ssr',
      code: warning.code ?? null,
      message: warning.message,
      category: 'warning',
      highlights: [],
      file: warning.id || '',
      suggestions: null,
    };
    const loc = warning.loc;
    if (loc && loc.file) {
      diagnostic.file = loc.file;
      diagnostic.highlights!.push({
        startCol: loc.column,
        endCol: loc.column + 1,
        startLine: loc.line,
        endLine: loc.line + 1,
        lo: 0,
        hi: 0,
      });
    }
    result.diagnostics.push(diagnostic);
  };

  const result = {
    buildId,
    manifest: undefined,
    diagnostics: [] as any[],
    events: [] as any[],
  } as ReplResult;

  const clientBuild = await rolldown({
    cwd: '/',
    input: srcInputs.find((i) => i.path.endsWith('app.tsx'))?.path,
    // 'exports-only' is invalid with the qwik plugin's codeSplitting.
    preserveEntrySignatures: 'allow-extension',
    transform: { define: defines },
    plugins: [
      replCss({ srcInputs }),
      qwikViteModule!.qwikRolldown({
        optimizerOptions: { binding, _optimizer: qwikOptimizerModule },
        target: 'client',
        buildMode,
        debug,
        srcInputs,
        entryStrategy,
        experimental: [...REPL_EXPERIMENTAL],
        manifestOutput: (m: any) => {
          result.manifest = m;
        },
        transformedModuleOutput: (t: any) => {
          result.transformedModules = t;
        },
      }),
      replWorkerQrlChunks(() => result.manifest),
      replResolver(deps, { srcInputs, buildMode, replId }, 'client'),
      replMinify(buildMode),
    ],
    onwarn,
  });

  const clientBundle = await clientBuild.generate({
    format: 'es',
    sourcemap: false,
  });

  result.events.push({
    start,
    end: performance.now(),
    kind: 'console-log',
    scope: 'build',
    message: [`Client build: ${(performance.now() - start).toFixed(2)}ms`],
  });

  result.clientBundles = clientBundle.output
    .map(getOutput)
    .sort((a, b) => a.path.localeCompare(b.path));

  start = performance.now();
  // Perform SSR bundle
  const ssrBuild = await rolldown({
    cwd: '/',
    input: srcInputs.find((i) => i.path.endsWith('entry.server.tsx'))?.path,
    transform: { define: defines },
    plugins: [
      replCss({ srcInputs }),
      qwikViteModule!.qwikRolldown({
        optimizerOptions: { binding, _optimizer: qwikOptimizerModule },
        target: 'ssr',
        buildMode,
        debug,
        srcInputs,
        entryStrategy,
        experimental: [...REPL_EXPERIMENTAL],
      }),
      replResolver(deps, { srcInputs, buildMode, replId }, 'ssr'),
      replMinify(buildMode),
    ],
    onwarn,
  });

  const ssrBundle = await ssrBuild.generate({
    format: 'es',
    inlineDynamicImports: true,
    sourcemap: false,
  });

  result.events.push({
    start,
    end: performance.now(),
    kind: 'console-log',
    scope: 'build',
    message: [`SSR build: ${(performance.now() - start).toFixed(2)}ms`],
  });

  result.ssrModules = ssrBundle.output.map(getOutput).sort((a, b) => a.path.localeCompare(b.path));

  // SSR execution moved to separate SSR worker
  result.html = '';
  vnodeTreeModule ||= buildVNodeTreeModule().then((module) => {
    // The helper failed to build; try again on the next build.
    if (!module) {
      vnodeTreeModule = null;
    }
    return module;
  });
  // The helper is optional, so a stalled download must not hold back the preview.
  result.vnodeTreeModule = await Promise.race([
    vnodeTreeModule,
    new Promise<string>((resolve) => setTimeout(resolve, 10_000, '')),
  ]);

  return result;
}

self.postMessage({ type: 'ready' } as ReadyMessage);
