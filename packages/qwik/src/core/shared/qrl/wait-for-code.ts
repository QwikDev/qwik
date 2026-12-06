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
import { qTest } from '../utils/qdev';
import { qrlCaptureRootIds } from './capture-deltas';
import { markQrlImportError, type QRLInternal } from './qrl-class';
import {
  findReachableCode,
  startFromValues,
  type FoundQrl,
  type ReachableCode,
} from './reachable-code';

/** After this, a wait gives up: the code it guards never runs. */
export const CODE_WAIT_TIMEOUT = 10_000;

/** Symbols and chunks imported so far. */
const imported = /*#__PURE__*/ registerSingleton('importedCode', () => new Set<string>());

/** For the test harness: settles once the waits in flight on each container have ended. */
const lastWaits = /*#__PURE__*/ registerSingleton(
  'codeWaits',
  () => new WeakMap<object, Promise<void>>()
);

const ignore = () => {};

/** Imports the code `code` lists that isn't imported yet; settles when every import settled. */
const loadChunks = (container: Container, code: ReachableCode): Promise<void> | undefined => {
  const element = (container as { element?: Element }).element!;
  const loads: Promise<unknown>[] = [];
  const toPreload: string[] = [];
  const load = (key: string, chunk: string, start: () => ValueOrPromise<unknown>) => {
    if (imported.has(key)) {
      return;
    }
    // A failed load is not waited for again: the code that needs it loads it and reports it.
    imported.add(key);
    toPreload.push(chunk);
    try {
      const loading = start();
      if (isPromise(loading)) {
        loads.push(loading.then(ignore, ignore));
      }
    } catch {
      // Same as a failed load.
    }
  };
  for (let i = 0; i < code.$logic$.length; i++) {
    const found: FoundQrl = code.$logic$[i];
    const qrl = found.$qrl$;
    if (!qrl) {
      load(found.$symbol$, found.$chunk$, () =>
        getPlatform().importSymbol(element, found.$chunk$, found.$symbol$)
      );
    } else if (!qrl.resolved) {
      loads.push(qrl.resolve(container).then(ignore, ignore));
    }
  }
  for (let i = 0; element && i < code.$logicChunks$.length; i++) {
    const chunk = code.$logicChunks$[i];
    load(chunk, chunk, () => import(/* @vite-ignore */ toImportUrl(element, chunk)));
  }
  if (toPreload.length) {
    requestPreload(toPreload, 1);
  }
  return loads.length ? Promise.all(loads).then(ignore) : undefined;
};

export type CodeStart = {
  /** Roots of the page's state the run starts from. */
  $roots$: number[];
  /** QRLs the run calls, found outside the state. */
  $qrls$: FoundQrl[];
  /** Computed code loads that restoring what the run reads started. */
  $loads$?: Promise<unknown>[];
};

/** Where a run of `qrl` starts: the QRL itself and what it captures. */
export const codeStartOf = (qrl: QRLInternal): CodeStart => {
  const captures = qrl.$captures$;
  imported.add(qrl.$symbol$);
  if (!qrl.resolved && qrl.$chunk$) {
    requestPreload(qrl.$chunk$, 1);
  }
  const start: CodeStart = {
    $roots$: typeof captures === 'string' ? qrlCaptureRootIds(captures) : [],
    $qrls$: [{ $chunk$: qrl.$chunk$ || '', $symbol$: qrl.$symbol$ }],
  };
  if (captures && typeof captures !== 'string') {
    startFromValues(captures, start.$roots$, start.$qrls$);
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
  const captures = render.$captures$;
  const start: CodeStart = {
    $roots$: typeof captures === 'string' ? qrlCaptureRootIds(captures) : [],
    $qrls$: [],
  };
  const held: unknown[] = typeof captures === 'string' || !captures ? [] : captures.slice();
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
  startFromValues(held, start.$roots$, start.$qrls$);
  return start;
};

/**
 * Runs `run` once the logic it can reach is loaded: every handler, task, computed and inline QRL,
 * so that none of them runs twice. Render functions are hinted, except after a render. Runs right
 * away when nothing is missing. When the code doesn't arrive in time, `onStall` gets the error and
 * `run` never runs.
 */
export const whenCodeReady = <T>(
  container: Container,
  start: CodeStart,
  run: () => ValueOrPromise<T>,
  onStall: (error: Error) => void,
  isRender?: boolean
): ValueOrPromise<T | undefined> => {
  let loading: Promise<unknown> | undefined;
  try {
    const code = findReachableCode(container, start.$roots$, start.$qrls$);
    loading = loadChunks(container, code);
    if (!isRender && code.$renderChunks$.length) {
      requestPreload(code.$renderChunks$, 1);
    }
  } catch {
    // A state the search can't read holds nothing it can fetch ahead.
  }
  if (start.$loads$?.length) {
    loading = Promise.all([loading, ...start.$loads$]);
  }
  if (!loading) {
    return run();
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = Promise.race([
    loading.then(() => true),
    new Promise<false>((resolve) => (timer = setTimeout(resolve, CODE_WAIT_TIMEOUT, false))),
  ]).then((isReady) => {
    clearTimeout(timer);
    return isReady;
  });
  if (qTest && !isRender) {
    const all = lastWaits.get(container);
    const latest = Promise.all([all, waited]).then(ignore);
    lastWaits.set(container, latest);
    latest.then(() => lastWaits.get(container) === latest && lastWaits.delete(container));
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
