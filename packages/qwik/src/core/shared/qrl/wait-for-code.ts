import { requestPreload } from '../../preloader/bridge';
import { getPlatform, toImportUrl } from '../platform/platform';
import { registerSingleton } from '../singletons';
import type { Props } from '../jsx/jsx-runtime';
import { computedsMadeBy } from '../serdes/page-state';
import type { Container, HostElement } from '../types';
import { _CONST_PROPS, _VAR_PROPS } from '../utils/constants';
import { ELEMENT_SEQ } from '../utils/markers';
import { isPromise } from '../utils/promises';
import type { ValueOrPromise } from '../utils/types';
import { markQrlImportError, type QRLInternal } from './qrl-class';
import {
  captureRootIds,
  findReachableCode,
  startFromValues,
  type FoundQrl,
  type ReachableCode,
} from './reachable-code';

/** After this, a wait gives up: the code it guards never runs. */
export const CODE_WAIT_TIMEOUT = 10_000;

/** Symbols and chunks imported so far. */
const imported = /*#__PURE__*/ registerSingleton('importedCode', () => new Set<string>());

/** Settles once the waits in flight on each container have ended. */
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
    const qrl = found.$qrl$;
    if (!qrl) {
      load(found.$symbol$, () =>
        getPlatform().importSymbol(element!, found.$chunk$, found.$symbol$)
      );
    } else if (!qrl.resolved) {
      loads.push(qrl.resolve(container).then(ignore, ignore));
    }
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
  /** Computed code loads that restoring what the run reads started. */
  loads?: Promise<unknown>[];
};

/** Where a run of `qrl` starts: the QRL itself and what it captures. */
export const codeStartOf = (qrl: QRLInternal): CodeStart => {
  const captures = qrl.$captures$;
  imported.add(qrl.$symbol$);
  if (!qrl.resolved && qrl.$chunk$) {
    requestPreload(qrl.$chunk$, 1);
  }
  const start: CodeStart = {
    roots: typeof captures === 'string' ? captureRootIds(captures) : [],
    qrls: [{ $chunk$: qrl.$chunk$ || '', $symbol$: qrl.$symbol$ }],
  };
  if (captures && typeof captures !== 'string') {
    startFromValues(captures, start.roots, start.qrls);
  }
  return start;
};

/**
 * Where the search after a render starts: what the component holds (props, hook state, what its
 * render function captures) and the computeds the render made.
 */
export const renderStartOf = (
  container: Container,
  host: HostElement,
  render: QRLInternal,
  props: Props | null
): CodeStart => {
  const start: CodeStart = { roots: [], qrls: [] };
  const captures = render.$captures$;
  const held: unknown[] = typeof captures === 'string' || !captures ? [] : captures.slice();
  if (typeof captures === 'string') {
    start.roots.push(...captureRootIds(captures));
  }
  const propsObjects = props ? [(props as any)[_VAR_PROPS], (props as any)[_CONST_PROPS]] : [];
  for (let i = 0; i < propsObjects.length; i++) {
    const values = propsObjects[i];
    if (values && typeof values === 'object') {
      const keys = Object.keys(values);
      for (let j = 0; j < keys.length; j++) {
        held.push(values[keys[j]]);
      }
    }
  }
  const seq = container.getHostProp<unknown[]>(host, ELEMENT_SEQ);
  if (seq) {
    held.push(...seq);
  }
  const made = computedsMadeBy.get(host);
  if (made) {
    computedsMadeBy.delete(host);
    held.push(...made);
  }
  startFromValues(held, start.roots, start.qrls);
  return start;
};

export const enum WaitFor {
  /** A render's diff: nothing to hint, and it runs inside the render. */
  Render,
  /** A task: render functions hinted. */
  Task,
  /** A handler: also runs after an earlier event on the same handler. */
  Event,
}

/** The last event wait on each handler, by container. */
const eventWaits = /*#__PURE__*/ registerSingleton(
  'eventWaits',
  () => new WeakMap<object, Map<string, Promise<void>>>()
);

/** Notes `ended` in the container's waits, until it settles. */
const trackWait = <K>(
  waits: {
    get(k: K): Promise<void> | undefined;
    set(k: K, v: Promise<void>): unknown;
    delete(k: K): unknown;
  },
  key: K,
  ended: Promise<void>
) => {
  const all = waits.get(key);
  const latest = all ? Promise.all([all, ended]).then(ignore) : ended;
  waits.set(key, latest);
  latest.then(() => {
    if (waits.get(key) === latest) {
      waits.delete(key);
    }
  });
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
  onStall: (error: Error) => void,
  waitFor: WaitFor
): ValueOrPromise<T | undefined> => {
  let loading: Promise<void> | undefined;
  try {
    const code = findReachableCode(container, start.roots, start.qrls);
    loading = loadChunks(container, code);
    if (waitFor !== WaitFor.Render && code.renderChunks.length) {
      requestPreload(code.renderChunks, 1);
    }
  } catch {
    // A state the search can't read holds nothing it can fetch ahead.
  }
  let handlerWaits: Map<string, Promise<void>> | undefined;
  const handler = start.qrls[0]?.$symbol$ || '';
  if (waitFor === WaitFor.Event) {
    handlerWaits = eventWaits.get(container);
    if (!handlerWaits) {
      eventWaits.set(container, (handlerWaits = new Map()));
    }
  }
  const previous = handlerWaits?.get(handler);
  if (start.loads?.length) {
    const loads = Promise.all(start.loads).then(ignore);
    loading = loading ? Promise.all([loading, loads]).then(ignore) : loads;
  }
  if (!loading && !previous) {
    return run();
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stalled = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), CODE_WAIT_TIMEOUT);
  });
  const ready = (previous || Promise.resolve()).then(() => loading).then(() => true as const);
  const waited = Promise.race([ready, stalled]).then((isReady) => {
    clearTimeout(timer);
    return isReady;
  });
  if (waitFor !== WaitFor.Render) {
    const ended = waited.then(ignore);
    trackWait(lastWaits, container, ended);
    handlerWaits && trackWait(handlerWaits, handler, ended);
  }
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
