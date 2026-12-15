import { createMacroTask } from '../shared/platform/next-tick';
import { config, isBrowser, isJSRegex, yieldInterval } from './constants';
import { ENTRY_ELSEWHERE_MARKER } from '../shared/utils/graph-slices';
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
/** Slices of one base merge into one graph; another base starts a new load */
let graphLoad = 0;
let graphLoadBase: string | undefined;
let graphLoadOfGraph = 0;
let pendingGraphSlices = 0;
/** Once the page's slices arrived, a name hinted before that they lack fetches the whole graph */
let shouldCheckHints = true;
/** The whole graph, when the page loaded only its slices of it */
let wholeGraphUrl: string | undefined;
let wholeGraphRequest: GraphResponse | undefined;
let hasWholeGraph = false;
type SerializedGraph = (string | number)[];
/** A response, or the slices a page loads at once: responses, 0 for a failed one, inline graphs */
type GraphResponse = Promise<Response | (Response | 0 | SerializedGraph)[]>;
const graphRequests = new Set<GraphResponse>();
const parsedGraphs = new WeakMap<GraphResponse, Promise<BundleGraph>>();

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
    let isInBaseSlice = false;
    while (((idx = serialized[i]), typeof idx === 'number')) {
      if (idx >= 0) {
        deps.push({ $name$: serialized[idx] as string, $isStatic$: isStatic });
      } else if (idx === ENTRY_ELSEWHERE_MARKER) {
        isInBaseSlice = true;
      } else if (isStatic && !deps.length && idx < -1 && idx > -5) {
        kind = -idx - 1;
      } else {
        isStatic = false;
      }
      i++;
    }
    // The base slice holds that entry; this one only names it
    if (!isInBaseSlice) {
      graph.set(name, { $deps$: deps, $kind$: kind });
    }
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

// Smaller graphs parse in well under a task, so they skip the timers
const GRAPH_LENGTH_TO_SPLIT = 2000;

/** Builds one graph from serialized ones over several tasks, so it never blocks the main thread. */
const parseGraphsInTasks = (serializedGraphs: (string | number)[][]) => {
  const graph: BundleGraph = new Map();
  let length = 0;
  for (let i = 0; i < serializedGraphs.length; i++) {
    length += serializedGraphs[i].length;
  }
  if (length < GRAPH_LENGTH_TO_SPLIT) {
    for (let i = 0; i < serializedGraphs.length; i++) {
      addGraphEntries(graph, serializedGraphs[i], 0);
    }
    return graph;
  }
  return new Promise<BundleGraph>((resolve) => {
    let graphIndex = 0;
    let i = 0;
    const addEntriesForOneTask = () => {
      const deadline = performance.now() + yieldInterval;
      while (graphIndex < serializedGraphs.length) {
        const serialized = serializedGraphs[graphIndex];
        i = addGraphEntries(graph, serialized, i, deadline);
        if (i < serialized.length) {
          // Not the shared MessageChannel task: a long chain of those starves timers
          setTimeout(addEntriesForOneTask);
          return;
        }
        graphIndex++;
        i = 0;
      }
      resolve(graph);
    };
    addEntriesForOneTask();
  });
};

/** Fetches the whole graph, once, for a name the page's slices don't know. */
const requestWholeGraph = () => {
  if (wholeGraphUrl && !wholeGraphRequest) {
    wholeGraphRequest = fetch(wholeGraphUrl);
    loadBundleGraph(base!, wholeGraphRequest);
  }
};

export const getBundle = (name: string) => {
  let bundle = bundles.get(name);
  if (!bundle) {
    let deps: BundleDep[] | undefined;
    let kind: number | undefined;
    const entry = graph?.get(name);
    if (entry) {
      kind = entry.$kind$;
      if (entry.$deps$.length) {
        deps = entry.$deps$;
      }
    } else if (graph && !isWaitingForGraph) {
      // A whole graph doesn't know it; without one, it is preloaded alone
      if (!wholeGraphUrl || hasWholeGraph) {
        return;
      }
      requestWholeGraph();
    }
    bundle = makeBundle(name, deps, kind);
    bundles.set(name, bundle);
  }
  return bundle;
};

