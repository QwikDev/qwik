import { randomUUID } from 'node:crypto';
import { isAbsolute, posix, relative } from 'node:path';
import type { QwikVitePluginApi, SegmentAnalysis } from '@qwik.dev/core/optimizer';
import { DEVTOOLS_MESSAGES, type DevQrlSegment, type DevQrlSnapshot } from '@qwik.dev/devtools/kit';
import type { Plugin } from 'vite';

type Segment = Pick<SegmentAnalysis, 'name' | 'ctxName' | 'canonicalFilename' | 'extension'>;

export function createQrlSegments() {
  const pending = new Map<string, Map<string, DevQrlSegment>>();
  const files = new Map<string, DevQrlSegment[]>();
  const modules = new Map<string, DevQrlSegment>();
  const lookup = (id: string) => modules.get(id);
  const versions = new Map<string, number>();
  let sessionId = '';
  let root = '';
  let revision = 0;
  let notify: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function connect(projectRoot: string, onChange: () => void) {
    root = projectRoot;
    sessionId = randomUUID();
    notify = onChange;
  }

  function changed() {
    revision++;
    timer ??= setTimeout(() => {
      timer = undefined;
      notify?.();
    }, 30);
  }

  function invalidate(id: string, timestamp?: number) {
    for (const row of files.get(id) ?? []) {
      const moduleId = posix.join(root, row.chunk);
      modules.delete(moduleId);
      if (timestamp) {
        versions.set(moduleId, timestamp);
      }
    }
    pending.delete(id);
    if (files.delete(id)) {
      changed();
    }
  }

  function begin(id: string) {
    if (
      !notify ||
      !isAbsolute(id) ||
      !/\.(?:tsx?|jsx|qwik\.[cm]?js)$/.test(id) ||
      id.includes('\0') ||
      id.includes('?')
    ) {
      return;
    }
    const file = relative(root, id).replaceAll('\\', '/');
    if (/^(?:\.\.\/|\/|[a-z]:)|(?:^|\/)(?:node_modules|server)\/|\.server\./i.test(file)) {
      return;
    }
    pending.set(id, new Map());
  }

  function collect(id: string, segment: Segment) {
    const batch = pending.get(id);
    if (!batch) {
      return;
    }
    const filename = segment.canonicalFilename + '.' + segment.extension;
    if (/[\\/]/.test(filename)) {
      return;
    }
    const moduleId = posix.join(posix.dirname(id), filename);
    const version = versions.get(moduleId);
    batch.set(moduleId, {
      source: relative(root, id).replaceAll('\\', '/'),
      symbol: segment.name,
      ...(version && { version }),
      context: segment.ctxName,
      chunk: relative(root, moduleId).replaceAll('\\', '/'),
    });
  }

  function finish(id: string, dependencies: unknown) {
    const batch = pending.get(id);
    if (!batch) {
      return;
    }
    pending.delete(id);
    // SSR can emit the same symbols during a concurrent transform.
    const rows: DevQrlSegment[] = [];
    if (Array.isArray(dependencies)) {
      for (const dependency of dependencies) {
        const row = batch.get(dependency);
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
      changed();
    } else {
      invalidate(id);
    }
  }

  function close() {
    clearTimeout(timer);
    timer = undefined;
    notify = undefined;
    revision = 0;
    pending.clear();
    files.clear();
    versions.clear();
    modules.clear();
  }

  const plugin: Plugin = {
    name: 'vite-plugin-qwik-devtools-segments',
    apply: 'serve',
    enforce: 'post',
    configureServer(server) {
      const { plugins, root } = server.config;
      const api: QwikVitePluginApi | undefined = plugins.find(
        (p) => p.name === 'vite-plugin-qwik'
      )?.api;
      if (typeof api?.onSegment === 'function') {
        connect(root, () => server.ws.send(DEVTOOLS_MESSAGES.events.qrlSegments, revision));
        api.onSegment(collect);
      }
    },
    transform(_code, id) {
      if (this.environment.name === 'client' && pending.has(id)) {
        finish(id, this.getModuleInfo(id)?.meta.qwikdeps);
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
    // Keep the layout stable across parallel transforms and edits.
    const rows = Array.from(files.keys())
      .sort()
      .flatMap((id) => files.get(id)!);
    return { sessionId, revision, rows };
  }

  return { plugin, lookup, begin, snapshot, connect, collect, finish, invalidate, close };
}
