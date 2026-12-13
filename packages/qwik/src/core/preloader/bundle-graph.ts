import { createMacroTask } from '../shared/platform/next-tick';
import { config, isBrowser, isJSRegex, yieldInterval } from './constants';
import {
  bundles,
  nextTriggerMacroTask,
  preloadHandlersInView,
  preloadHandlersOnIntent,
  replayBundle,
  UNRANKED,
} from './queue';
import type { BundleDep, BundleGraph } from './types';
import { BundleImportState_Alias, BundleImportState_None } from './types';

// Note, making these singletons pulls in too much code and they are ok being module-scoped
export let base: string | undefined;
export let graph: BundleGraph;
export let isWaitingForGraph = false;
let isWatchingHandlers = false;
let graphRequest: ReturnType<typeof fetch> | undefined;
let graphLoad = 0;
const parsedGraphs = new WeakMap<ReturnType<typeof fetch>, Promise<BundleGraph>>();

const makeBundle = (name: string, deps?: BundleDep[], kind = 0) => {
  return {
    $name$: name,
    $state$: isJSRegex.test(name) ? BundleImportState_None : BundleImportState_Alias,
    $deps$: deps,
    $priority$: 0,
    $kind$: kind,
    $rank$: 0,
    $hintOrder$: 0,
  };
};

/** Adds entries from position `i` until the end or the deadline, and returns where it stopped. */
const addGraphEntries = (
  graph: BundleGraph,
  serialized: (string | number)[],
  i: number,
  deadline?: number
) => {
  while (i < serialized.length) {
    const name = serialized[i++] as string;
    const deps: BundleDep[] = [];
    let idx: number | string;
    let kind = 0;
    let isStatic = true;
    while (((idx = serialized[i]), typeof idx === 'number')) {
      if (idx >= 0) {
        deps.push({ $name$: serialized[idx] as string, $isStatic$: isStatic });
      } else if (isStatic && !deps.length && idx < -1 && idx > -5) {
        kind = -idx - 1;
      } else {
        isStatic = false;
      }
      i++;
    }
    graph.set(name, { $deps$: deps, $kind$: kind });
    if (deadline && performance.now() >= deadline) {
      break;
    }
  }
  return i;
};

export const parseBundleGraph = (serialized: (string | number)[]) => {
  const graph: BundleGraph = new Map();
  addGraphEntries(graph, serialized, 0);
  return graph;
};

// Smaller graphs parse in well under a slice, so they skip the timers
const SLICED_GRAPH_MIN_LENGTH = 2000;

/** Builds the graph in slices so a large one never blocks the main thread. */
const parseBundleGraphInSlices = (serialized: (string | number)[]) =>
  serialized.length < SLICED_GRAPH_MIN_LENGTH
    ? parseBundleGraph(serialized)
    : new Promise<BundleGraph>((resolve) => {
        const graph: BundleGraph = new Map();
        let i = 0;
        const addSlice = () => {
          i = addGraphEntries(graph, serialized, i, performance.now() + yieldInterval);
          if (i < serialized.length) {
            // Not the shared MessageChannel task: a long chain of those starves timers
            setTimeout(addSlice);
          } else {
            resolve(graph);
          }
        };
        addSlice();
      });

export const getBundle = (name: string) => {
  let bundle = bundles.get(name);
  if (!bundle) {
    let deps: BundleDep[] | undefined;
    let kind: number | undefined;
    if (graph) {
      const entry = graph.get(name);
      if (!entry) {
        return;
      }
      kind = entry.$kind$;
      if (entry.$deps$.length) {
        deps = entry.$deps$;
      }
    }
    bundle = makeBundle(name, deps, kind);
    bundles.set(name, bundle);
  }
  return bundle;
};

/** Used in browser */
export const loadBundleGraph = (
  basePath: string,
  serializedResponse?: ReturnType<typeof fetch>,
  opts?: {
    /** Maximum number of simultaneous preload links */
    P?: number;
  }
) => {
  if (opts) {
    if ('P' in opts) {
      config.$maxIdlePreloads$ = opts['P'] as number;
    }
  }
  if (!isBrowser || basePath == null) {
    return;
  }
  if (config.$maxIdlePreloads$ && !isWatchingHandlers) {
    isWatchingHandlers = true;
    preloadHandlersInView();
    preloadHandlersOnIntent();
  }
  if (serializedResponse && serializedResponse === graphRequest) {
    nextTriggerMacroTask();
    return;
  }
  base = basePath;

  if (serializedResponse) {
    graphRequest = serializedResponse;
    const load = ++graphLoad;
    isWaitingForGraph = true;
    let parsedGraph = parsedGraphs.get(serializedResponse);
    if (!parsedGraph) {
      parsedGraph = serializedResponse
        .then((r) => r.text())
        .then((text) => parseBundleGraphInSlices(JSON.parse(text)));
      parsedGraphs.set(serializedResponse, parsedGraph);
    }
    parsedGraph
      .then((graphOfRequest) => {
        if (load !== graphLoad) {
          return;
        }
        graph = graphOfRequest;
        // Snapshot hints before dependency propagation adds new bundle records.
        const pendingBundles = Array.from(bundles.values());
        for (let i = 0; i < pendingBundles.length; i++) {
          const bundle = pendingBundles[i];
          const entry = graph.get(bundle.$name$);
          if (entry) {
            bundle.$kind$ = entry.$kind$;
            bundle.$rank$ = UNRANKED;
          }
        }
        let nextIndex = 0;
        const replayPendingBundles = () => {
          if (load !== graphLoad) {
            resumeReplay.$destroy$?.();
            return;
          }
          const deadline = performance.now() + yieldInterval;
          while (nextIndex < pendingBundles.length) {
            const bundle = pendingBundles[nextIndex++];
            const entry = graph.get(bundle.$name$);
            if (entry) {
              bundle.$deps$ = entry.$deps$;
              if (bundle.$priority$ > 0) {
                replayBundle(bundle);
              }
            }
            if (nextIndex < pendingBundles.length && performance.now() >= deadline) {
              resumeReplay();
              return;
            }
          }
          resumeReplay.$destroy$?.();
          isWaitingForGraph = false;
          nextTriggerMacroTask();
        };
        const resumeReplay = createMacroTask(replayPendingBundles);
        replayPendingBundles();
      })
      .catch((error) => {
        console.warn(error);
        if (load !== graphLoad) {
          return;
        }
        isWaitingForGraph = false;
        nextTriggerMacroTask();
      });
  }
};

/** Used during SSR */
export const initPreloader = (serializedBundleGraph?: (string | number)[]) => {
  if (base != null || !serializedBundleGraph) {
    return;
  }
  base = '';
  graph = parseBundleGraph(serializedBundleGraph);
};