/** Adopts a load's first slice as the graph and adds later ones; only its own base reuses it. */
const mergeGraphSlice = (slice: BundleGraph, load: number) => {
  if (graphLoadOfGraph !== load) {
    graph = slice;
    graphLoadOfGraph = load;
    return;
  }
  for (const [name, entry] of slice.entries()) {
    graph.set(name, entry);
  }
};

/** Used in browser */
export const loadBundleGraph = (
  basePath: string,
  serializedResponse?: GraphResponse,
  opts?: {
    /** Maximum number of simultaneous preload links */
    P?: number;
    /** The whole graph, for what the page's slices lack */
    G?: string;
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
  if (serializedResponse && graphRequests.has(serializedResponse)) {
    nextTriggerMacroTask();
    return;
  }
  base = basePath;

  if (serializedResponse) {
    if (basePath !== graphLoadBase) {
      graphLoadBase = basePath;
      graphLoad++;
      pendingGraphSlices = 0;
      graphRequests.clear();
      shouldCheckHints = true;
      wholeGraphUrl = undefined;
      wholeGraphRequest = undefined;
      hasWholeGraph = false;
    }
    if (opts?.G) {
      wholeGraphUrl = opts.G;
    }
    graphRequests.add(serializedResponse);
    const load = graphLoad;
    pendingGraphSlices++;
    isWaitingForGraph = true;
    const finishSlice = () => {
      isWaitingForGraph = --pendingGraphSlices > 0;
      if (!isWaitingForGraph && shouldCheckHints) {
        shouldCheckHints = false;
        for (const bundle of bundles.values()) {
          if (graph && !graph.has(bundle.$name$)) {
            requestWholeGraph();
            break;
          }
        }
      }
      nextTriggerMacroTask();
    };
    let parsedGraph = parsedGraphs.get(serializedResponse);
    if (!parsedGraph) {
      parsedGraph = serializedResponse
        .then((r) => {
          const slices = Array.isArray(r) ? r : [r];
          const graphs: (SerializedGraph | Promise<SerializedGraph>)[] = [];
          for (let i = 0; i < slices.length; i++) {
            const slice = slices[i];
            if (Array.isArray(slice)) {
              graphs.push(slice);
            } else if (slice) {
              const parsed = slice.text().then((text) => JSON.parse(text));
              // A slice that isn't JSON, such as an HTML fallback page, leaves the others
              graphs.push(Array.isArray(r) ? parsed.catch(() => []) : parsed);
            }
          }
          return Promise.all(graphs);
        })
        .then(parseGraphsInTasks);
      parsedGraphs.set(serializedResponse, parsedGraph);
    }
    parsedGraph
      .then((graphOfRequest) => {
        if (load !== graphLoad) {
          return;
        }
        mergeGraphSlice(graphOfRequest, load);
        hasWholeGraph ||= serializedResponse === wholeGraphRequest;
        // Snapshot the slice's hints before dependency propagation adds new bundle records.
        const pendingBundles = Array.from(bundles.values()).filter((bundle) =>
          graphOfRequest.has(bundle.$name$)
        );
        for (let i = 0; i < pendingBundles.length; i++) {
          const bundle = pendingBundles[i];
          bundle.$kind$ = graphOfRequest.get(bundle.$name$)!.$kind$;
          bundle.$rank$ = UNRANKED;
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
            bundle.$deps$ = graphOfRequest.get(bundle.$name$)!.$deps$;
            if (bundle.$priority$ > 0) {
              replayBundle(bundle);
            }
            if (nextIndex < pendingBundles.length && performance.now() >= deadline) {
              resumeReplay();
              return;
            }
          }
          resumeReplay.$destroy$?.();
          finishSlice();
        };
        const resumeReplay = createMacroTask(replayPendingBundles);
        replayPendingBundles();
      })
      .catch((error) => {
        console.warn(error);
        if (load !== graphLoad) {
          return;
        }
        finishSlice();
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
