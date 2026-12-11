import type { DomContainer } from '../../client/dom-container';
import { vnode_tryLocate, type VNodeRefId } from '../../client/vnode-utils';
import { ChunkKind, getChunkInGraph } from '../../preloader/bridge';
import { getPageState, getRootScan, rootOf, type PageState } from '../serdes/page-state';
import { Brand, hasBrand } from '../utils/brand';
import type { QRLInternal } from './qrl-class';
import type { Container } from '../types';
import { OnRenderProp } from '../utils/markers';
import { getSymbolHash, isQrl } from './qrl-utils';
import { qrlCaptureRootIds } from './capture-deltas';

export type FoundQrl = { $chunk$: string; $symbol$: string; $qrl$?: QRLInternal };

export type ReachableCode = {
  $logic$: FoundQrl[];
  $logicChunks$: string[];
  $renderChunks$: string[];
  $walked$?: Set<number>;
};

const chunkOf = (found: FoundQrl): string => {
  const chunk = getChunkInGraph(getSymbolHash(found.$symbol$))?.qrlChunks[0] || found.$chunk$;
  return chunk.startsWith('./') ? chunk.slice(2) : chunk;
};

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

const COMPUTEDS = Brand.ComputedSignal | Brand.AsyncSignal | Brand.SerializerSignal;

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

export const findReachableCode = (
  container: Container,
  startRoots: readonly number[],
  startQrls: readonly FoundQrl[] = [],
  withHosts = true
): ReachableCode => {
  const logic: FoundQrl[] = startQrls.slice();
  const renders: FoundQrl[] = [];
  const state = getPageState(container);
  let seenRoots: Set<number> | undefined;
  if (state) {
    seenRoots = new Set<number>();
    const loaded = state.$loaded$;
    const hasGraph = getChunkInGraph('') !== undefined;
    if (hasGraph && state.$searchedWithoutGraph$) {
      loaded.clear();
    }
    state.$searchedWithoutGraph$ = !hasGraph;
    const seenHosts = new Set<unknown>();
    const stack = startRoots.slice();
    while (stack.length) {
      const rootId = stack.pop()!;
      if (seenRoots.has(rootId) || (withHosts ? loaded.get(rootId) : loaded.has(rootId))) {
        continue;
      }
      seenRoots.add(rootId);
      const scan = getRootScan(state, rootId);
      for (let i = 0; i < scan.$qrls$.length; i += 2) {
        logic.push(qrlAt(state, scan.$qrls$, i));
      }
      for (let i = 0; withHosts && i < scan.$hosts$.length; i++) {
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
  const code = chunksOf(logic, renders);
  code.$walked$ = seenRoots;
  return code;
};

export const markLoaded = (container: Container, code: ReachableCode, withHosts: boolean): void => {
  const loaded = getPageState(container)?.$loaded$;
  if (loaded && code.$walked$) {
    for (const rootId of code.$walked$) {
      loaded.get(rootId) || loaded.set(rootId, withHosts);
    }
  }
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
  const renderChunks = new Set<string>();
  for (let i = 0; i < renders.length; i++) {
    const chunk = chunkOf(renders[i]);
    const kind = getChunkInGraph(chunk)?.kind;
    if (!kind || kind === ChunkKind.Render) {
      renderChunks.add(chunk);
    } else {
      addLogic(renders[i]);
    }
  }
  return {
    $logic$: uniqueLogic,
    $logicChunks$: logicChunks,
    $renderChunks$: Array.from(renderChunks),
  };
};
