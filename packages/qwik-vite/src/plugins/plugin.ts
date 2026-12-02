import type { CodeSplittingOptions, ChunkingContext, ModuleInfo } from 'rolldown';
import type { DevEnvironment, HotUpdateOptions, Plugin, Rolldown, ViteDevServer } from 'vite';
import { existsSync } from 'node:fs';
import { transformModules } from '@qwik.dev/compiler';
import { hashCode } from '../../../qwik/src/core/shared/utils/hash_code';
import { generateManifestFromBundles, getValidManifest } from '../manifest';
import type {
  DecoratorOptions,
  Diagnostic,
  EntryStrategy,
  GlobalInjections,
  Optimizer,
  OptimizerOptions,
  OptimizerSystem,
  QwikManifest,
  SegmentAnalysis,
  ServerQwikManifest,
  SmartEntryStrategy,
  TransformModule,
  TransformModuleInput,
  TransformModulesOptions,
  TransformOutput,
} from '../types';
import { convertManifestToBundleGraph, type BundleGraphAdder } from './bundle-graph';
import { createLinter, type QwikLinter } from './eslint-plugin';
import {
  createServerOnlyImportError,
  isServerOnlyModule,
  mightContainServerOnlyImport,
} from './server-only-modules';
import { isVirtualId, isWin, parseId, sanitizeChunkGroupName } from './vite-utils';
import MagicString from 'magic-string';
import {
  createDevWorkerQrlChunkResolver,
  rewriteWorkerQrlChunkPlaceholders,
} from './worker-qrl-chunks';
import type { createTestResume } from './test-resume';
import { createLinkedBuild, isLinkedBuildId } from './linked-build';

const REG_CTX_NAME = ['server'];

const SERVER_STRIP_EXPORTS = [
  'onGet',
  'onPost',
  'onPut',
  'onRequest',
  'onDelete',
  'onHead',
  'onOptions',
  'onPatch',
  'onStaticGenerate',
];

const SERVER_STRIP_CTX_NAME = [
  'useServer',
  'route',
  'server',
  'action$',
  'loader$',
  'zod$',
  'validator$',
  'globalAction$',
];
const CLIENT_STRIP_CTX_NAME = [
  'useClient',
  'useBrowser',
  'useVisibleTask',
  'client',
  'browser',
  'event$',
];
const REMOVED_ENTRY_STRATEGIES: Record<string, string> = { component: 'smart', hook: 'segment' };

type ViteResolveIdOptions = NonNullable<Parameters<Extract<Plugin['resolveId'], Function>>[2]>;
type QwikResolveIdOptions = Partial<ViteResolveIdOptions> & {
  scan?: boolean;
};

/**
 * Use `__EXPERIMENTAL__.x` to check if feature `x` is enabled. It will be replaced with `true` or
 * `false` via an exact string replacement.
 *
 * Add experimental features to this enum definition.
 *
 * @public
 */
export enum ExperimentalFeatures {
  /** Enable the Pending fallback primitive */
  pendingBoundary = 'pendingBoundary',
  /** Enable the Valibot form validation */
  valibot = 'valibot',
  /** Disable SPA navigation handler in Qwik Router */
  noSPA = 'noSPA',
  /** Enable the ability to use the Qwik Insights vite plugin and `<Insights/>` component */
  insights = 'insights',
  /** Enable the `blockSSR: false` route loader option */
  blockSSR = 'blockSSR',
}

export interface QwikPackages {
  id: string;
  path: string;
}

