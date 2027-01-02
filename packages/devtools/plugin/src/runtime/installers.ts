import type {
  DevtoolsVNodeTreeNode,
  QwikDevtoolsComponentSnapshot,
  QwikDevtoolsHookExtended,
  QwikPerfEntryRemembered,
  QwikPerfPhaseRemembered,
  QwikPerfStoreRemembered,
} from '@qwik.dev/devtools/kit';

export interface HookRuntimeOptions {
  componentStateKey: string;
  devtoolsGlobalKey: string;
  globalVersion: number;
  hookKey: string;
  signalHookTypes: string[];
}

type RuntimeCallback = (...args: any[]) => any;
type RuntimeRecord = Record<string, any>;

/**
 * Derives a component's display name from its state key (the last path segment after the final
 * underscore, e.g. `src/foo_Counter` -> `Counter`).
 *
 * Declared as a top-level function so it is emitted by name into the injected runtime bundle
 * (`Function.prototype.toString()`) and shared by the hook installer below.
 */
export function __qwik_derive_component_name__(path: string): string {
  const lastSeg = path.split('/').pop() || path;
  const sourceSuffix = lastSeg.match(/\.[jt]sx?_(.+)$/);
  if (sourceSuffix) {
    return sourceSuffix[1];
  }
  const underIdx = lastSeg.lastIndexOf('_');
  return underIdx > 0 ? lastSeg.substring(underIdx + 1) : lastSeg;
}

/**
 * Finds the component-state key matching a component, preferring an exact QRL chunk suffix and
 * falling back to a case-insensitive name match. Pure: it takes the state record rather than
 * closing over it, so it can be unit tested and emitted as a shared runtime utility.
 */
export function __qwik_find_component_key__(
  state: RuntimeRecord,
  componentName: string,
  qrlChunk: string | null
): string | null {
  const keys = Object.keys(state);
  if (qrlChunk) {
    const byChunk = keys.find((key) => key.endsWith(qrlChunk));
    if (byChunk) {
      return byChunk;
    }
  }
  const lowerName = componentName.toLowerCase();
  for (const key of keys) {
    if (__qwik_derive_component_name__(key).toLowerCase() === lowerName) {
      return key;
    }
  }
  return null;
}

