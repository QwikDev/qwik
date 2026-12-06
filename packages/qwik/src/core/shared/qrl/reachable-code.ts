import type { DomContainer } from '../../client/dom-container';
import { vnode_tryLocate, type VNodeRefId } from '../../client/vnode-utils';
import { getChunkInGraph } from '../../preloader/bridge';
import { getPageState, getRootScan, rootOf, type PageState } from '../serdes/page-state';
import { Brand, hasBrand } from '../utils/brand';
import type { QRLInternal } from './qrl-class';
import type { Container } from '../types';
import { OnRenderProp } from '../utils/markers';
import { getSymbolHash, isQrl } from './qrl-utils';

/** A QRL found in the state, enough to load its code, or a live one to resolve. */
export type FoundQrl = { $chunk$: string; $symbol$: string; $qrl$?: QRLInternal };

export type ReachableCode = {
  /** Handlers, tasks, computeds and inline QRLs the run can reach. */
  logic: FoundQrl[];
  /** Chunks the logic's code can make, handlers left out: they wait for an event. */
  logicChunks: string[];
  /** Chunks of the render functions of the components that may render. */
  renderChunks: string[];
};

const enum ChunkKind {
  Unknown = 0,
  Handler = 1,
  Render = 3,
}

const stripDot = (chunk: string) => (chunk.startsWith('./') ? chunk.slice(2) : chunk);

/** The chunk that holds `symbol`'s code: the bundle graph's, else the one the state names. */
const chunkOf = (found: FoundQrl): string => {
  const inGraph = getChunkInGraph(getSymbolHash(found.$symbol$))?.qrlChunks[0];
  return stripDot(inGraph || found.$chunk$);
};

/** Root ids in a QRL's serialized captures: `chunk#symbolDelta#deltas` or bare deltas. */
export const captureRootIds = (captures: string): number[] => {
  const ids: number[] = [];
  const firstHash = captures.indexOf('#');
  const secondHash = firstHash === -1 ? -1 : captures.indexOf('#', firstHash + 1);
  if (firstHash !== -1 && secondHash === -1) {
    return ids;
  }
  let previous: number | undefined =
    firstHash === -1
      ? undefined
      : Number(captures.slice(0, firstHash)) + Number(captures.slice(firstHash + 1, secondHash));
  let start = firstHash === -1 ? 0 : secondHash + 1;
  for (let i = start; i <= captures.length; i++) {
    if (i === captures.length || captures.charCodeAt(i) === 32) {
      if (i > start) {
        const delta = Number(captures.slice(start, i));
        previous = previous === undefined ? delta : previous + delta;
        ids.push(previous);
      }
      start = i + 1;
    }
  }
  return ids;
};

/** The render function of the component at `host`, read from the state without restoring it. */
const renderOf = (container: Container, state: PageState, host: unknown): FoundQrl | null => {
  const vnode =
    typeof host === 'object' && !Array.isArray(host)
      ? host
      : vnode_tryLocate((container as DomContainer).rootVNode, host as VNodeRefId);
  const raw = (vnode as { props?: Record<string, unknown> } | null)?.props?.[OnRenderProp];
  if (isQrl(raw)) {
    return { $chunk$: raw.$chunk$ || '', $symbol$: raw.$symbol$ };
  }
  if (typeof raw !== 'string') {
    return null;
  }
  const scan = getRootScan(state, Number(raw));
  return scan.qrls.length ? qrlAt(state, scan.qrls, 0) : null;
};

const qrlAt = (state: PageState, qrls: number[], i: number): FoundQrl => ({
  $chunk$: state.cursor.$rootString$(qrls[i]) || '',
  $symbol$: state.cursor.$rootString$(qrls[i + 1]) || '',
});

/**
 * Turns live values into where the search starts, one level deep: a restored value is followed by
 * the root it came from, a QRL or a computed is listed with what it captures, and a value the
 * browser made is skipped.
 */