export function createQwikPlugin(
  optimizerOptions: OptimizerOptions = {},
  testResume?: ReturnType<typeof createTestResume>
) {
  const linkedBuild = createLinkedBuild();
  const usesLinkedBuild = () =>
    !devServer && (opts.target === 'client' || opts.target === 'ssr' || opts.target === 'lib');
  const id = `${Math.round(Math.random() * 899) + 100}`;

  let buildConstants: Readonly<Record<string, boolean>> = {};
  let isInspectorEnabled = false;
  // a library ships its output: locations would point into the author's machine
  const stampsInspector = () => isInspectorEnabled && opts.target !== 'lib';
  const clientResults = new Map<string, TransformOutput>();
  const clientTransformedOutputs = new Map<string, [TransformModule, string]>();

  const serverTransformedOutputs = new Map<string, [TransformModule, string]>();
  const parentIds = new Map<string, string>();
  const getParentId = (moduleId: string) =>
    testResume?.getParentId(moduleId) ?? parentIds.get(moduleId);
  const segmentCallbacks = new Set<(parentId: string, segment: SegmentAnalysis) => void>();

  let internalOptimizer: Optimizer | null = null;
  let linter: QwikLinter | undefined = undefined;
  let diagnosticsCallback: (
    d: Diagnostic[],
    optimizer: Optimizer,
    srcDir: string
  ) => void = () => {};

  const opts: NormalizedQwikPluginOptions = {
    csr: false,
    target: 'client',
    buildMode: 'development',
    debug: false,
    rootDir: undefined as any,
    tsconfigFileNames: ['./tsconfig.json'],
    input: undefined as any,
    outDir: undefined as any,
    resolveQwikBuild: true,
    entryStrategy: undefined as any,
    srcDir: undefined as any,
    ssrOutDir: undefined as any,
    clientOutDir: undefined as any,
    sourcemap: !!optimizerOptions.sourcemap,
    manifestInput: null,
    manifestInputPath: null,
    manifestOutput: null,
    transformedModuleOutput: null,
    scope: null,
    devTools: {
      imageDevTools: true,
      clickToSource: ['Alt'],
      hmr: true,
    },
    inlineStylesUpToBytes: 20000,
    lint: false,
    strip: {},
    experimental: undefined,
    testTarget: undefined,
  };

  let lazyNormalizePath: (id: string) => string;
  let maybeFs: typeof import('fs') | undefined | null;
  const init = async () => {
    if (!internalOptimizer) {
      const loadOptimizerModule = async () => {
        if (optimizerOptions._optimizer) {
          return optimizerOptions._optimizer as typeof import('@qwik.dev/optimizer');
        }
        return import('@qwik.dev/optimizer');
      };
      const createOptimizer = (await loadOptimizerModule()).createOptimizer;
      internalOptimizer = await createOptimizer(optimizerOptions);
      lazyNormalizePath = makeNormalizePath(internalOptimizer.sys);
      if (
        internalOptimizer.sys.env !== 'browsermain' &&
        internalOptimizer.sys.env !== 'webworker'
      ) {
        try {
          // only try once, don't spam the console
          if (maybeFs === undefined) {
            maybeFs = await internalOptimizer.sys.dynamicImport('node:fs');
          }
        } catch {
          // eslint-disable-next-line no-console
          console.log('node:fs not available, disabling automatic manifest reading');
          maybeFs = null;
        }
      }
    }
  };

  const getOptimizer = () => {
    if (!internalOptimizer) {
      throw new Error(`Qwik plugin has not been initialized`);
    }
    return internalOptimizer;
  };

  const getSys = () => {
    const optimizer = getOptimizer();
    return optimizer.sys;
  };

  const getPath = () => {
    const optimizer = getOptimizer();
    return optimizer.sys.path;
  };

  let devServer: ViteDevServer | undefined;
  const configureServer = (server: ViteDevServer) => {
    devServer = server;
  };

  /** Note that as a side-effect this updates the internal plugin `opts` */
  const normalizeOptions = async (
    inputOpts?: QwikPluginOptions
  ): Promise<NormalizedQwikPluginOptions> => {
    const updatedOpts: QwikPluginOptions = Object.assign({}, inputOpts);

    const optimizer = getOptimizer();
    const path = optimizer.sys.path;
    const resolvePath = (...paths: string[]) => normalizePath(path.resolve(...paths));

    opts.debug = !!updatedOpts.debug;

    if (updatedOpts.strip) {
      opts.strip = updatedOpts.strip;
    }

    if (updatedOpts.devTools) {
      opts.devTools = {
        ...opts.devTools,
        ...updatedOpts.devTools,
      };
    }
    if (
      updatedOpts.target === 'ssr' ||
      updatedOpts.target === 'client' ||
      updatedOpts.target === 'lib' ||
      updatedOpts.target === 'test'
    ) {
      opts.target = updatedOpts.target;
    } else {
      opts.target ||= 'client';
    }

    if (opts.target === 'lib') {
      opts.buildMode = 'development';
    } else if (updatedOpts.buildMode === 'production' || updatedOpts.buildMode === 'development') {
      opts.buildMode = updatedOpts.buildMode;
    } else {
      opts.buildMode ||= 'development';
    }

    opts.csr = !!updatedOpts.csr;
    const testTarget =
      updatedOpts.testTarget === 'csr' ||
      updatedOpts.testTarget === 'resume' ||
      updatedOpts.testTarget === 'ssr'
        ? updatedOpts.testTarget
        : undefined;
    opts.testTarget = opts.target === 'test' ? (testTarget ?? 'ssr') : undefined;
    testResume?.configure(opts.target === 'test' ? opts.testTarget : undefined);

    if (updatedOpts.entryStrategy && typeof updatedOpts.entryStrategy === 'object') {
      const removed: string = updatedOpts.entryStrategy.type;
      const replacement = REMOVED_ENTRY_STRATEGIES[removed];
      if (replacement) {
        throw new Error(
          `The "${removed}" entry strategy was removed. Use "${replacement}" instead.`
        );
      }
      opts.entryStrategy = { ...updatedOpts.entryStrategy };
    }
    if (!opts.entryStrategy) {
      if (opts.target === 'ssr' || opts.target === 'test') {
        opts.entryStrategy = { type: 'hoist' };
      } else if (opts.target === 'lib') {
        opts.entryStrategy = { type: 'inline' };
      } else {
        if (opts.buildMode === 'production') {
          opts.entryStrategy = { type: 'smart' };
        } else {
          opts.entryStrategy = { type: 'segment' };
        }
      }
    }

    if (typeof updatedOpts.rootDir === 'string') {
      opts.rootDir = updatedOpts.rootDir;
    }
    if (typeof opts.rootDir !== 'string') {
      opts.rootDir ||= optimizer.sys.cwd();
    }
    opts.rootDir = resolvePath(optimizer.sys.cwd(), opts.rootDir);
    let srcDir = resolvePath(opts.rootDir, SRC_DIR_DEFAULT);
    if (typeof updatedOpts.srcDir === 'string') {
      opts.srcDir = resolvePath(opts.rootDir, updatedOpts.srcDir);
      srcDir = opts.srcDir;
    } else {
      opts.srcDir ||= srcDir;
    }
    opts.srcDir = resolvePath(opts.rootDir, opts.srcDir);

    if (Array.isArray(updatedOpts.tsconfigFileNames) && updatedOpts.tsconfigFileNames.length > 0) {
      opts.tsconfigFileNames = updatedOpts.tsconfigFileNames;
    }

    if (!opts.csr && !updatedOpts.input && !opts.input) {
      // we only provide inputs if none were provided by the user
      if (opts.target === 'ssr') {
        // this is for dev mode, prod will have own setting
        opts.input = [resolvePath(opts.srcDir, 'entry.ssr')];
      } else if (opts.target === 'client') {
        // not really an entry, just a starting point
        opts.input = [resolvePath(opts.srcDir, 'root')];
      } else {
        // others including lib should be ok already
        opts.input = undefined!;
      }
    }

    if (updatedOpts.outDir) {
      // forced output directory
      opts.outDir = resolvePath(opts.rootDir, updatedOpts.outDir);
    }

    // default output directory
    opts.clientOutDir = resolvePath(opts.rootDir, updatedOpts.clientOutDir || CLIENT_OUT_DIR);
    opts.ssrOutDir = resolvePath(opts.rootDir, updatedOpts.ssrOutDir || SSR_OUT_DIR);
    if (opts.target === 'ssr') {
      // server
      opts.outDir ||= opts.ssrOutDir;
    } else if (opts.target === 'lib') {
      // library
      opts.outDir ||= resolvePath(opts.rootDir, LIB_OUT_DIR);
    } else {
      // client
      opts.outDir ||= opts.clientOutDir;
    }

    if (typeof updatedOpts.manifestOutput === 'function') {
      opts.manifestOutput = updatedOpts.manifestOutput;
    }

    if (updatedOpts.manifestInput) {
      opts.manifestInput = getValidManifest(updatedOpts.manifestInput) || null;
    }

    if (typeof updatedOpts.transformedModuleOutput === 'function') {
      opts.transformedModuleOutput = updatedOpts.transformedModuleOutput;
    }

    if (updatedOpts.scope !== undefined) {
      opts.scope = updatedOpts.scope;
    } else if (!opts.scope && maybeFs) {
      // Use the package name for the scope
      let pkgPath = '';
      try {
        let pkgDir = opts.rootDir;
        while (true) {
          pkgPath = path.resolve(pkgDir, 'package.json');
          if (await maybeFs.promises.stat(pkgPath).catch(() => false)) {
            break;
          }
          const parent = path.resolve(pkgDir, '..');
          if (parent === pkgDir) {
            break;
          }
          pkgDir = parent;
          pkgPath = '';
        }

        if (pkgPath) {
          const pkgString = await maybeFs.promises.readFile(pkgPath, 'utf-8');
          const pkg = JSON.parse(pkgString);
          if (typeof pkg.name === 'string') {
            opts.scope = pkg.name;
          }
        }
      } catch (e) {
        console.warn(
          `could not read ${pkgPath || 'package.json'} to determine package name, ignoring. (${e})`
        );
      }
    }

    if (typeof updatedOpts.resolveQwikBuild === 'boolean') {
      opts.resolveQwikBuild = updatedOpts.resolveQwikBuild;
    }

    if (typeof updatedOpts.devTools === 'object') {
      if ('imageDevTools' in updatedOpts.devTools) {
        opts.devTools.imageDevTools = updatedOpts.devTools.imageDevTools;
      }

      if ('clickToSource' in updatedOpts.devTools) {
        opts.devTools.clickToSource = updatedOpts.devTools.clickToSource;
      }
    }

    if ('inlineStylesUpToBytes' in optimizerOptions) {
      if (typeof optimizerOptions.inlineStylesUpToBytes === 'number') {
        opts.inlineStylesUpToBytes = optimizerOptions.inlineStylesUpToBytes;
      } else if (typeof opts.inlineStylesUpToBytes !== 'number' || opts.inlineStylesUpToBytes < 0) {
        opts.inlineStylesUpToBytes = 0;
      }
    }

    if (typeof updatedOpts.lint === 'boolean') {
      opts.lint = updatedOpts.lint;
    }

    if ('experimental' in updatedOpts) {
      opts.experimental = undefined;
      for (const feature of updatedOpts.experimental ?? []) {
        if (!ExperimentalFeatures[feature as ExperimentalFeatures]) {
          console.error(`Qwik plugin: Unknown experimental feature: ${feature}`);
        } else {
          (opts.experimental ||= {} as any)[feature] = true;
        }
      }
    }

    const out = { ...opts };
    // Make sure to know what the actual input is
    opts.input ||= updatedOpts.input as string[];
    if (opts.input && typeof opts.input === 'string') {
      opts.input = [opts.input];
    }
    return out;
  };

  let hasValidatedSource = false;

  const validateSource = async (resolver: (id: string) => Promise<unknown | undefined>) => {
    if (!hasValidatedSource) {
      hasValidatedSource = true;

      const sys = getSys();
      if (sys.env === 'node') {
        const fs: typeof import('fs') = await sys.dynamicImport('node:fs');
        if (!fs.existsSync(opts.rootDir)) {
          throw new Error(`Qwik rootDir "${opts.rootDir}" not found.`);
        }
        if (typeof opts.srcDir === 'string' && !fs.existsSync(opts.srcDir)) {
          throw new Error(`Qwik srcDir "${opts.srcDir}" not found.`);
        }
        for (const [_, input] of Object.entries(opts.input || {})) {
          const resolved = await resolver(input);
          if (!resolved) {
            throw new Error(`Qwik input "${input}" not found.`);
          }
        }
      }
    }
  };

  let optimizer: Optimizer;
  let shouldAddHandlers = false;
  let qwikLoaderChunkRef: string | undefined;
  let preloaderChunkRef: string | undefined;
  let handlersChunkRef: string | undefined;
  let hasCatchHandler = false;
  const emitCatchHandler = (ctx: Rolldown.PluginContext, segment: SegmentAnalysis) => {
    if (
      !hasCatchHandler &&
      !devServer &&
      !getIsServer(ctx) &&
      segment.ctxName === 'catch:content'
    ) {
      hasCatchHandler = true;
      ctx.emitFile({
        id: QWIK_CATCH_HANDLERS_ID,
        type: 'chunk',
        preserveSignature: 'allow-extension',
      });
    }
  };
  const buildStart = async (_ctx: Rolldown.PluginContext) => {
    debug(`buildStart()`, opts.buildMode, opts.scope, opts.target, opts.rootDir, opts.srcDir);
    optimizer = getOptimizer();
    shouldAddHandlers = !devServer;
    hasCatchHandler = false;
    if (optimizer.sys.env === 'node' && opts.target === 'ssr' && opts.lint) {
      try {
        linter = await createLinter(optimizer.sys, opts.rootDir, opts.tsconfigFileNames);
      } catch {
        // Nothing
      }
    }

    debug(`transformedOutputs.clear()`);
    clientTransformedOutputs.clear();
    serverTransformedOutputs.clear();
    testResume?.clear();
    if (usesLinkedBuild()) {
      const runtimePackage = await _ctx.resolve(`${QWIK_CORE_ID}/package.json`);
      await linkedBuild.buildStart(_ctx, {
        entries: Array.isArray(opts.input) ? opts.input : Object.values(opts.input ?? {}),
        rootDir: opts.rootDir,
        srcDir: opts.srcDir ?? undefined,
        entryStrategy: opts.entryStrategy,
        runtimeDir: runtimePackage?.id.replace(/[\\/]package\.json$/, ''),
        scope: opts.scope || undefined,
        server: getIsServer(_ctx),
        library: opts.target === 'lib',
        development: opts.buildMode === 'development',
        sourceMaps: !!opts.sourcemap,
        buildConstants,
        // The browser build drops server-only code; the server build keeps only what it can call.
        ...(getIsServer(_ctx)
          ? { stripCtxName: CLIENT_STRIP_CTX_NAME, regCtxName: REG_CTX_NAME }
          : {
              stripExports: [...SERVER_STRIP_EXPORTS, ...(opts.strip.exports ?? [])],
              stripCtxName: [...SERVER_STRIP_CTX_NAME, ...(opts.strip.ctxName ?? [])],
            }),
        onSegment(parentId, segment) {
          emitCatchHandler(_ctx, segment);
          for (const callback of segmentCallbacks) {
            callback(parentId, segment);
          }
        },
        onOutput(output) {
          for (const module of output.modules) {
            if (module.segment === null) {
              continue;
            }
            parentIds.set(module.path, module.origPath!);
          }
          if (!getIsServer(_ctx)) {
            clientResults.set(opts.rootDir, { ...output, diagnostics: [] });
          }
        },
      });
    }

    qwikLoaderChunkRef = undefined;
    preloaderChunkRef = undefined;
    handlersChunkRef = undefined;
    if (opts.target === 'client' && !devServer) {
      // emitFile() is only supported during build, not in Vite serve mode
      const ql = await _ctx.resolve('@qwik.dev/core/qwikloader.js', undefined, {
        skipSelf: true,
      });
      if (ql) {
        // The manifest resolves the loader's output name from this ref.
        qwikLoaderChunkRef = _ctx.emitFile({
          id: ql.id,
          type: 'chunk',
          preserveSignature: 'allow-extension',
        });
      }
      // Emit explicitly because raw-source imports can share its chunk group.
      // The manifest must reference this entry, not an asset URL wrapper.
      const preloader = await _ctx.resolve(QWIK_PRELOADER_ID, undefined, {
        skipSelf: true,
      });
      if (preloader) {
        preloaderChunkRef = _ctx.emitFile({
          id: preloader.id,
          type: 'chunk',
          preserveSignature: 'allow-extension',
        });
      }
    }
  };

  /** Determine if the current module is being processed for a server environment. */
  const getIsServer = (ctx: Rolldown.PluginContext, viteOpts?: { ssr?: boolean }) => {
    if (opts.target === 'test' && opts.testTarget === 'csr') {
      return false;
    }
    return ctx.environment
      ? ctx.environment.config.consumer === 'server'
      : devServer
        ? !!viteOpts?.ssr
        : opts.target === 'ssr' || (opts.target === 'test' && opts.testTarget !== 'csr');
  };

  /** Bare id → client-flavor entry path, or null when the resolution has no client flavor. */
  const clientFlavorEntries = new Map<string, string | null>();

  /** Precompiled library segment chunk files (client flavor siblings). */
  const LIBRARY_SEGMENT_CHUNK_FILE = /(_segment_\d+|semantic_[a-zA-Z]+_\d+_\d+)_[a-z0-9]{8,}\.js$/;
  const emittedLibrarySegmentChunks = new Set<string>();

  /** Qwik libraries ship dual flavors; client environments prefer the client entry. */
  const shouldPreferClientFlavor = (
    ctx: Rolldown.PluginContext,
    resolveOpts: { ssr?: boolean } | undefined,
    id: string
  ) => {
    const isClientEnvironment = ctx.environment
      ? ctx.environment.config.consumer === 'client'
      : devServer
        ? !resolveOpts?.ssr
        : opts.target === 'client';
    return (
      isClientEnvironment &&
      opts.target !== 'lib' &&
      !id.startsWith('.') &&
      !id.startsWith('/') &&
      !id.startsWith('\0') &&
      typeof ctx.resolve === 'function'
    );
  };

  const preferClientFlavor = (
    id: string,
    resolution: Promise<Rolldown.ResolvedId | null>
  ): Promise<Rolldown.ResolvedId | string | null> => {
    return resolution.then((resolved) => {
      const resolvedPath = resolved?.id.split('?')[0];
      let clientFlavor: string | null = null;
      if (resolvedPath?.endsWith('.qwik.mjs') && !resolvedPath.endsWith('.client.qwik.mjs')) {
        const candidate = resolvedPath.replace(/\.qwik\.mjs$/, '.client.qwik.mjs');
        if (existsSync(candidate)) {
          clientFlavor = candidate;
        }
      }
      clientFlavorEntries.set(id, clientFlavor);
      return clientFlavor ?? resolved;
    });
  };

  const shouldAssertClientImports = (isServer: boolean) => {
    return !isServer && (opts.target === 'client' || (!!devServer && opts.target === 'ssr'));
  };

  const shouldValidateDevSsrClientOutput = (isServer: boolean) => {
    return !!devServer && isServer && (opts.target === 'client' || opts.target === 'ssr');
  };

  const assertClientCanImport = (pathId: string, importerId?: string | null, isServer = false) => {
    if (shouldAssertClientImports(isServer) && isServerOnlyModule(pathId, opts)) {
      throw new Error(createServerOnlyImportError(pathId, importerId));
    }
  };

  const isServerOnlyImportCandidate = (importId: string) => {
    const normalizedImportId = importId.replace(/\\/g, '/');
    return normalizedImportId.includes('.server') || /(^|\/)server(\/|$)/.test(normalizedImportId);
  };

  const getImportSpecifiers = (ctx: Rolldown.PluginContext, code: string): string[] => {
    const imports = new Set<string>();

    const addSource = (source: any) => {
      if (typeof source?.value === 'string') {
        imports.add(source.value);
      }
    };

    const stack = [ctx.parse(code) as any];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node || typeof node !== 'object' || typeof node.type !== 'string') {
        continue;
      }

      if (node.type === 'ImportDeclaration' && node.importKind !== 'type') {
        addSource(node.source);
      } else if (
        (node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') &&
        node.exportKind !== 'type'
      ) {
        addSource(node.source);
      } else if (node.type === 'ImportExpression') {
        addSource(node.source);
      } else if (node.type === 'CallExpression' && node.callee?.type === 'Import') {
        addSource(node.arguments?.[0]);
      }

      for (const key of Object.keys(node)) {
        if (key === 'parent') {
          continue;
        }
        const value = node[key];
        if (Array.isArray(value)) {
          for (const child of value) {
            stack.push(child);
          }
        } else {
          stack.push(value);
        }
      }
    }

    return Array.from(imports);
  };

  const assertClientTransformCanImport = async (
    ctx: Rolldown.PluginContext,
    code: string,
    resolveImporterId: string,
    importerId = resolveImporterId
  ) => {
    if (!mightContainServerOnlyImport(code)) {
      return;
    }
    for (const importId of getImportSpecifiers(ctx, code)) {
      if (!isServerOnlyImportCandidate(importId)) {
        continue;
      }
      assertClientCanImport(importId, importerId);
      const resolved = await ctx.resolve(importId, resolveImporterId, { skipSelf: true });
      if (resolved) {
        assertClientCanImport(normalizePath(parseId(resolved.id).pathId), importerId);
      }
    }
  };

  const assertClientTransformOutputCanImport = async (
    ctx: Rolldown.PluginContext,
    output: TransformOutput,
    srcDir: string,
    importerId?: string,
    additionalOnly = false
  ) => {
    const path = getPath();
    for (const mod of output.modules) {
      if (additionalOnly && !isAdditionalFile(mod)) {
        continue;
      }
      const outputPath = normalizePath(path.join(srcDir, mod.path));
      await assertClientTransformCanImport(ctx, mod.code, outputPath, importerId ?? outputPath);
    }
  };

  let resolveIdCount = 0;
  let doNotEdit = false;
  /**
   * This resolves virtual names and QRL segments/entries. All the rest falls through. We must
   * always return a value for QRL segments because they don't exist on disk.
   *
   * Note: During development, the QRL filenames will be of the form
   * `${parentUrl}_${name}_${hash}.js`, and we might get requests for QRLs from the client before
   * the parent was built. That means we need to recover the parent from the URL and then in the
   * `load()` phase ensure it is built first.
   */
  const resolveId = async (
    ctx: Rolldown.PluginContext,
    id: string,
    importerId: string | undefined,
    resolveOpts?: QwikResolveIdOptions
  ) => {
    if (isLinkedBuildId(id) || (importerId !== undefined && isLinkedBuildId(importerId))) {
      return linkedBuild.resolveId(ctx, id, importerId);
    }
    if (isVirtualId(id)) {
      return;
    }

    // Intercept requests to open in editor
    const editMatch = devServer && /^(.*)\?editor(:(\d+)(:\d+)?)?$/.exec(id);
    if (editMatch) {
      // Throttle so we don't open multiple times on re-resolve
      if (!doNotEdit) {
        doNotEdit = true;
        setTimeout(() => (doNotEdit = false), 500);

        const [, origId, location] = editMatch;
        // Find the actual file on disk by asking vite to resolve it
        const resolved = await ctx.resolve(origId, importerId);
        if (resolved) {
          const devEnv = ctx.environment as DevEnvironment;
          const file = devEnv.moduleGraph.getModuleById(resolved.id)?.file;
          if (file) {
            const path = `${file}${location}`;
            try {
              console.warn(`Opening in editor: ${path}`);
              const launchEditor = (await import('launch-editor')).default;
              launchEditor(path);
            } catch (e: any) {
              console.error(`Failed to open editor: ${e.message}`);
            }
          }
        }
      }
      return { id: `\0editor` };
    }

    const count = resolveIdCount++;
    const isServer = getIsServer(ctx, resolveOpts);
    debug(`resolveId(${count})`, `begin ${id} | ${isServer ? 'server' : 'client'} | ${importerId}`);

    const parsedImporterId = importerId && parseId(importerId);
    importerId = parsedImporterId && normalizePath(parsedImporterId.pathId);

    // Relative paths must be resolved vs the importer
    if (id.startsWith('.') && parsedImporterId) {
      const path = getPath();
      // a virtual parent has no real dir; its segments register under srcDir + parent path
      const importerDir =
        isVirtualId(parsedImporterId.pathId) && opts.srcDir
          ? path.join(opts.srcDir, path.dirname(parsedImporterId.pathId))
          : path.dirname(parsedImporterId.pathId);
      if (importerDir) {
        id = path.resolve(importerDir, id);
      }
    }

    // Split query, remove windows path encoding etc
    const parsedId = parseId(id);
    const pathId = normalizePath(parsedId.pathId);

    let result: Rolldown.ResolveIdResult;

    /** At this point, the request has been normalized. */
    if (!(devServer && resolveOpts?.scan)) {
      assertClientCanImport(pathId, importerId, isServer);
    }

    const testResolution = await testResume?.resolveId(
      devServer,
      pathId,
      importerId,
      isServer,
      normalizePath
    );
    if (testResolution !== undefined) {
      return testResolution;
    }

    if (
      /**
       * Check if we know the QRL. During regular builds, we'll encounter and build parents before
       * their QRLs, so this will always match.
       */
      getParentId(pathId)
    ) {
      debug(`resolveId(${count}) Resolved already known ${pathId}`);
      result = {
        id: pathId + parsedId.query,
        moduleSideEffects: false,
      };
    } else if (
      /**
       * Now the requests we handle are for one of the virtual modules, or a QRL segment that hasn't
       * been transformed yet.
       */

      // We test with endsWith because the dev server adds the base pathname
      pathId.endsWith(QWIK_BUILD_ID)
    ) {
      if (opts.resolveQwikBuild) {
        debug(`resolveId(${count})`, 'Resolved', QWIK_BUILD_ID);
        result = {
          id: QWIK_BUILD_ID,
          moduleSideEffects: false,
        };
      }
    } else if (pathId.endsWith(QWIK_CLIENT_MANIFEST_ID)) {
      console.error(
        `${importerId ? `${importerId}: ` : ''}importing ${QWIK_CLIENT_MANIFEST_ID} is deprecated. Use \`getClientManifest()\` instead.`
      );
      debug(`resolveId(${count})`, 'Resolved', QWIK_CLIENT_MANIFEST_ID);
      result = {
        id: QWIK_CLIENT_MANIFEST_ID,
        moduleSideEffects: false,
      };
    } else if (!devServer && !isServer && pathId.endsWith(QWIK_PRELOADER_ID)) {
      debug(`resolveId(${count})`, 'Resolved', QWIK_PRELOADER_ID);
      const preloader = await ctx.resolve(QWIK_PRELOADER_ID, importerId, {
        skipSelf: true,
      });
      if (preloader) {
        if (!preloaderChunkRef) {
          preloaderChunkRef = ctx.emitFile({
            id: preloader.id,
            type: 'chunk',
            preserveSignature: 'allow-extension',
          });
        }
        return preloader;
      }
    } else if (pathId.endsWith(QWIK_HANDLERS_ID) || pathId === QWIK_CATCH_HANDLERS_ID) {
      debug(`resolveId(${count})`, 'Resolved', QWIK_HANDLERS_ID);
      result = {
        id: pathId === QWIK_CATCH_HANDLERS_ID ? QWIK_CATCH_HANDLERS_ID : QWIK_HANDLERS_ID,
        moduleSideEffects: false,
      };
    } else {
      // If qwik core is loaded, also add the handlers
      if (!isServer && shouldAddHandlers && shouldAutoAddHandlers(pathId, opts)) {
        shouldAddHandlers = false;
        const handlersId = '@qwik.dev/core/handlers.mjs';
        const key = await ctx.resolve(handlersId, importerId, {
          skipSelf: true,
        });
        if (!key) {
          throw new Error(`Failed to resolve ${handlersId}`);
        }
        handlersChunkRef = ctx.emitFile({
          id: key.id,
          type: 'chunk',
          preserveSignature: 'allow-extension',
          name: 'handlers',
        });
      }

      const qrlMatch = /^(?<parent>.*\.[mc]?[jt]sx?)_(?<name>[^/]+)\.js(?<query>$|\?.*$)/.exec(id)
        ?.groups as { parent: string; name: string; query: string } | undefined;

      /**
       * If this looks like a dev qrl filename, it doesn't matter who imports, we have the parentId
       * embedded.
       */
      if (qrlMatch) {
        const { parent, name, query } = qrlMatch;

        const resolvedParent =
          testResume?.getTestSource(parent) !== undefined
            ? { id: parent }
            : await ctx.resolve(parent, importerId, { skipSelf: true });
        if (resolvedParent) {
          // Vite likes to add ?v=1234... to the end of the id
          const parentId = resolvedParent.id.split('?')[0];
          /**
           * A request possibly from the browser. It could be our own QRL request or an import URL
           * generated by vite. In any case, only Vite fully knows how to resolve it. Therefore, we
           * must recombine the resolved parent path with the QRL name.
           */
          const isDevUrl = devServer && importerId?.endsWith('.html');
          const resolvedId = isDevUrl ? `${parentId}_${name}.js` : pathId;
          debug(`resolveId(${count})`, `resolved to QRL ${name} of ${parentId}`);
          // Save for lookup by load()
          parentIds.set(resolvedId, parentId);
          result = {
            id: resolvedId + query,
            // QRL segments can't have side effects. Probably never useful, but it's here for consistency
            moduleSideEffects: false,
          };
        } else {
          console.error(`resolveId(${count})`, `QRL parent ${parent} does not exist!`);
        }
      } else if (importerId) {
        /**
         * When we get here it's neither a virtual module nor a QRL segment. However, Rollup can ask
         * us to resolve imports from QRL segments. It seems like importers need to exist on disk
         * for this to work automatically, so for segments we resolve via the parent instead.
         *
         * Note that when a this happens, the segment was already resolved and transformed, so we
         * know about it.
         */
        const resumeResolution = await testResume?.resolveId(
          devServer,
          id,
          importerId,
          isServer,
          normalizePath
        );
        if (resumeResolution !== undefined) {
          return resumeResolution;
        }
        const importerParentId = getParentId(importerId);
        if (importerParentId) {
          debug(`resolveId(${count}) end`, `resolving via ${importerParentId}`);
          // This returns a promise that we can't await because of deadlocking
          const viaParent = ctx.resolve(id, importerParentId, { skipSelf: true });
          if (shouldPreferClientFlavor(ctx, resolveOpts, id)) {
            const cached = clientFlavorEntries.get(id);
            if (cached !== undefined) {
              return cached ?? viaParent;
            }
            return preferClientFlavor(id, viaParent);
          }
          return viaParent;
        }
      }
    }

    if (result == null && shouldPreferClientFlavor(ctx, resolveOpts, id)) {
      // qwik libraries ship dual flavors; client environments prefer the client entry
      const cached = clientFlavorEntries.get(id);
      if (cached !== undefined) {
        if (cached !== null) {
          return cached;
        }
      } else if (typeof ctx.resolve === 'function') {
        return preferClientFlavor(id, ctx.resolve(id, importerId, { skipSelf: true }));
      }
    }

    debug(`resolveId(${count}) end`, (result as any)?.id || result);
    return result;
  };

  /**
   * The compiler can't read tsconfig, so let Vite resolve it for this file and report which
   * decorator lowering it enables.
   */
  const resolveDecoratorOptions = async (
    ctx: Rolldown.PluginContext,
    pathId: string,
    code: string
  ): Promise<DecoratorOptions | undefined> => {
    if (!mightContainDecorators(code)) {
      return undefined;
    }
    // Resolve vite from this bundle, not from the optimizer package.
    const { transformWithOxc }: typeof import('vite') = await import('vite');
    const probe = await transformWithOxc(
      '@probe class C { @probe p: string }',
      pathId,
      { lang: 'ts', sourcemap: false },
      undefined,
      (ctx.environment as DevEnvironment | undefined)?.config
    );
    const isLegacy = !probe.code.includes('@probe');
    if (!isLegacy) {
      return undefined;
    }
    return { legacy: true, emitDecoratorMetadata: probe.code.includes('design:type') };
  };

  let loadCount = 0;
  const load = async (
    ctx: Rolldown.PluginContext,
    id: string,
    loadOpts?: Parameters<Extract<Plugin['load'], Function>>[1]
  ): Promise<Rolldown.LoadResult> => {
    if (isLinkedBuildId(id)) {
      const loaded = await linkedBuild.load(ctx, id);
      // linked output never passes through transform; a library keeps the flags for its consumer
      if (loaded !== null && opts.target !== 'lib') {
        loaded.code = replaceExperimentalFlags(loaded.code, opts.experimental);
        const withManifest = await injectServerManifest(loaded.code, getIsServer(ctx, loadOpts));
        if (withManifest !== null) {
          loaded.code = withManifest.toString();
        }
      }
      return loaded;
    }
    if (id === '\0editor') {
      // This doesn't get used, but we need to return something
      return '"opening in editor"';
    }
    if (isVirtualId(id)) {
      return;
    }
    const count = loadCount++;
    const isServer = getIsServer(ctx, loadOpts);

    const parsedId = parseId(id);
    const pathId = normalizePath(parsedId.pathId);
    assertClientCanImport(pathId, undefined, isServer);
    if (id.startsWith('/@fs/')) {
      return;
    }

    // Virtual modules
    if (opts.resolveQwikBuild && id === QWIK_BUILD_ID) {
      debug(`load(${count})`, QWIK_BUILD_ID, opts.buildMode);
      return {
        moduleSideEffects: false,
        code: getQwikBuildModule(isServer, opts.target),
      };
    }
    if (id === QWIK_CLIENT_MANIFEST_ID) {
      debug(`load(${count})`, QWIK_CLIENT_MANIFEST_ID, opts.buildMode);
      return {
        moduleSideEffects: false,
        code: `import { getClientManifest } from '@qwik.dev/core'; export const manifest = getClientManifest();\n`,
      };
    }
    /**
     * In dev mode, we need a path to core for qrls. However, we don't know what that is. By
     * re-exporting the core symbols, we let Vite provide the correct path to core and we prevent
     * duplicate Qwik instances.
     */
    if (id === QWIK_CATCH_HANDLERS_ID) {
      return {
        moduleSideEffects: false,
        code: `export { _catchError, _Catch, _caR } from '@qwik.dev/core';`,
      };
    }
    if (id === QWIK_HANDLERS_ID) {
      debug(`load(${count})`, QWIK_HANDLERS_ID, opts.buildMode);
      return {
        moduleSideEffects: false,
        code: `export * from '@qwik.dev/core';`,
      };
    }

    // QRL segments
    id = pathId;
    const outputs = isServer ? serverTransformedOutputs : clientTransformedOutputs;
    if (devServer && !testResume?.hasOutput(id) && !outputs.has(id)) {
      // in dev mode, it could be that the id is a QRL segment that wasn't transformed yet
      const parentId = getParentId(id);
      if (parentId) {
        // building here via ctx.load doesn't seem to work (no transform), instead we use the devserver directly
        debug(`load(${count})`, 'transforming QRL parent', parentId);
        const parentModule = devServer.moduleGraph.getModuleById(parentId);
        if (parentModule) {
          await devServer.transformRequest(parentModule.url);
        } else {
          // The parent isn't in THIS server's graph — e.g. SSR was rendered in a
          // different vite server (test tooling, split server/browser SSR). Bootstrap
          // it by id so its QRL segments populate `outputs`. If it genuinely can't be
          // transformed, fall through to the graceful "not found" below rather than
          // throwing (id-vs-url resolution can differ on Windows / with a non-root base).
          try {
            await devServer.transformRequest(parentId);
          } catch (err) {
            console.error(`load(${count})`, `could not transform QRL parent ${parentId}:`, err);
          }
        }
        // The QRL segment should exist now
        if (!testResume?.hasOutput(id) && !outputs.has(id)) {
          debug(`load(${count})`, `QRL segment ${id} not found in ${parentId}`);
          return null;
        }
      }
    }

    const transformedModule = testResume?.getOutput(id, isServer) ?? outputs.get(id);

    if (transformedModule) {
      debug(`load(${count})`, 'Found', id);
      let { code } = transformedModule[0];
      const { map, segment } = transformedModule[0];
      const parentId = transformedModule[1];

      if (opts.target === 'test' && opts.testTarget === 'csr' && segment?.ctxName === '$') {
        code += `\nimport { noSerialize as __qwikTestNoSerialize } from '@qwik.dev/core';\n__qwikTestNoSerialize(${segment.name});`;
      }

      // In HMR mode, append self-accept code to QRL segments
      // When the parent file changes, Vite invalidates and re-serves the segment.
      // The custom event will ensure the re-rendering of mounted components, when non-segment files are changed.
      // This is needed to propagate changes from imports that are not QRL parents, for example styles.
      if (devServer?.hot && parentId && opts.devTools.hmr && segment?.ctxName !== 'worker$') {
        const parentUrl = parentId.startsWith(opts.rootDir!)
          ? parentId.slice(opts.rootDir!.length)
          : parentId;
        code +=
          `\nif (import.meta.hot && typeof document !== 'undefined') {import.meta.hot.accept(()=>{` +
          `document.dispatchEvent(new CustomEvent('qHmr', {detail: {files:[${JSON.stringify(parentUrl)}], t: document.__hmrT}}));` +
          `});}`;
      }

      return { code, map, meta: { segment } };
    }

    if (
      !devServer &&
      !isServer &&
      opts.target === 'client' &&
      LIBRARY_SEGMENT_CHUNK_FILE.test(pathId) &&
      !emittedLibrarySegmentChunks.has(id)
    ) {
      // precompiled library segment chunks stay exporting chunks so the manifest can
      // map their symbols; otherwise rollup merges them into their static importer
      emittedLibrarySegmentChunks.add(id);
      ctx.emitFile({
        id,
        type: 'chunk',
        preserveSignature: 'allow-extension',
      });
    }

    debug(`load(${count})`, 'Not a QRL or virtual module', id);
    return null;
  };

  let theManifest: string | null | undefined;
  let transformCount = 0;
  const transform = async function (
    ctx: Rolldown.PluginContext,
    code: string,
    id: string,
    transformOpts = {} as Parameters<Extract<Plugin['transform'], Function>>[2]
  ): Promise<Rolldown.SourceDescription | undefined> {
    if (usesLinkedBuild()) {
      assertClientCanImport(
        normalizePath(parseId(id).pathId),
        undefined,
        getIsServer(ctx, transformOpts)
      );
      const linked = await linkedBuild.transform(code, normalizePath(id), {
        decorator: await resolveDecoratorOptions(ctx, parseId(id).pathId, code),
        inspector: stampsInspector(),
      });
      if (linked !== null) {
        return linked;
      }
    }
    // `.qwik.jsx` virtual modules (image ?jsx imports) carry real JSX and must be compiled
    if (isVirtualId(id) && !parseId(id).pathId.endsWith('.qwik.jsx')) {
      return;
    }
    const isServer = getIsServer(ctx, transformOpts);
    const currentOutputs = isServer ? serverTransformedOutputs : clientTransformedOutputs;
    if (testResume?.hasOutput(id) || currentOutputs.has(id)) {
      // This is a QRL segment, and we don't need to process it any further
      return;
    }

    let shouldReturn = false;

    const count = transformCount++;

    const optimizer = getOptimizer();
    const path = getPath();

    const { pathId } = parseId(id);
    const normalizedPathId = normalizePath(pathId);
    assertClientCanImport(normalizedPathId, undefined, isServer);
    const parsedPathId = path.parse(pathId);
    const dir = parsedPathId.dir;
    const base = parsedPathId.base;
    let map;
    let meta;

    const mode =
      opts.target === 'lib'
        ? 'lib'
        : opts.buildMode === 'development'
          ? devServer?.hot && opts.devTools.hmr
            ? 'hmr'
            : 'dev'
          : 'prod';

    if (mode !== 'lib') {
      const replaced = replaceExperimentalFlags(code, opts.experimental);
      shouldReturn ||= replaced !== code;
      code = replaced;
    }

    if (isQwikTransformedPath(pathId)) {
      /** Strip client|server code from qwik server|client, but not in lib/test */
      const strip = opts.target === 'client' || opts.target === 'ssr';
      debug(
        `transform(${count})`,
        `Transforming ${id} (for: ${isServer ? 'server' : 'client'}${strip ? ', strip' : ''})`
      );

      let filePath = base;
      if (opts.srcDir) {
        filePath = path.relative(opts.srcDir, pathId);
      }
      filePath = normalizePath(filePath);
      const srcDir = opts.srcDir ? opts.srcDir : normalizePath(dir);
      const entryStrategy: EntryStrategy = opts.entryStrategy;
      let devPath: string | undefined;
      const moduleGraph =
        (ctx.environment as DevEnvironment | undefined)?.moduleGraph ?? devServer?.moduleGraph;
      if (moduleGraph) {
        devPath = moduleGraph.getModuleById(pathId)?.url;
        // Fallback: if the module isn't in the graph yet (first transform),
        // compute a root-relative URL path that matches what hotUpdate sends.
        if (!devPath && opts.rootDir) {
          const rootDir = normalizePath(opts.rootDir);
          const normalizedId = normalizePath(pathId);
          if (normalizedId.startsWith(rootDir)) {
            devPath = normalizedId.slice(rootDir.length);
            if (!devPath.startsWith('/')) {
              devPath = '/' + devPath;
            }
          }
        }
      }
      const transformOpts: TransformModulesOptions = {
        input: [{ code, path: filePath, devPath }],
        entryStrategy: isServer ? { type: 'hoist' } : entryStrategy,
        minify: 'simplify',
        // Always enable sourcemaps in dev for click-to-source
        sourceMaps: opts.sourcemap || 'development' === opts.buildMode,
        transpileTs: true,
        transpileJsx: true,
        explicitExtensions: true,
        preserveFilenames: true,
        srcDir,
        rootDir: opts.rootDir,
        mode,
        scope: opts.scope || undefined,
        isServer,
        decorator: await resolveDecoratorOptions(ctx, pathId, code),
        inspector: stampsInspector(),
      };

      if (strip) {
        if (isServer) {
          transformOpts.stripCtxName = CLIENT_STRIP_CTX_NAME;
          transformOpts.stripEventHandlers = true;
          transformOpts.regCtxName = REG_CTX_NAME;
        } else {
          transformOpts.stripCtxName = [...SERVER_STRIP_CTX_NAME, ...(opts.strip.ctxName ?? [])];
          transformOpts.stripExports = [...SERVER_STRIP_EXPORTS, ...(opts.strip.exports ?? [])];
        }
      }
      if (opts.target === 'test' && opts.testTarget === 'resume') {
        transformOpts.stripCtxName = CLIENT_STRIP_CTX_NAME;
        transformOpts.stripEventHandlers = true;
        transformOpts.regCtxName = REG_CTX_NAME;
      }

      const now = Date.now();
      const resumeTransform = await testResume?.transform(
        transformOpts,
        normalizedPathId,
        srcDir,
        path,
        normalizePath
      );
      const newOutput = resumeTransform?.output ?? (await transformModules(transformOpts));
      debug(`transform(${count})`, `done in ${Date.now() - now}ms`);
      if (devPath) {
        const resolveWorkerChunkPath = createDevWorkerQrlChunkResolver(devPath);
        for (const outputModule of newOutput.modules) {
          outputModule.code = rewriteWorkerQrlChunkPlaceholders(
            outputModule.code,
            resolveWorkerChunkPath
          );
        }
      }
      const module =
        resumeTransform?.root ?? newOutput.modules.find((mod) => !isAdditionalFile(mod))!;
      const additionalModules =
        resumeTransform?.modules ?? newOutput.modules.filter((mod) => mod !== module);

      if (shouldAssertClientImports(isServer)) {
        await assertClientTransformOutputCanImport(ctx, newOutput, srcDir, normalizedPathId);
      } else if (shouldValidateDevSsrClientOutput(isServer) && mightContainServerOnlyImport(code)) {
        const clientTransformOpts: TransformModulesOptions = {
          ...transformOpts,
          entryStrategy,
          isServer: false,
        };
        if (strip) {
          clientTransformOpts.stripCtxName = [
            ...SERVER_STRIP_CTX_NAME,
            ...(opts.strip.ctxName ?? []),
          ];
          clientTransformOpts.stripExports = [
            ...SERVER_STRIP_EXPORTS,
            ...(opts.strip.exports ?? []),
          ];
          clientTransformOpts.stripEventHandlers = undefined;
          clientTransformOpts.regCtxName = undefined;
        }
        await assertClientTransformOutputCanImport(
          ctx,
          await optimizer.transformModules(clientTransformOpts),
          srcDir,
          normalizedPathId,
          true
        );
      }

      // uncomment to show transform results
      // debug({ isServer, strip }, transformOpts, newOutput);
      diagnosticsCallback(newOutput.diagnostics, optimizer, srcDir);

      if (isServer) {
        if (newOutput.diagnostics.length === 0 && linter) {
          linter.lint(ctx, code, id);
        }
      } else {
        clientResults.set(id, newOutput);
      }
      const deps = new Set<string>();
      for (const mod of additionalModules) {
        // TODO handle noop modules
        const key = normalizePath(path.join(srcDir, mod.path));
        debug(`transform(${count})`, `segment ${key}`, mod.segment!.displayName);
        if (!resumeTransform) {
          parentIds.set(key, id);
          currentOutputs.set(key, [mod, id]);
        }
        deps.add(key);
        if (devServer) {
          const mod = devServer.moduleGraph.getModuleById(key);
          if (mod) {
            // not sure if this works
            devServer.moduleGraph.invalidateModule(mod);
          }
        }
        if ((opts.target === 'client' || (opts.target === 'lib' && !isServer)) && !devServer) {
          // rollup must be told about all entry points; lib client flavors need every
          // segment as an exporting chunk so consumer manifests can map its symbol
          ctx.emitFile({
            id: key,
            type: 'chunk',
            preserveSignature: 'allow-extension',
          });
        }
        // Notify segment callbacks
        if (mod.segment) {
          emitCatchHandler(ctx, mod.segment);
        }
        if (mod.segment && segmentCallbacks.size > 0) {
          for (const cb of segmentCallbacks) {
            cb(id, mod.segment);
          }
        }
      }
      ctx.addWatchFile(id);

      code =
        opts.target === 'test' && opts.testTarget !== undefined && testResume !== undefined
          ? testResume.injectRuntime(module.code, normalizedPathId, opts.testTarget)
          : module.code;
      map = module.map;
      meta = {
        segment: module.segment,
        qwikdeps: Array.from(deps),
      };
      shouldReturn = true;
    }

    const withManifest = await injectServerManifest(code, isServer);
    if (withManifest !== null) {
      code = withManifest.toString();
      // Don't clobber the original source map if we already have one from the transform
      map ||= withManifest.generateMap({ source: id, includeContent: false });
      shouldReturn = true;
      debug(`transform(${count})`, `Replaced globalThis.${globalManifestKey} with manifest input`);
    }

    if (shouldReturn) {
      if (isPublicVirtualId(id)) {
        map = null;
      }
      return { code, map, meta };
    }
    debug(`transform(${count})`, 'Not transforming', id);
  };

  type OutputAnalyzer = {
    addInjection: (b: GlobalInjections) => void;
    generateManifest: (extra?: Partial<QwikManifest>) => Promise<QwikManifest>;
    canonPath: (p: string) => string;
  };

  const createOutputAnalyzer = (
    rollupBundle: Rolldown.OutputBundle,
    getModuleInfo: Rolldown.PluginContext['getModuleInfo'],
    qwikLoaderFileName?: string,
    preloaderFileName?: string,
    handlersFileName?: string
  ) => {
    const injections: GlobalInjections[] = [];

    const outputAnalyzer: OutputAnalyzer = {
      addInjection: (b: GlobalInjections) => injections.push(b),
    } as Partial<OutputAnalyzer> as OutputAnalyzer;

    outputAnalyzer.generateManifest = async (extra?: Partial<QwikManifest>) => {
      const optimizer = getOptimizer();
      const path = optimizer.sys.path;

      const buildPath = path.resolve(opts.rootDir, opts.outDir, 'build');
      const canonPath = (p: string) =>
        path.relative(buildPath, path.resolve(opts.rootDir, opts.outDir, p));
      outputAnalyzer.canonPath = canonPath;

      const segments = Array.from(clientResults.values())
        .flatMap((r) => r.modules)
        .map((mod) => mod.segment)
        .filter((h) => !!h) as SegmentAnalysis[];

      const manifest = generateManifestFromBundles(
        path,
        segments,
        injections,
        rollupBundle,
        opts,
        debug,
        canonPath,
        getModuleInfo,
        qwikLoaderFileName,
        preloaderFileName,
        handlersFileName
      );
      if (extra) {
        Object.assign(manifest, extra);
      }

      for (const symbol of Object.values(manifest.symbols)) {
        if (symbol.origin) {
          symbol.origin = normalizePath(symbol.origin);
        }
      }

      for (const bundle of Object.values(manifest.bundles)) {
        if (bundle.origins) {
          bundle.origins = bundle.origins.sort();
        }
      }

      manifest.manifestHash = hashCode(JSON.stringify(manifest));

      return manifest;
    };

    return outputAnalyzer;
  };

  const getOptions = () => opts;

  /** Whether a module's output depends on in-memory state that a transform cache would skip. */
  const isCompiledModule = (id: string) => {
    const { pathId } = parseId(id);
    return (
      isQwikTransformedPath(pathId) ||
      !!testResume?.hasOutput(pathId) ||
      clientTransformedOutputs.has(pathId) ||
      serverTransformedOutputs.has(pathId)
    );
  };

  const getTransformedOutputs = () => {
    return Array.from(clientTransformedOutputs.values()).map((t) => {
      return t[0];
    });
  };

  const debug = (...str: any[]) => {
    if (opts.debug) {
      // eslint-disable-next-line no-console
      console.debug(`[QWIK PLUGIN: ${id}]`, ...str);
    }
  };

  const log = (...str: any[]) => {
    // eslint-disable-next-line no-console
    console.log(`[QWIK PLUGIN: ${id}]`, ...str);
  };

  const onDiagnostics = (cb: (d: Diagnostic[], optimizer: Optimizer, srcDir: string) => void) => {
    diagnosticsCallback = cb;
  };

  /** Convert windows backslashes to forward slashes if possible */
  const normalizePath = (id: string) => lazyNormalizePath(id);

  function getQwikBuildModule(isServer: boolean, _target: QwikBuildTarget) {
    const isDev = opts.buildMode === 'development';
    if (isDev) {
      return `// @qwik.dev/core/build
export const isBrowser = /*#__PURE__*/ (() =>
  typeof window !== 'undefined' &&
  typeof HTMLElement !== 'undefined' &&
  !!window.document &&
  String(HTMLElement).includes('[native code]'))();
export const isServer = !isBrowser;
export const isDev = true;
`;
    }

    return `// @qwik.dev/core/build
export const isServer = ${JSON.stringify(isServer)};
export const isBrowser = ${JSON.stringify(!isServer)};
export const isDev = ${JSON.stringify(isDev)};
`;
  }

  /** The server bundle carries the client manifest where core reads it; null when nothing to do. */
  async function injectServerManifest(
    code: string,
    isServer: boolean
  ): Promise<MagicString | null> {
    if (!code.includes(`globalThis.${globalManifestKey}`)) {
      return null;
    }
    if (theManifest === undefined) {
      theManifest = await getQwikServerManifest(isServer);
    }
    return replaceManifestPlaceholder(code, theManifest);
  }

  async function getQwikServerManifest(isServer: boolean) {
    if (
      !opts.manifestInput &&
      opts.target === 'ssr' &&
      opts.buildMode === 'production' &&
      maybeFs
    ) {
      const path = getPath();
      let clientManifestPath =
        opts.manifestInputPath || path.resolve(opts.clientOutDir, Q_MANIFEST_FILENAME);
      if (!(await maybeFs.promises.stat(clientManifestPath).catch(() => false))) {
        clientManifestPath = path.resolve(opts.rootDir, CLIENT_OUT_DIR, Q_MANIFEST_FILENAME);
      }
      try {
        const clientManifestStr = await maybeFs.promises.readFile(clientManifestPath, 'utf-8');
        opts.manifestInput = getValidManifest(JSON.parse(clientManifestStr)) || null;
        // eslint-disable-next-line no-console
        console.info('Read client manifest from', clientManifestPath);
      } catch (e) {
        console.warn(
          `\n==========\n` +
            `Could not read Qwik client manifest ${clientManifestPath}.\n` +
            `Make sure you provide it to the qwikVite plugin via the \`manifestInput\` \`manifestInputPath\`  arguments, or to the SSR renderer via the \`manifest\` argument, or define it in \`globalThis.__QWIK_MANIFEST__\` before the server bundle is loaded, or embed it in the server bundle by replacing \`globalThis.__QWIK_MANIFEST__\`.\n` +
            `Without the manifest, the SSR renderer will not be able to generate event handlers.\n` +
            `(${e})\n` +
            `==========\n`
        );
      }
    }

    const manifest = isServer ? opts.manifestInput : null;
    let serverManifest: ServerQwikManifest | null = null;
    if (manifest?.manifestHash) {
      serverManifest = {
        manifestHash: manifest.manifestHash,
        core: manifest.core,
        preloader: manifest.preloader,
        qwikLoader: manifest.qwikLoader,
        bundleGraphAsset: manifest.bundleGraphAsset,
        injections: manifest.injections,
        mapping: manifest.mapping,
        bundleGraph: manifest.bundleGraph,
      };
    }
    return serverManifest && JSON.stringify(serverManifest);
  }

  function setSourceMapSupport(sourcemap: boolean) {
    opts.sourcemap = sourcemap;
  }

  /** Follows the `globalThis.qInspector` define, which the dev tools read at runtime. */
  function setInspector(isEnabled: boolean) {
    isInspectorEnabled = isEnabled;
  }

  /** Boolean values the host defines, so the linker can decide a branch the bundler cannot. */
  function setBuildConstants(constants: Readonly<Record<string, boolean>>) {
    buildConstants = constants;
  }

  // Only used in Vite dev mode, called per-environment
  function hotUpdate(environment: DevEnvironment, ctx: HotUpdateOptions) {
    const isServer = environment.name === 'ssr';
    debug('hotUpdate()', ctx.file, environment.name);

    const outputs = isServer ? serverTransformedOutputs : clientTransformedOutputs;
    testResume?.clear();

    for (const mod of ctx.modules) {
      const { id } = mod;
      if (id) {
        debug('hotUpdate()', `invalidate ${id}`);
        clientResults.delete(id);
        for (const [key, [_, parentId]] of outputs) {
          if (parentId === id) {
            debug('hotUpdate()', `invalidate ${id} segment ${key}`);
            outputs.delete(key);
            const segMod = environment.moduleGraph.getModuleById(key);
            if (segMod) {
              environment.moduleGraph.invalidateModule(segMod);
            }
          }
        }
      }
    }
  }

  const isLoadedOnlyOnDemand = (module: Rolldown.ModuleInfo | null) =>
    module !== null && module.importers.length === 0 && module.dynamicImporters.length > 0;

  /** Client-only; the server bundle needs no Qwik chunking. */
  const codeSplitting = (): CodeSplittingOptions => {
    const getSegmentGroupName = (segment: SegmentAnalysis) => {
      // Group segments by entry or Qwik Insights hash.
      const chunkName =
        (opts.entryStrategy as SmartEntryStrategy).manual?.[segment.hash] || segment.entry;
      return chunkName ? sanitizeChunkGroupName(chunkName) : null;
    };
    // A styles value that isn't a plain re-export (`useStyles$(`${a}${b}`)`) reads its imports
    // on load. Left to the bundler, they land in the segment's entry chunk, which cycles with the
    // group chunk and is read before it runs. So they join the styles segments' group.
    const getValueImportGroupName = (info: ModuleInfo, ctx: ChunkingContext) => {
      if (info.isEntry || info.dynamicImporters.length || !info.importers.length) {
        return null;
      }
      const groupNames = new Set<string | null>();
      for (const importer of info.importers) {
        const importerInfo = ctx.getModuleInfo(importer);
        const segment = importerInfo?.meta.segment as SegmentAnalysis | undefined;
        if (!segment || !isStylesValueSegment(segment, importerInfo!.code)) {
          return null;
        }
        groupNames.add(getSegmentGroupName(segment));
      }
      const [groupName] = groupNames;
      return groupNames.size === 1 ? groupName : null;
    };
    const getGroupName = (id: string, ctx: ChunkingContext): string | null => {
      const info = ctx?.getModuleInfo(id);
      if (!info) {
        return null;
      }
      const segment = info.meta.segment as SegmentAnalysis | undefined;
      return segment ? getSegmentGroupName(segment) : getValueImportGroupName(info, ctx);
    };
    return {
      groups: [
        // The handlers facade stays its own emitted entry: a group chunk mangles its export names.
        {
          // Merged in, a module core loads on demand needs a namespace helper that can form a cycle.
          name: (id: string, ctx: ChunkingContext) =>
            isLoadedOnlyOnDemand(ctx.getModuleInfo(id)) ? null : 'qwik-core',
          // Production ships one module per file under dist/core/; dev splits into core-*.mjs
          test: /[/\\](core|qwik)[/\\]dist[/\\](core((\.prod|\.min)?\.[cm]js$|[/\\]|-[^/\\]+\.[cm]js$)|async-local-storage\.[cm]js$)/,
          includeDependenciesRecursively: false,
        },
        {
          name: 'qwik-preloader',
          test: /(?:@qwik\.dev\/core\/build|[/\\](?:core|qwik)[/\\]dist[/\\]preloader\.[cm]js)$/,
          includeDependenciesRecursively: false,
        },
        {
          includeDependenciesRecursively: false,
          name: getGroupName,
        },
      ],
    };
  };

  async function generateManifest(
    ctx: Rolldown.PluginContext,
    rollupBundle: Rolldown.OutputBundle,
    bundleGraphAdders?: Set<BundleGraphAdder>,
    manifestExtra?: Partial<QwikManifest>
  ) {
    const qwikLoaderFileName = qwikLoaderChunkRef ? ctx.getFileName(qwikLoaderChunkRef) : undefined;
    const preloaderFileName = preloaderChunkRef ? ctx.getFileName(preloaderChunkRef) : undefined;
    const handlersFileName = handlersChunkRef ? ctx.getFileName(handlersChunkRef) : undefined;
    const outputAnalyzer = createOutputAnalyzer(
      rollupBundle,
      (id) => ctx.getModuleInfo(id),
      qwikLoaderFileName,
      preloaderFileName,
      handlersFileName
    );
    const manifest = await outputAnalyzer.generateManifest(manifestExtra);

    manifest.platform = {
      ...manifestExtra?.platform,
      rollup: ctx.meta?.rollupVersion || '',
      env: optimizer.sys.env,
      os: optimizer.sys.os,
    };
    if (optimizer.sys.env === 'node') {
      manifest.platform!.node = process.versions.node;
    }

    const bundleGraph = convertManifestToBundleGraph(manifest, bundleGraphAdders);
    const bgAsset = ctx.emitFile({
      type: 'asset',
      name: 'bundle-graph.json',
      source: JSON.stringify(bundleGraph),
    });
    const bgPath = ctx.getFileName(bgAsset);
    manifest.bundleGraphAsset = bgPath;
    // The server manifest copies it for SSR.
    manifest.bundleGraph = bundleGraph;
    // we already generated the assets list so we need to update it
    manifest.assets![bgPath] = {
      name: 'bundle-graph.json',
      size: bundleGraph.length,
    };

    const manifestStr = JSON.stringify(manifest, null, '\t');
    ctx.emitFile({
      fileName: Q_MANIFEST_FILENAME,
      type: 'asset',
      source: manifestStr,
    });

    if (typeof opts.manifestOutput === 'function') {
      await opts.manifestOutput(manifest);
    }

    if (typeof opts.transformedModuleOutput === 'function') {
      await opts.transformedModuleOutput(getTransformedOutputs());
    }

    return manifest;
  }

  return {
    linkedBuild,
    buildStart,
    createOutputAnalyzer,
    getQwikBuildModule,
    getOptimizer,
    getOptions,
    getPath,
    getSys,
    getTransformedOutputs,
    init,
    load,
    debug,
    log,
    normalizeOptions,
    normalizePath,
    onDiagnostics,
    resolveId,
    segmentCallbacks,
    transform,
    validateSource,
    setSourceMapSupport,
    setBuildConstants,
    setInspector,
    configureServer,
    hotUpdate,
    codeSplitting,
    generateManifest,
    isCompiledModule,
  };
}