export function __qwik_install_hook_runtime__(options: HookRuntimeOptions) {
  const renderListeners: RuntimeCallback[] = [];
  const signalTypes: Record<string, boolean> = {};
  for (let i = 0; i < options.signalHookTypes.length; i++) {
    signalTypes[options.signalHookTypes[i]] = true;
  }

  const safeSerialize = (val: any): any => {
    if (val === null || val === undefined) {
      return val;
    }
    const t = typeof val;
    if (t === 'string' || t === 'number' || t === 'boolean') {
      return val;
    }
    if (t === 'function') {
      return '[Function]';
    }
    try {
      return JSON.parse(JSON.stringify(val));
    } catch (_) {
      return '[' + t + ']';
    }
  };

  const serializeDeep = (val: any, depth: number): any => {
    if (depth > 6) {
      return '[depth limit]';
    }
    if (val === null) {
      return null;
    }
    if (val === undefined) {
      return undefined;
    }
    const t = typeof val;
    if (t === 'string' || t === 'number' || t === 'boolean') {
      return val;
    }
    if (t === 'function') {
      const n = val.name || 'anonymous';
      return { __type: 'function', __name: n };
    }

    try {
      if (val && t === 'object' && '$untrackedValue$' in val) {
        return serializeDeep(val.$untrackedValue$, depth + 1);
      }

      if (Array.isArray(val)) {
        return val.map((item) => serializeDeep(item, depth + 1));
      }

      if (t === 'object') {
        const className = val.constructor ? val.constructor.name : 'Object';
        const result: RuntimeRecord = {};

        if (className !== 'Object') {
          result.__className = className;
          try {
            if (typeof val.toString === 'function' && val.toString !== Object.prototype.toString) {
              result.__display = val.toString();
            }
          } catch (_) {
            // Ignore display string failures for exotic host objects.
          }
        }

        const keys = Object.keys(val);
        for (let i = 0; i < keys.length; i++) {
          const key = keys[i];
          if (key.startsWith('$') && key.endsWith('$')) {
            continue;
          }
          try {
            result[key] = serializeDeep(val[key], depth + 1);
          } catch (_) {
            result[key] = '[unreadable]';
          }
        }

        return result;
      }
    } catch (_) {
      // Fall through to string serialization when deep serialization is unsafe.
    }

    return String(val);
  };

  const readValue = (ref: any): any => {
    try {
      if (ref && typeof ref === 'object' && 'value' in ref) {
        return safeSerialize(ref.value);
      }
      if (ref && typeof ref === 'object') {
        return safeSerialize(ref);
      }
      return undefined;
    } catch (_) {
      return '[error]';
    }
  };

  const getOrCreateRoot = (): RuntimeRecord | undefined => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    const win = window as any;
    const root: RuntimeRecord =
      win[options.devtoolsGlobalKey] ||
      (win[options.devtoolsGlobalKey] = {
        version: options.globalVersion,
      });
    root.version = root.version || options.globalVersion;
    root[options.componentStateKey] = root[options.componentStateKey] || {};
    return root;
  };

  const getState = (): RuntimeRecord | undefined => {
    return getOrCreateRoot()?.[options.componentStateKey];
  };

  const methods = {
    _emitRender(info: any) {
      for (let i = 0; i < renderListeners.length; i++) {
        try {
          renderListeners[i](info);
        } catch (_) {
          // Ignore listener failures so one consumer cannot break all render notifications.
        }
      }
    },

    getSignalValue(signal: any) {
      if (signal && typeof signal === 'object' && 'value' in signal) {
        return signal.value;
      }
      return undefined;
    },

    getSignalsSnapshot() {
      const state = getState();
      if (!state) {
        return {};
      }
      const snapshot: RuntimeRecord = {};
      for (const path of Object.keys(state)) {
        const hooks = state[path].hooks || [];
        const signals: RuntimeRecord[] = [];
        for (const h of hooks) {
          if (signalTypes[h.hookType] && h.data != null) {
            signals.push({
              name: h.variableName || '',
              hookType: h.hookType,
              value: readValue(h.data),
            });
          }
        }
        if (signals.length > 0) {
          snapshot[path] = signals;
        }
      }
      return snapshot;
    },

    getComponentTreeSnapshot() {
      const state = getState();
      if (!state) {
        return [];
      }

      return Object.keys(state).map((path) => {
        const comp = state[path];
        const hooks = comp.hooks || [];
        const name = __qwik_derive_component_name__(path);

        const signals: QwikDevtoolsComponentSnapshot['signals'] = [];
        const hookEntries: QwikDevtoolsComponentSnapshot['hooks'] = [];
        for (const h of hooks) {
          hookEntries.push({
            variableName: h.variableName || '',
            hookType: h.hookType || '',
            category: h.category || '',
          });
          if (signalTypes[h.hookType] && h.data != null) {
            signals.push({
              name: h.variableName || '',
              hookType: h.hookType,
              value: readValue(h.data),
            });
          }
        }

        return {
          path,
          name,
          signals,
          hooks: hookEntries,
          ...(comp.symbol ? { symbol: comp.symbol } : {}),
        };
      });
    },

    onRender(callback: RuntimeCallback) {
      renderListeners.push(callback);
      return () => {
        const idx = renderListeners.indexOf(callback);
        if (idx >= 0) {
          renderListeners.splice(idx, 1);
        }
      };
    },

    getComponentDetail(componentName: string, qrlChunk?: string | null) {
      const state = getState();
      if (!state) {
        return null;
      }
      const matchingKey = __qwik_find_component_key__(state, componentName, qrlChunk ?? null);
      if (!matchingKey) {
        return null;
      }
      const comp = state[matchingKey];
      if (!comp || !comp.hooks) {
        return null;
      }

      return comp.hooks
        .filter((h: RuntimeRecord) => h.data != null)
        .map((h: RuntimeRecord) => ({
          hookType: h.hookType || 'unknown',
          variableName: h.variableName || h.hookType || 'unknown',
          data: serializeDeep(h.data, 0),
        }));
    },

    setSignalValue(
      componentName: string,
      qrlChunk: string | null | undefined,
      variableName: string,
      newValue: any
    ) {
      const state = getState();
      if (!state) {
        return false;
      }
      const matchingKey = __qwik_find_component_key__(state, componentName, qrlChunk ?? null);
      if (!matchingKey) {
        return false;
      }

      const comp = state[matchingKey];
      if (!comp || !comp.hooks) {
        return false;
      }

      for (const h of comp.hooks) {
        if (h.variableName === variableName && h.data != null) {
          try {
            if (typeof h.data === 'object' && 'value' in h.data) {
              h.data.value = newValue;
              return true;
            }
          } catch (_) {
            // Ignore signal assignment failures for readonly or revoked references.
          }
        }
      }
      return false;
    },

    onSignalUpdate(_callback: RuntimeCallback) {
      return () => {};
    },
  };

  const root = getOrCreateRoot();
  if (!root || root[options.hookKey]) {
    return;
  }
  root[options.hookKey] = {
    version: 1,
    ...methods,
  } satisfies QwikDevtoolsHookExtended;
}