export const startFromValues = (
  values: readonly unknown[],
  roots: number[],
  qrls: FoundQrl[]
): void => {
  const seen = new Set<unknown>();
  const stack = values.slice();
  while (stack.length) {
    const value = stack.pop();
    if (!value || (typeof value !== 'object' && typeof value !== 'function') || seen.has(value)) {
      continue;
    }
    seen.add(value);
    const rootId = rootOf.get(value);
    if (rootId !== undefined) {
      roots.push(rootId);
      continue;
    }
    const qrl = isQrl(value)
      ? value
      : hasBrand(value, COMPUTEDS)
        ? (value as { $computeQrl$?: QRLInternal }).$computeQrl$
        : undefined;
    if (!qrl) {
      continue;
    }
    qrls.push({ $chunk$: qrl.$chunk$ || '', $symbol$: qrl.$symbol$, $qrl$: qrl });
    const captures = qrl.$captures$;
    if (typeof captures === 'string') {
      roots.push(...captureRootIds(captures));
    } else if (captures) {
      stack.push(...captures);
    }
  }
};

const COMPUTEDS = Brand.ComputedSignal | Brand.AsyncSignal | Brand.SerializerSignal;

/**
 * What a run can reach from `startRoots`, read from the page's state without restoring it: the
 * roots they refer to, the tasks and computeds subscribed to those, and the bundle graph.
 */
export const findReachableCode = (
  container: Container,
  startRoots: readonly number[],
  startQrls: readonly FoundQrl[] = []
): ReachableCode => {
  const logic: FoundQrl[] = startQrls.slice();
  const renders: FoundQrl[] = [];
  const state = getPageState(container);
  if (state) {
    const seenRoots = new Set<number>();
    const seenHosts = new Set<unknown>();
    const stack = startRoots.slice();
    while (stack.length) {
      const rootId = stack.pop()!;
      if (seenRoots.has(rootId)) {
        continue;
      }
      seenRoots.add(rootId);
      const scan = getRootScan(state, rootId);
      for (let i = 0; i < scan.qrls.length; i += 2) {
        logic.push(qrlAt(state, scan.qrls, i));
      }
      for (let i = 0; i < scan.hosts.length; i++) {
        const host = scan.hosts[i];
        const key = Array.isArray(host) ? host.join(' ') : host;
        if (!seenHosts.has(key)) {
          seenHosts.add(key);
          const render = renderOf(container, state, host);
          render && renders.push(render);
        }
      }
      for (let i = 0; i < scan.refs.length; i++) {
        stack.push(scan.refs[i]);
      }
    }
  }
  return chunksOf(logic, renders);
};

const chunksOf = (logic: FoundQrl[], renders: FoundQrl[]): ReachableCode => {
  const logicChunks = new Set<string>();
  const madeFollowed = new Set<string>();
  const addMade = (chunk: string) => {
    if (madeFollowed.has(chunk)) {
      return;
    }
    madeFollowed.add(chunk);
    const made = getChunkInGraph(chunk)?.qrlChunks;
    for (let i = 0; made && i < made.length; i++) {
      if (getChunkInGraph(made[i])?.kind !== ChunkKind.Handler) {
        logicChunks.add(made[i]);
        addMade(made[i]);
      }
    }
  };
  const symbols = new Set<string>();
  const uniqueLogic: FoundQrl[] = [];
  const addLogic = (found: FoundQrl) => {
    if (!found.$symbol$ || (symbols.has(found.$symbol$) && !found.$qrl$)) {
      return;
    }
    symbols.add(found.$symbol$);
    uniqueLogic.push(found);
    addMade(chunkOf(found));
  };
  for (let i = 0; i < logic.length; i++) {
    addLogic(logic[i]);
  }
  const renderChunks = new Set<string>();
  for (let i = 0; i < renders.length; i++) {
    const chunk = chunkOf(renders[i]);
    const kind = getChunkInGraph(chunk)?.kind ?? ChunkKind.Unknown;
    if (kind === ChunkKind.Render || kind === ChunkKind.Unknown) {
      renderChunks.add(chunk);
    } else {
      addLogic(renders[i]);
    }
  }
  for (let i = 0; i < uniqueLogic.length; i++) {
    logicChunks.delete(chunkOf(uniqueLogic[i]));
  }
  return {
    logic: uniqueLogic,
    logicChunks: Array.from(logicChunks),
    renderChunks: Array.from(renderChunks),
  };
};