/** Convert windows backslashes to forward slashes */
export const makeNormalizePath = (sys: OptimizerSystem) => (id: string) => {
  if (typeof id === 'string') {
    if (isWin(sys.os)) {
      // MIT https://github.com/sindresorhus/slash/blob/main/license
      // Convert Windows backslash paths to slash paths: foo\\bar ➔ foo/bar
      const isExtendedLengthPath = id.startsWith('\\\\?\\');
      if (!isExtendedLengthPath) {
        const hasNonAscii = /[^\u0000-\u0080]+/.test(id); // eslint-disable-line no-control-regex
        if (!hasNonAscii) {
          id = id.replace(/\\/g, '/');
        }
      }
      // windows normalize
      return sys.path.posix.normalize(id);
    }
    // posix normalize
    return sys.path.normalize(id);
  }
  return id;
};

function isAdditionalFile(mod: TransformModule) {
  return mod.isEntry || mod.segment;
}

function shouldAutoAddHandlers(id: string, _opts: NormalizedQwikPluginOptions) {
  if (id.endsWith('@qwik.dev/core')) {
    return true;
  }
  const normalizedId = id.replace(/\\/g, '/');
  return (
    normalizedId.endsWith('/packages/qwik/src/core/index.ts') ||
    normalizedId.endsWith('/dist/core.mjs') ||
    normalizedId.endsWith('/dist/core.prod.mjs')
  );
}