type PerfTiming = QwikPerfEntryRemembered & { version: number };

export interface PerfRuntimeOptions {
  componentContext: string;
  defaultPerfStore: Pick<QwikPerfStoreRemembered, 'ssr' | 'csr'>;
  devtoolsGlobalKey: string;
  globalVersion: number;
  hookKey: string;
  pageMessageSource: string;
  perfStoreKey: string;
  renderEventType: string;
  executionsUpdate: string;
  maxTimingEntries: number;
  ssrPerfCountKey: string;
  ssrPerfIdKey: string;
  ssrPerfIndexKey: string;
  ssrPerfStoreKey: string;
  csrPhase: QwikPerfPhaseRemembered;
  ssrPhase: QwikPerfPhaseRemembered;
}

export function __qwik_install_perf_runtime__(options: PerfRuntimeOptions) {
  const isServer = () => typeof window === 'undefined';
  const getSsrStore = (): RuntimeRecord => {
    const host = typeof process !== 'undefined' && process ? (process as any) : globalThis;
    return host[Symbol.for(options.ssrPerfStoreKey)]?.getStore() ?? host;
  };
  const getOrCreateRoot = (): RuntimeRecord | undefined => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    const win = window as any;
    const root: RuntimeRecord =
      win[options.devtoolsGlobalKey] ||
      (win[options.devtoolsGlobalKey] = {
        version: options.globalVersion,
      });
    root.version = root.version || options.globalVersion;
    return root;
  };

  const notify = () => window.dispatchEvent(new CustomEvent(options.executionsUpdate));

  const getClientStore = () => {
    const root = getOrCreateRoot()!;
    const perf = (root[options.perfStoreKey] ??= {
      ssr: options.defaultPerfStore.ssr.slice(),
      csr: options.defaultPerfStore.csr.slice(),
    });
    if (!perf.executions) {
      const index = new Map<string, number>();
      perf.generation = 0;
      // Extension snapshots serialize only the compact summaries.
      Object.defineProperties(perf, {
        executions: { value: [] },
        executionOffset: { value: 0, writable: true },
        availabilityRevision: { value: 0, writable: true },
        unavailableModules: { value: new Map<string, number>() },
        bareModules: { value: new Map<string, number>() },
        index: { value: index },
        clear: {
          value() {
            perf.generation++;
            perf.executions.length = 0;
            perf.executionOffset = 0;
            perf.csr.length = 0;
            index.clear();
            notify();
          },
        },
      });
    }
    return perf;
  };

  const commitSsr = (entry: Omit<PerfTiming, 'id'>) => {
    const store = getSsrStore();
    const entries = (store[options.ssrPerfStoreKey] ??= []);
    const indices = (store[options.ssrPerfIndexKey] ??= Object.create(null));
    const counts = (store[options.ssrPerfCountKey] ??= Object.create(null));
    const key = entry.viteId || entry.component;
    const index = (indices[key] ??= entries.length);
    const latest = entries[index];
    // Ignore in-flight renders from before an update. A Vite restart can reset versions to zero.
    if (latest && latest.version !== entry.version && latest.start > entry.start) {
      return;
    }
    const id = latest?.id ?? (store[options.ssrPerfIdKey] = (store[options.ssrPerfIdKey] || 0) + 1);
    const renderCount = (counts[key] = (counts[key] || 0) + 1);
    entries[index] = { ...entry, id, renderCount, ssrCount: renderCount };
  };

  const emitRender = (entry: PerfTiming) => {
    const renderEvent = {
      component: entry.component || 'unknown',
      phase: options.csrPhase,
      duration: entry.duration || 0,
      timestamp: Date.now(),
    };
    const hook = getOrCreateRoot()?.[options.hookKey];
    if (hook && hook._emitRender) {
      hook._emitRender(renderEvent);
    }
    window.postMessage(
      { source: options.pageMessageSource, type: options.renderEventType, event: renderEvent },
      '*'
    );
  };

  const commitCsr = (perf: RuntimeRecord, entry: PerfTiming) => {
    if (perf.executions.length >= options.maxTimingEntries) {
      const batch = Math.ceil(options.maxTimingEntries / 2);
      perf.executions.splice(0, batch);
      perf.executionOffset += batch;
    }
    perf.executions.push(entry);
    if (entry.outcome === 'returned') {
      const key = JSON.stringify([entry.viteId, entry.component]);
      let index = perf.index.get(key);
      if (index === undefined) {
        index = perf.csr.length;
        perf.index.set(key, index);
      }
      const latest = perf.csr[index];
      // An old async invocation can finish after the replacement module has already run.
      if ((latest?.version ?? 0) <= entry.version) {
        const previous = latest?.version === entry.version ? latest : undefined;
        const count = (previous?.callCount ?? 0) + 1;
        perf.csr[index] = {
          ...entry,
          callCount: count,
          ...(entry.context === options.componentContext && { renderCount: count }),
          totalDuration: (previous?.totalDuration ?? 0) + entry.duration,
          maximumDuration: Math.max(previous?.maximumDuration ?? 0, entry.duration),
        };
      }
    }
    notify();
    if (entry.outcome === 'returned' && entry.context === options.componentContext) {
      emitRender(entry);
    }
  };

  const begin = (component: string, viteId: string, context: string, version: number) => {
    const perf = isServer() ? undefined : getClientStore();
    const generation = perf?.generation;
    const id = perf ? (perf._id = (perf._id || 0) + 1) : undefined;
    let done = false;
    const start = performance.now();
    return (outcome: NonNullable<PerfTiming['outcome']>) => {
      try {
        if (done || generation !== perf?.generation) {
          return;
        }
        done = true;
        // Untimed calls have a timeline position, not a measured duration.
        const end = outcome === 'invoked' ? start : performance.now();
        const entry = {
          component,
          viteId,
          context,
          version,
          start,
          end,
          duration: end - start,
          outcome,
        };
        if (perf) {
          commitCsr(perf, { ...entry, id, phase: options.csrPhase });
        } else if (outcome === 'returned') {
          commitSsr({ ...entry, phase: options.ssrPhase });
        }
      } catch {
        // Observation must never affect the application.
      }
    };
  };

  const thenable = (value: unknown) => {
    if (!value || typeof value !== 'object') {
      return false;
    }
    // Store membership checks subscribe, and proxy prototypes can cycle.
    let current: object | null = value;
    for (let depth = 0; current && depth < 64; depth++) {
      const descriptor = Object.getOwnPropertyDescriptor(current, 'then');
      if (descriptor) {
        return !('value' in descriptor) || typeof descriptor.value === 'function';
      }
      current = Object.getPrototypeOf(current);
    }
    return false;
  };

  return function wrap<T extends RuntimeCallback>(
    fn: T,
    component: string,
    viteId: string,
    context = options.componentContext,
    version = 0,
    moduleUrl?: string
  ): T {
    if (!isServer()) {
      try {
        const callable = typeof fn === 'function';
        const perf = callable ? getOrCreateRoot()?.[options.perfStoreKey] : getClientStore();
        const unavailable = perf?.unavailableModules;
        if (
          unavailable &&
          (unavailable.get(viteId) ?? 0) <= version &&
          (callable ? unavailable.delete(viteId) : unavailable.get(viteId) !== version)
        ) {
          if (!callable) {
            unavailable.set(viteId, version);
          }
          perf.availabilityRevision++;
          notify();
        }
      } catch {
        // Timing metadata must not affect the export.
      }
    }
    // After a full reload Vite can serve the edited code without an HMR timestamp.
    // Keep the compiled identity, never the URL, and do not count module evaluation as a call.
    if (version && moduleUrl && !isServer()) {
      try {
        if (!new URL(moduleUrl).searchParams.has('t')) {
          getClientStore().bareModules.set(viteId, version);
          notify();
        }
      } catch {
        // URL metadata is optional and must not affect the export.
      }
    }
    if (typeof fn !== 'function') {
      return fn;
    }
    // Forward metadata and receiver without copying function properties.
    const timed: T = new Proxy(fn, {
      construct(target, args, newTarget) {
        return Reflect.construct(target, args, newTarget === timed ? target : newTarget);
      },
      apply(target, receiver, args) {
        let finish;
        try {
          finish = begin(component, viteId, context, version);
        } catch {
          return Reflect.apply(target, receiver, args);
        }
        let result;
        try {
          result = Reflect.apply(target, receiver, args);
        } catch (error) {
          try {
            if (!thenable(error)) {
              finish('threw');
            }
          } catch {
            // Preserve the original exception even for throwing accessors.
          }
          throw error;
        }
        try {
          if (thenable(result)) {
            // Observing a handler promise suppresses unhandledrejection.
            if (context !== options.componentContext && !isServer()) {
              finish('invoked');
              return result;
            }
            // Calling an arbitrary thenable can run lazy application work twice.
            // The native Promise brand check skips those, without reading .then.
            Promise.prototype.then.call(
              result,
              () => finish('returned'),
              () => finish('rejected')
            );
          } else {
            finish('returned');
          }
        } catch {
          // Unsupported thenables are left to the application.
        }
        return result;
      },
    });
    return timed;
  };
}

