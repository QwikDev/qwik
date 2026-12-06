import type { DomContainer } from '../../client/dom-container';
import { vnode_tryLocate, type VNodeRefId } from '../../client/vnode-utils';
import { getChunkInGraph } from '../../preloader/bridge';
import { getPageState, getRootScan, rootOf, type PageState } from '../serdes/page-state';
import { Brand, hasBrand } from '../utils/brand';
import type { QRLInternal } from './qrl-class';
import type { Container } from '../types';
import { OnRenderProp } from '../utils/markers';
import { getSymbolHash, isQrl } from './qrl-utils';
import { qrlCaptureRootIds } from './capture-deltas';

/** A QRL found in the state, enough to load its code, or a live one to resolve. */
export type FoundQrl = { $chunk$: string; $symbol$: string; $qrl$?: QRLInternal };

export type ReachableCode = {
  /** Handlers, tasks, computeds and inline QRLs the run can reach. */
  $logic$: FoundQrl[];
  /** Chunks the logic's code can make, handlers left out: they wait for an event. */
  $logicChunks$: string[];
  /** Chunks of the render functions of the components that may render. */
  $renderChunks$: string[];
};

const enum ChunkKind {
  Handler = 1,
  Render = 3,
}

const stripDot = (chunk: string) => (chunk.startsWith('./') ? chunk.slice(2) : chunk);

/** The chunk that holds `symbol`'s code: the bundle graph's, else the one the state names. */
const chunkOf = (found: FoundQrl): string => {
  const inGraph = getChunkInGraph(getSymbolHash(found.$symbol$))?.qrlChunks[0];
  return stripDot(inGraph || found.$chunk$);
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
  return scan.$qrls$.length ? qrlAt(state, scan.$qrls$, 0) : null;
};

/** The chunks a render function's code can make that hold logic: render-only chunks left out. */
export const renderLogicChunks = (render: QRLInternal): string[] => {
  const made =
    getChunkInGraph(chunkOf({ $chunk$: render.$chunk$ || '', $symbol$: render.$symbol$ }))
      ?.qrlChunks || [];
  return made.filter((chunk) => getChunkInGraph(chunk)?.kind !== ChunkKind.Render);
};

const qrlAt = (state: PageState, qrls: number[], i: number): FoundQrl => ({
  $chunk$: state.$cursor$.$rootString$(qrls[i]) || '',
  $symbol$: state.$cursor$.$rootString$(qrls[i + 1]) || '',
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
      roots.push(...qrlCaptureRootIds(captures));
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
      for (let i = 0; i < scan.$qrls$.length; i += 2) {
        logic.push(qrlAt(state, scan.$qrls$, i));
      }
      for (let i = 0; i < scan.$hosts$.length; i++) {
        const host = scan.$hosts$[i];
        const key = Array.isArray(host) ? host.join(' ') : host;
        if (!seenHosts.has(key)) {
          seenHosts.add(key);
          const render = renderOf(container, state, host);
          render && renders.push(render);
        }
      }
      stack.push(...scan.$refs$);
    }
  }
  return chunksOf(logic, renders);
};

const chunksOf = (logic: FoundQrl[], renders: FoundQrl[]): ReachableCode => {
  const followed = new Set<string>();
  const logicChunks: string[] = [];
  const follow = (chunk: string, isMade?: boolean) => {
    if (followed.has(chunk)) {
      return;
    }
    followed.add(chunk);
    if (isMade) {
      logicChunks.push(chunk);
    }
    const made = getChunkInGraph(chunk)?.qrlChunks;
    for (let i = 0; made && i < made.length; i++) {
      if (getChunkInGraph(made[i])?.kind !== ChunkKind.Handler) {
        follow(made[i], true);
      }
    }
  };
  const symbols = new Set<string>();
  const uniqueLogic: FoundQrl[] = [];
  const addLogic = (found: FoundQrl) => {
    if (found.$symbol$ && (!symbols.has(found.$symbol$) || found.$qrl$)) {
      symbols.add(found.$symbol$);
      uniqueLogic.push(found);
      follow(chunkOf(found));
    }
  };
  for (let i = 0; i < logic.length; i++) {
    addLogic(logic[i]);
  }
  const renderChunks: string[] = [];
  for (let i = 0; i < renders.length; i++) {
    const chunk = chunkOf(renders[i]);
    const kind = getChunkInGraph(chunk)?.kind;
    if (!kind || kind === ChunkKind.Render) {
      renderChunks.push(chunk);
    } else {
      addLogic(renders[i]);
    }
  }
  return { $logic$: uniqueLogic, $logicChunks$: logicChunks, $renderChunks$: renderChunks };
};