const isPublicVirtualId = (id: string) => id.startsWith('virtual:');

/**
 * `__EXPERIMENTAL__.x` becomes `true` or `false` per the enabled features. It messes a bit with the
 * source map, but it's ok for if statements.
 *
 * @internal
 */
export function replaceExperimentalFlags(
  code: string,
  experimental: Partial<Record<ExperimentalFeatures, boolean>> | undefined
): string {
  return code.replaceAll(/__EXPERIMENTAL__\.(\w+)/g, (_, feature) =>
    experimental?.[feature as ExperimentalFeatures] ? 'true' : 'false'
  );
}

/**
 * Cheap pre-check; a false positive costs an extra transform and a Vite import, which the browser
 * REPL lacks. Bundler annotations like `/* @__PURE__ *\/` are not decorators.
 */
export const mightContainDecorators = (code: string) =>
  /(?:^|[\s(,])@(?!__PURE__|__NO_SIDE_EFFECTS__)[\p{ID_Start}$_]/mu.test(code);

const TRANSFORM_EXTS = {
  '.jsx': true,
  '.ts': true,
  '.tsx': true,
  // Markdown arrives as authored JSX from the router's transform.
  '.md': true,
  '.mdx': true,
  '.markdown': true,
} as const;

/**
 * Any file that matches this needs to be processed by Qwik to extract QRL segments etc. Used in
 * libraries.
 *
 * @internal
 */
export const TRANSFORM_REGEX = /\.qwik\.[mc]?js$/;

const isQwikTransformedPath = (pathId: string) =>
  pathId.slice(pathId.lastIndexOf('.')).toLowerCase() in TRANSFORM_EXTS ||
  TRANSFORM_REGEX.test(pathId);

export const QWIK_CORE_ID = '@qwik.dev/core';

export const QWIK_CORE_SERIALIZER_ID = '@qwik.dev/core/internal/serializer';

export const QWIK_BUILD_ID = '@qwik.dev/core/build';

export const QWIK_JSX_RUNTIME_ID = '@qwik.dev/core/jsx-runtime';

export const QWIK_JSX_DEV_RUNTIME_ID = '@qwik.dev/core/jsx-dev-runtime';

export const QWIK_CORE_SERVER = '@qwik.dev/core/server';

/** To be removed in v3 */
export const QWIK_CLIENT_MANIFEST_ID = '@qwik-client-manifest';

export const QWIK_PRELOADER_ID = '@qwik.dev/core/preloader';
/** @internal virtual import to ensure the _run etc handlers are exported as-is */
export const QWIK_HANDLERS_ID = '@qwik-handlers';
const QWIK_CATCH_HANDLERS_ID = '@qwik-catch-handlers';

export const SRC_DIR_DEFAULT = 'src';

export const CLIENT_OUT_DIR = 'dist';

export const SSR_OUT_DIR = 'server';

const LIB_OUT_DIR = 'lib';

export const Q_MANIFEST_FILENAME = 'q-manifest.json';

/** @public */
export interface QwikPluginDevTools {
  /**
   * Validates image sizes for CLS issues during development. In case of issues, provides you with a
   * correct image size resolutions. If set to `false`, image dev tool will be disabled.
   *
   * Default `true`
   */
  imageDevTools?: boolean | true;
  /**
   * Press-hold the defined keys to enable qwik dev inspector. By default the behavior is activated
   * by pressing the left or right `Alt` key. If set to `false`, qwik dev inspector will be
   * disabled.
   *
   * Valid values are `KeyboardEvent.code` values. Please note that the 'Left' and 'Right' suffixes
   * are ignored.
   */
  clickToSource?: string[] | false;
  /**
   * Enable HMR for Qwik components. When enabled, editing a component file re-renders only that
   * component without a full page reload, preserving client state.
   *
   * Set this to `false` for full page reloads on component edits.
   *
   * Default `true`
   */
  hmr?: boolean;
}

export interface QwikPluginOptions {
  csr?: boolean;
  buildMode?: QwikBuildMode;
  debug?: boolean;
  entryStrategy?: EntryStrategy;
  rootDir?: string;
  tsconfigFileNames?: string[];
  /** @deprecated No longer used */
  vendorRoots?: string[];
  manifestOutput?: ((manifest: QwikManifest) => Promise<void> | void) | null;
  manifestInput?: QwikManifest | null;
  manifestInputPath?: string | null;
  input?: string[] | string | { [entry: string]: string };
  outDir?: string;
  ssrOutDir?: string;
  clientOutDir?: string;
  srcDir?: string | null;
  scope?: string | null;
  /** @deprecated Not used */
  srcInputs?: TransformModuleInput[] | null;
  sourcemap?: boolean;
  resolveQwikBuild?: boolean;
  target?: QwikBuildTarget;
  transformedModuleOutput?:
    | ((transformedModules: TransformModule[]) => Promise<void> | void)
    | null;
  devTools?: QwikPluginDevTools;
  /**
   * Inline styles up to a certain size (in bytes) instead of using a separate file.
   *
   * Default: 20kb (20,000bytes)
   */
  inlineStylesUpToBytes?: number;
  /**
   * Run eslint on the source files for the ssr build or dev server. This can slow down startup on
   * large projects. Defaults to `true`
   */
  lint?: boolean;
  /**
   * Extra server-only names stripped from the client build, appended to the built-in lists.
   * `ctxName` entries are `$`-API name prefixes (like the built-in `route`, `server`,
   * `globalAction$`); `exports` entries are export names (like the built-in `onGet`).
   */
  strip?: { ctxName?: string[]; exports?: string[] };
  /**
   * Experimental features. These can come and go in patch releases, and their API is not guaranteed
   * to be stable between releases.
   */
  experimental?: (keyof typeof ExperimentalFeatures)[];
  testTarget?: 'csr' | 'resume' | 'ssr';
}

export interface NormalizedQwikPluginOptions extends Omit<
  Required<QwikPluginOptions>,
  'input' | 'vendorRoots' | 'srcInputs' | 'experimental' | 'testTarget'
> {
  input: string[] | { [entry: string]: string } | undefined;
  experimental: Record<keyof typeof ExperimentalFeatures, boolean> | undefined;
  testTarget: QwikPluginOptions['testTarget'];
}

export type QwikPlugin = ReturnType<typeof createQwikPlugin>;

/** @public */
export type QwikBuildTarget = 'client' | 'ssr' | 'lib' | 'test';

/** @public */
export type QwikBuildMode = 'production' | 'development';

const globalManifestKey = '__QWIK_MANIFEST__';

/**
 * `!globalThis.__QWIK_MANIFEST__` always becomes `false` (the build wires the manifest); the read
 * itself becomes the manifest JSON when one is known.
 *
 * @internal
 */
export function replaceManifestPlaceholder(code: string, manifestJson: string | null): MagicString {
  const placeholder = new RegExp(`(!?)globalThis\\.${globalManifestKey}`, 'g');
  return new MagicString(code).replace(placeholder, (read, isCheck) =>
    isCheck ? 'false' : (manifestJson ?? read)
  );
}

const STYLES_CTX_NAMES = new Set(['useStyles$', 'useStylesScoped$']);

/** A qrl of an imported binding, like `$(importedFn)`, compiles to a re-export without a value. */
const isReExportSegment = (code: string) => !code.includes('export const ');

/** Re-exported styles hold a live binding; only computed styles read imports on load. */
const isStylesValueSegment = (segment: SegmentAnalysis, code: string | null) =>
  STYLES_CTX_NAMES.has(segment.ctxName) && !!code && !isReExportSegment(code);