export interface VNodeRuntimeOptions {
  componentSuffix: string;
  chunkKey: string;
  componentTreeUpdateType: string;
  devtoolsGlobalKey: string;
  hookKey: string;
  pageMessageSource: string;
  qColon: string;
  qId: string;
  qKey: string;
  qProps: string;
  qRenderFn: string;
  qType: string;
  symbolKey: string;
  untrackedValueKey: string;
}

export interface VNodeRuntimeInternals {
  _getDomContainer: (element: Element) => any;
  _vnode_getAttrKeys: (container: any, vnode: any) => string[];
  _vnode_getFirstChild: (vnode: any) => any;
  _vnode_isMaterialized: (vnode: any) => boolean;
  _vnode_isVirtualVNode: (vnode: any) => boolean;
}

export function __qwik_install_vnode_runtime__(
  options: VNodeRuntimeOptions,
  internals: VNodeRuntimeInternals
) {
  const QRENDERFN = options.qRenderFn;
  const QPROPS = options.qProps;
  const QTYPE = options.qType;
  const QID = options.qId;
  const QKEY = options.qKey;
  const QCOLON = options.qColon;
  const CHUNK_KEY = options.chunkKey;
  const SYMBOL_KEY = options.symbolKey;
  const UNTRACKED_VALUE_KEY = options.untrackedValueKey;
  let idx = 0;
  let vnodeMap: RuntimeRecord = {};

  function serializeProps(val: any, depth: number): any {
    if (depth > 4) {
      return '[depth]';
    }
    if (val === null || val === undefined) {
      return val;
    }
    const t = typeof val;
    if (t === 'string' || t === 'number' || t === 'boolean') {
      return val;
    }
    if (t === 'function') {
      return '[Function]';
    }
    try {
      if (Array.isArray(val)) {
        return val.map((item) => serializeProps(item, depth + 1));
      }
      if (t === 'object') {
        if (CHUNK_KEY in val || SYMBOL_KEY in val) {
          return '[QRL]';
        }
        if (UNTRACKED_VALUE_KEY in val) {
          return serializeProps(val[UNTRACKED_VALUE_KEY], depth + 1);
        }
        const result: RuntimeRecord = {};
        const keys = Object.keys(val);
        for (let i = 0; i < keys.length; i++) {
          const key = keys[i];
          if (key.startsWith('$') && key.endsWith('$')) {
            continue;
          }
          try {
            result[key] = serializeProps(val[key], depth + 1);
          } catch (_) {
            result[key] = '[error]';
          }
        }
        return result;
      }
    } catch (_) {
      // Fall through to string serialization when prop serialization is unsafe.
    }
    return String(val);
  }

  function normalizeName(str: string) {
    return str.split(options.componentSuffix)[0];
  }

  function buildTree(
    container: RuntimeRecord,
    vnode: RuntimeRecord | null
  ): DevtoolsVNodeTreeNode[] {
    if (!vnode) {
      return [];
    }
    const result: DevtoolsVNodeTreeNode[] = [];
    let current = vnode;

    while (current) {
      const isVirtual = internals._vnode_isVirtualVNode(current);
      const renderFn = isVirtual ? container.getHostProp(current, QRENDERFN) : null;
      const isComponent = isVirtual && typeof renderFn === 'function';

      if (isComponent) {
        let component: { name: string; path: string; file?: string } | undefined;
        let name = 'Component';
        let qId = '';
        let colonId = '';
        try {
          const symbol = renderFn.getSymbol?.() || renderFn[SYMBOL_KEY] || '';
          component = componentNames.get(symbol);
          name = component?.name || normalizeName(symbol) || 'Component';
          const keys = internals._vnode_getAttrKeys(container, current);
          for (let i = 0; i < keys.length; i++) {
            if (keys[i] === QTYPE) {
              continue;
            }
            if (keys[i] === QID) {
              qId = String(container.getHostProp(current, QID) || '');
            }
            if (keys[i] === QCOLON) {
              colonId = String(container.getHostProp(current, QCOLON) || '');
            }
          }
        } catch (_) {
          // Keep the generic component name when vnode metadata is unreadable.
        }

        let qrlChunk = '';
        let qrlPath = '';
        try {
          const chunk = renderFn[CHUNK_KEY] || '';
          const chunkIdx = chunk.indexOf(options.componentSuffix);
          qrlChunk = component?.path || (chunkIdx > 0 ? chunk.substring(0, chunkIdx) : chunk);
          qrlPath =
            component?.file || (renderFn.dev && renderFn.dev.file ? renderFn.dev.file : qrlChunk);
        } catch (_) {
          // Leave QRL metadata empty when it cannot be read from the render function.
        }

        let children: DevtoolsVNodeTreeNode[] = [];
        const firstChild = internals._vnode_getFirstChild(current);
        if (firstChild) {
          children = buildTree(container, firstChild);
        }

        const nodeProps: RuntimeRecord = qId ? { [QID]: qId } : {};
        if (colonId) {
          nodeProps.__colonId = colonId;
        }
        if (qrlChunk) {
          nodeProps.__qrlChunk = qrlChunk;
        }
        if (qrlPath) {
          nodeProps.__qrlPath = qrlPath;
        }

        const nodeId = qId ? 'q-' + qId : 'vnode-' + idx++;
        vnodeMap[nodeId] = { vnode: current, container };

        result.push({
          name,
          id: nodeId,
          label: name,
          ...(component?.file ? { source: { file: component.file } } : {}),
          props: nodeProps,
          children: children.length > 0 ? children : undefined,
        });
      } else if (internals._vnode_isMaterialized(current) || (isVirtual && !isComponent)) {
        const fc = internals._vnode_getFirstChild(current);
        if (fc) {
          const nested = buildTree(container, fc);
          for (let j = 0; j < nested.length; j++) {
            result.push(nested[j]);
          }
        }
      }

      current = current.nextSibling || null;
    }

    return result;
  }

  function filterDevtools(nodes: DevtoolsVNodeTreeNode[]): DevtoolsVNodeTreeNode[] {
    const result: DevtoolsVNodeTreeNode[] = [];
    for (let i = 0; i < nodes.length; i++) {
      let n = nodes[i];
      if (
        n.name?.toLowerCase() === 'qwikdevtools' ||
        n.name?.toLowerCase() === 'devtoolscontainer'
      ) {
        continue;
      }
      if (n.children) {
        n = {
          name: n.name,
          id: n.id,
          label: n.label,
          props: n.props,
          ...(n.source ? { source: n.source } : {}),
          children: filterDevtools(n.children),
        };
        if (n.children?.length === 0) {
          delete n.children;
        }
      }
      result.push(n);
    }
    return result;
  }

  const componentNames = new Map<string, { name: string; path: string; file?: string }>();

  function getTree() {
    try {
      idx = 0;
      vnodeMap = {};
      componentNames.clear();
      const hook = (window as any)[options.devtoolsGlobalKey]?.[options.hookKey];
      for (const component of hook?.getComponentTreeSnapshot?.() ?? []) {
        if (component.symbol) {
          componentNames.set(component.symbol, {
            name: component.name,
            path: component.path,
            file: component.path.match(/^(.*\.[jt]sx?)_/)?.[1],
          });
        }
      }
      const elements = document.querySelectorAll('[q\\:container]');
      if (!elements.length) {
        return null;
      }
      const tree: DevtoolsVNodeTreeNode[] = [];
      for (const element of elements) {
        const container = internals._getDomContainer(element);
        if (!container?.rootVNode) {
          return null;
        }
        tree.push(...buildTree(container, container.rootVNode));
      }
      return filterDevtools(tree);
    } catch (_) {
      return null;
    }
  }

  function setupBridge() {
    if (typeof window === 'undefined') {
      return;
    }
    const hook = (window as any)[options.devtoolsGlobalKey]?.[options.hookKey] as
      | QwikDevtoolsHookExtended
      | undefined;
    if (!hook || hook.getVNodeTree) {
      return;
    }

    hook.getVNodeTree = getTree;

    hook.resolveElementToComponent = function (el: Element | null) {
      if (!el) {
        return null;
      }
      let cur: any = el;
      while (cur) {
        const inspector = cur.getAttribute ? cur.getAttribute('data-qwik-inspector') : null;
        if (inspector) {
          const parts = inspector.split('/');
          const fileName = (parts[parts.length - 1] || '').split(':')[0];
          const compName = fileName.replace(/[.](tsx|ts|jsx|js)$/, '');
          if (compName) {
            for (const id in vnodeMap) {
              const entry = vnodeMap[id];
              try {
                const renderFn = entry.container.getHostProp(entry.vnode, QRENDERFN);
                if (typeof renderFn === 'function') {
                  const sym = renderFn.getSymbol
                    ? renderFn.getSymbol()
                    : renderFn[SYMBOL_KEY] || '';
                  const nodeName = normalizeName(sym);
                  if (nodeName.toLowerCase() === compName.toLowerCase()) {
                    return id;
                  }
                }
              } catch (_) {
                // Continue searching if one vnode entry cannot expose its render function.
              }
            }
          }
        }
        cur = cur.parentElement;
      }
      return null;
    };

    function findDomElement(vnode: RuntimeRecord | null): Element | null {
      if (!vnode) {
        return null;
      }
      if (!internals._vnode_isVirtualVNode(vnode) || vnode.node) {
        return vnode.node || null;
      }
      let child = internals._vnode_getFirstChild(vnode);
      while (child) {
        const el = findDomElement(child);
        if (el) {
          return el;
        }
        child = child.nextSibling || null;
      }
      return null;
    }

    hook.getElementRect = function (nodeId: string) {
      const entry = vnodeMap[nodeId];
      if (!entry) {
        return null;
      }
      try {
        const el = findDomElement(entry.vnode);
        if (!el) {
          return null;
        }
        const r = el.getBoundingClientRect();
        return { top: r.top, left: r.left, width: r.width, height: r.height };
      } catch (_) {
        return null;
      }
    };

    hook.highlightNode = function (nodeId: string, name: string | undefined) {
      const entry = vnodeMap[nodeId];
      if (!entry) {
        return false;
      }
      try {
        const el = findDomElement(entry.vnode);
        if (!el) {
          return false;
        }
        let ov = document.getElementById('__qwik_dt_hover_ov');
        if (!ov) {
          ov = document.createElement('div');
          ov.id = '__qwik_dt_hover_ov';
          ov.style.cssText =
            'position:fixed;pointer-events:none;border:2px solid #8b5cf6;background:rgba(139,92,246,0.08);z-index:2147483646;border-radius:4px;transition:all 0.15s ease';
          const lbl = document.createElement('div');
          lbl.id = '__qwik_dt_hover_lbl';
          lbl.style.cssText =
            'position:absolute;top:-20px;left:-2px;background:#8b5cf6;color:#fff;font-size:10px;padding:1px 6px;border-radius:3px 3px 0 0;white-space:nowrap;font-family:system-ui,sans-serif';
          ov.appendChild(lbl);
          document.body.appendChild(ov);
        }
        const r = el.getBoundingClientRect();
        ov.style.display = 'block';
        ov.style.top = r.top + 'px';
        ov.style.left = r.left + 'px';
        ov.style.width = r.width + 'px';
        ov.style.height = r.height + 'px';
        const lbl2 = document.getElementById('__qwik_dt_hover_lbl');
        if (lbl2) {
          lbl2.textContent = '<' + (name || 'Component') + ' />';
        }
        return true;
      } catch (_) {
        return false;
      }
    };

    hook.unhighlightNode = function () {
      const ov = document.getElementById('__qwik_dt_hover_ov');
      if (ov) {
        ov.style.display = 'none';
      }
    };

    hook.getNodeProps = function (nodeId: string) {
      const entry = vnodeMap[nodeId];
      if (!entry) {
        return null;
      }
      try {
        const props = entry.container.getHostProp(entry.vnode, QPROPS);
        if (!props) {
          return null;
        }
        const result: RuntimeRecord = {};
        const keys = Object.keys(props);
        for (let i = 0; i < keys.length; i++) {
          const key = keys[i];
          if (key.startsWith('on:') || key.startsWith('on$:')) {
            continue;
          }
          try {
            result[key] = serializeProps(props[key], 0);
          } catch (_) {
            result[key] = '[error]';
          }
        }
        return result;
      } catch (_) {
        return null;
      }
    };

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const DEBOUNCE_MS = 100;

    function pushTree() {
      const tree = getTree();
      if (!tree) {
        return;
      }
      window.postMessage(
        {
          source: options.pageMessageSource,
          type: options.componentTreeUpdateType,
          tree,
        },
        '*'
      );
    }

    hook.refreshVNodeTree = function () {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(pushTree, DEBOUNCE_MS);
    };
    const observer = new MutationObserver(hook.refreshVNodeTree);

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [QID, QKEY, QCOLON],
    });

    pushTree();
  }

  if (typeof window !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', setupBridge);
    } else {
      setupBridge();
    }
  }
}
