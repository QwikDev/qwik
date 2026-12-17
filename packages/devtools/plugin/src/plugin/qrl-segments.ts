import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { posix } from 'node:path';
import type { QwikVitePluginApi, SegmentAnalysis } from '@qwik.dev/core/optimizer';
import { DEVTOOLS_MESSAGES, type DevQrlSegment, type DevQrlSnapshot } from '@qwik.dev/devtools/kit';
import { searchForWorkspaceRoot, type Plugin } from 'vite';
import { shouldTransformStatisticsSource } from './statistics/sourceTransforms';

type Segment = Pick<SegmentAnalysis, 'name' | 'ctxName' | 'canonicalFilename' | 'extension'>;

export function createQrlSegments() {
  const transformContext = new AsyncLocalStorage<object>();
  let restoreTransform: (() => void) | undefined;
  const pending = new Map<string, { token?: object; rows: Map<string, DevQrlSegment> }>();
  const files = new Map<string, DevQrlSegment[]>();
  const modules = new Map<string, DevQrlSegment>();
  const lookup = (id: string) => modules.get(id);
  // Hoisted SSR renders and virtual client modules share their source file's HMR version.
  const versions = new Map<string, number>();
  const sourceVersion = (id: string) => versions.get(id) ?? 0;
  let sessionId = '';
  let root = '';
  let workspaceRoot = '';
  let srcDir = '';
  let revision = 0;
  let cached: DevQrlSnapshot | undefined;
  let notify: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function connect(
    projectRoot: string,
    onChange?: () => void,
    sourceDir?: string | null,
    workspace = projectRoot
  ) {
    root = projectRoot.replaceAll('\\', '/');
    workspaceRoot = workspace.replaceAll('\\', '/');
    srcDir = sourceDir?.replaceAll('\\', '/') ?? posix.join(root, 'src');
    sessionId = randomUUID();
    cached = undefined;
    notify = onChange;
  }

  function changed() {
    revision++;
    cached = undefined;
    timer ??= setTimeout(() => {
      timer = undefined;
      notify?.();
    }, 30);
  }

  function timingFile(id: string) {
    if (
      !root ||
      !/^(?:\/|[a-z]:\/)/i.test(id) ||
      id.includes('\0') ||
      id.includes('?') ||
      !shouldTransformStatisticsSource(id)
    ) {
      return;
    }
    const file = posix.relative(root, id);
    if (!file || file === '..') {
      return;
    }
    const outsideProject = file.startsWith('../');
    const source = posix.relative(srcDir, id);
    if (
      /\.server\.[cm]?[jt]sx?(?:$|_)/.test(file) ||
      (!source.startsWith('../') && /(^|\/)server\//.test(source))
    ) {
      return;
    }
    if (outsideProject) {
      const workspaceFile = posix.relative(workspaceRoot, id);
      if (
        !workspaceFile ||
        workspaceFile === '..' ||
        workspaceFile.startsWith('../') ||
        /(^|\/)src\/(?:.*\/)?server\//.test(workspaceFile)
      ) {
        return;
      }
    }
    return file;
  }

  function projectFile(id: string) {
    const file = timingFile(id);
    return file && !file.startsWith('../') ? file : undefined;
  }

  function setTimingUnavailable(id: string, unavailable: boolean) {
    const row = modules.get(id);
    if (!row || Boolean(row.timingUnavailable) === unavailable) {
      return;
    }
    if (unavailable) {
      row.timingUnavailable = true;
    } else {
      delete row.timingUnavailable;
    }
    if (projectFile(id)) {
      changed();
    }
  }

  function invalidate(id: string, timestamp?: number) {
    if (timestamp && isSource(id)) {
      versions.set(id, timestamp);
    }
    for (const row of files.get(id) ?? []) {
      modules.delete(posix.join(root, row.chunk));
    }
    pending.delete(id);
    if (files.delete(id) && projectFile(id)) {
      changed();
    }
  }

  function isSource(id: string) {
    return /\.(?:tsx?|jsx|qwik\.[cm]?js)$/i.test(id) && !!timingFile(id);
  }

  function begin(id: string, token?: object) {
    if (notify && isSource(id)) {
      pending.set(id, { token, rows: new Map() });
    }
  }

  function collect(id: string, segment: Segment) {
    const batch = pending.get(id);
    if (!batch || transformContext.getStore() !== batch.token) {
      return;
    }
    const filename = segment.canonicalFilename + '.' + segment.extension;
    if (/[\\/]/.test(filename)) {
      return;
    }
    const moduleId = posix.join(posix.dirname(id), filename);
    const version = sourceVersion(id);
    batch.rows.set(moduleId, {
      source: posix.relative(root, id),
      symbol: segment.name,
      ...(version && { version }),
      context: segment.ctxName,
      chunk: posix.relative(root, moduleId),
    });
  }

  function finish(id: string, dependencies: unknown, token?: object) {
    const batch = pending.get(id);
    if (!batch || batch.token !== token) {
      return;
    }
    pending.delete(id);
    // SSR can emit the same symbols during a concurrent transform.
    const rows: DevQrlSegment[] = [];
    if (Array.isArray(dependencies)) {
      for (const dependency of dependencies) {
        const row = batch.rows.get(dependency);
        if (row) {
          rows.push(row);
        }
      }
    }
    if (rows.length) {
      for (const old of files.get(id) ?? []) {
        modules.delete(posix.join(root, old.chunk));
      }
      for (const row of rows) {
        modules.set(posix.join(root, row.chunk), row);
      }
      files.set(id, rows);
      if (projectFile(id)) {
        changed();
      }
    } else {
      invalidate(id);
    }
  }

  function close() {
    restoreTransform?.();
    restoreTransform = undefined;
    clearTimeout(timer);
    timer = undefined;
    notify = undefined;
    revision = 0;
    cached = undefined;
    pending.clear();
    files.clear();
    versions.clear();
    modules.clear();
  }

  const plugin: Plugin = {
    name: 'vite-plugin-qwik-devtools-segments',
    apply: 'serve',
    enforce: 'post',
    configResolved(config) {
      const qwik = config.plugins.find((p) => p.name === 'vite-plugin-qwik');
      const transform = qwik?.transform;
      const handler = typeof transform === 'function' ? transform : transform?.handler;
      if (qwik?.api?.onSegment && handler) {
        // onSegment omits the transform context needed to distinguish overlapping requests.
        const scopedTransform: typeof handler = function (...args) {
          if (!pending.has(args[1])) {
            return handler.apply(this, args);
          }
          return transformContext.run(this, () => handler.apply(this, args));
        };
        const scopedHook =
          typeof transform === 'function'
            ? scopedTransform
            : { ...transform, handler: scopedTransform };
        qwik.transform = scopedHook;
        restoreTransform = () => {
          if (qwik.transform === scopedHook) {
            qwik.transform = transform;
          }
        };
      }
    },
    configureServer(server) {
      const { plugins, root } = server.config;
      const api: QwikVitePluginApi | undefined = plugins.find(
        (p) => p.name === 'vite-plugin-qwik'
      )?.api;
      const onChange = () => server.ws.send(DEVTOOLS_MESSAGES.events.qrlSegments, revision);
      connect(
        root,
        api?.onSegment ? onChange : undefined,
        api?.getOptions?.()?.srcDir,
        searchForWorkspaceRoot(root)
      );
      api?.onSegment?.(collect);
    },
    transform(_code, id) {
      if (this.environment.name === 'client' && pending.has(id)) {
        finish(id, this.getModuleInfo(id)?.meta.qwikdeps, this);
      }
    },
    hotUpdate(ctx) {
      if (this.environment.name === 'client') {
        invalidate(ctx.file, ctx.timestamp);
      }
    },
    closeBundle: close,
  };

  function snapshot(): DevQrlSnapshot | null {
    if (!notify) {
      return null;
    }
    if (cached) {
      return cached;
    }
    // Keep the layout stable across parallel transforms and edits.
    const rows = Array.from(files.keys())
      .filter((id) => projectFile(id))
      .sort()
      .flatMap((id) => files.get(id)!);
    cached = { sessionId, revision, rows };
    return cached;
  }

  return {
    plugin,
    lookup,
    projectFile,
    timingFile,
    sourceVersion,
    setTimingUnavailable,
    begin,
    snapshot,
    connect,
    collect,
    finish,
    invalidate,
    close,
  };
}
