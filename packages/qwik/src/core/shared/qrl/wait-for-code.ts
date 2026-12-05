import { requestPreload } from '../../preloader/bridge';
import { getPlatform, toImportUrl } from '../platform/platform';
import { settleComputedLoads } from '../serdes/loading-holder';
import { registerSingleton } from '../singletons';
import type { Container } from '../types';
import { isPromise } from '../utils/promises';
import type { ValueOrPromise } from '../utils/types';
import { markQrlImportError, type QRLInternal } from './qrl-class';
import {
  captureRootIds,
  findReachableCode,
  type FoundQrl,
  type ReachableCode,
} from './reachable-code';

/** After this, a wait gives up: the code it guards never runs. */
export const CODE_WAIT_TIMEOUT = 10_000;

/** Symbols and chunks imported so far. */
const imported = /*#__PURE__*/ registerSingleton('importedCode', () => new Set<string>());

/** The last wait started on each container; each wait starts after the one before. */
const lastWaits = /*#__PURE__*/ registerSingleton(
  'codeWaits',
  () => new WeakMap<object, Promise<void>>()
);

/** Settles once every wait started on `container` so far has ended. */
export const getCodeWait = (container: object): Promise<void> | undefined =>
  lastWaits.get(container);

const ignore = () => {};

/** Imports the code `code` lists that isn't imported yet; settles when every import settled. */
const loadChunks = (container: Container, code: ReachableCode): Promise<void> | undefined => {
  const element = (container as { element?: Element }).element || null;
  const loads: Promise<unknown>[] = [];
  const load = (key: string, start: () => ValueOrPromise<unknown>) => {
    if (imported.has(key)) {
      return;
    }
    // A failed load is not waited for again: the code that needs it loads it and reports it.
    imported.add(key);
    try {
      const loading = start();
      if (isPromise(loading)) {
        loads.push(loading.then(ignore, ignore));
      }
    } catch {
      // Same as a failed load.
    }
  };
  const toPreload: string[] = [];
  for (let i = 0; i < code.logic.length; i++) {
    if (!imported.has(code.logic[i].$symbol$)) {
      toPreload.push(code.logic[i].$chunk$);
    }
  }
  for (let i = 0; i < code.logicChunks.length; i++) {
    if (!imported.has(code.logicChunks[i])) {
      toPreload.push(code.logicChunks[i]);
    }
  }
  if (toPreload.length) {
    requestPreload(toPreload, 1);
  }
  for (let i = 0; i < code.logic.length; i++) {
    const found: FoundQrl = code.logic[i];
    load(found.$symbol$, () => getPlatform().importSymbol(element!, found.$chunk$, found.$symbol$));
  }
  for (let i = 0; element && i < code.logicChunks.length; i++) {
    const chunk = code.logicChunks[i];
    load(chunk, () => import(/* @vite-ignore */ toImportUrl(element, chunk)));
  }
  return loads.length ? Promise.all(loads).then(ignore) : undefined;
};

export type CodeStart = {
  /** Roots of the page's state the run starts from. */
  roots: number[];
  /** QRLs the run calls, found outside the state. */
  qrls: FoundQrl[];
};

/** Where a run of `qrl` starts: the QRL itself and what it captures. */
export const codeStartOf = (qrl: QRLInternal): CodeStart => {
  const captures = qrl.$captures$;
  // The run loads its own QRL and reports a failure: only hint it, so it goes out with the logic.
  imported.add(qrl.$symbol$);
  if (!qrl.resolved && qrl.$chunk$) {
    requestPreload(qrl.$chunk$, 1);
  }
  return {
    roots: typeof captures === 'string' ? captureRootIds(captures) : [],
    qrls: [{ $chunk$: qrl.$chunk$ || '', $symbol$: qrl.$symbol$ }],
  };
};

/**
 * Runs `run` once the logic it can reach is loaded: every handler, task, computed and inline QRL,
 * so that none of them runs twice. Render functions are only hinted. Runs right away when nothing
 * is missing. When the code doesn't arrive in time, `onStall` gets the error and `run` never runs.
 */
export const whenCodeReady = <T>(
  container: Container,
  start: CodeStart,
  run: () => ValueOrPromise<T>,
  onStall: (error: Error) => void
): ValueOrPromise<T | undefined> => {
  let loading: Promise<void> | undefined;
  try {
    const code = findReachableCode(container, start.roots, start.qrls);
    loading = loadChunks(container, code);
    if (code.renderChunks.length) {
      requestPreload(code.renderChunks, 1);
    }
  } catch {
    // A state the search can't read holds nothing it can fetch ahead.
  }
  const previous = lastWaits.get(container);
  if (!loading && !previous) {
    const settling = settleComputedLoads();
    if (!settling) {
      return run();
    }
    loading = settling;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stalled = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), CODE_WAIT_TIMEOUT);
  });
  const ready = (previous || Promise.resolve())
    .then(() => loading)
    .then(() => settleComputedLoads())
    .then(() => true as const);
  const waited = Promise.race([ready, stalled]).then((isReady) => {
    clearTimeout(timer);
    return isReady;
  });
  const ended = waited.then(ignore);
  lastWaits.set(container, ended);
  ended.then(() => {
    if (lastWaits.get(container) === ended) {
      lastWaits.delete(container);
    }
  });
  return waited.then((isReady) => {
    if (isReady) {
      return run();
    }
    const error = new TypeError('Qwik: the code of this event never arrived');
    markQrlImportError(error, '');
    onStall(error);
    return undefined;
  });
};
