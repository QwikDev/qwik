import { requestPreload } from '../../preloader/bridge';
import { getPlatform, importChunk } from '../platform/platform';
import { registerSingleton } from '../singletons';
import type { Container } from '../types';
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

const CODE_WAIT_TIMEOUT = 10_000;

type ContainerCode = {
  $imports$: Map<string, Promise<void> | undefined>;
  $queues$: Map<string, Promise<void>>;
};

const imported = /*#__PURE__*/ registerSingleton(
  'importedCode',
  () => new WeakMap<object, ContainerCode>()
);

const importedBy = (container: object) => {
  let ofContainer = imported.get(container);
  if (!ofContainer) {
    imported.set(container, (ofContainer = { $imports$: new Map(), $queues$: new Map() }));
  }
  return ofContainer;
};

const lastWaits = /*#__PURE__*/ registerSingleton(
  'codeWaits',
  () => new WeakMap<object, Promise<void>>()
);

const ignore = () => {};

type CodeLoads = { $all$: Promise<void>; $endTurn$: (isReady: boolean) => void };

const loadChunks = (container: Container, code: ReachableCode): CodeLoads | undefined => {
  const element = (container as { element?: Element }).element;
  const loads: Promise<unknown>[] = [];
  const toPreload: string[] = [];
  const waitedFor: string[] = [];
  const { $imports$: imports, $queues$: queues } = importedBy(container);
  const load = (key: string, chunk: string, start: () => ValueOrPromise<unknown>) => {
    let inFlight = imports.get(key);
    if (!imports.has(key)) {
      toPreload.push(chunk);
      try {
        const loading = start();
        if (isPromise(loading)) {
          const settle = () => {
            imports.set(key, undefined);
          };
          inFlight = loading.then(settle, settle);
        }
      } catch {
        // ignore
      }
      imports.set(key, inFlight);
    }
    const earlierRuns = queues.get(key);
    inFlight && loads.push(inFlight);
    earlierRuns && loads.push(earlierRuns);
    if (inFlight || earlierRuns) {
      waitedFor.push(key);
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
    load(chunk, chunk, () => importChunk(element, chunk));
  }
  if (toPreload.length) {
    requestPreload(toPreload, 1);
  }
  if (!loads.length) {
    return;
  }
  let endTurn!: () => void;
  const turn = new Promise<void>((resolve) => (endTurn = resolve));
  const queued: Promise<void>[] = [];
  const leave = (i: number) =>
    queues.get(waitedFor[i]) === queued[i] && queues.delete(waitedFor[i]);
  for (let i = 0; i < waitedFor.length; i++) {
    const nextInLine = Promise.all([queues.get(waitedFor[i]), turn]).then(ignore);
    queued.push(nextInLine);
    queues.set(waitedFor[i], nextInLine);
    nextInLine.then(() => leave(i));
  }
  return {
    $all$: Promise.all(loads).then(ignore),
    $endTurn$: (isReady) => {
      endTurn();
      for (let i = 0; isReady && i < waitedFor.length; i++) {
        leave(i);
      }
    },
  };
};

export type CodeStart = {
  $roots$: number[];
  $qrls$: FoundQrl[];
  $loads$?: Promise<unknown>[];
  $own$?: Promise<unknown>;
  $failed$?: unknown;
};

export const codeStartOf = (container: Container, qrl: QRLInternal): CodeStart => {
  const captures = qrl.$captures$;
  const imports = importedBy(container).$imports$;
  imports.has(qrl.$symbol$) || imports.set(qrl.$symbol$, undefined);
  const start: CodeStart = {
    $roots$: typeof captures === 'string' ? qrlCaptureRootIds(captures) : [],
    $qrls$: [{ $chunk$: qrl.$chunk$ || '', $symbol$: qrl.$symbol$ }],
  };
  if (captures && typeof captures !== 'string') {
    startFromValues(captures, start.$roots$, start.$qrls$);
  }
  const own = qrl.resolved ? undefined : qrl.resolve(container);
  if (isPromise(own)) {
    start.$own$ = own.then(ignore, (error) => (start.$failed$ = error));
  }
  return start;
};

export const whenCodeReady = <T>(
  container: Container,
  start: CodeStart,
  run: () => ValueOrPromise<T>,
  onStall: (error: Error) => ValueOrPromise<T> | void
): ValueOrPromise<T | void> => {
  let codeLoads: CodeLoads | undefined;
  try {
    const code = findReachableCode(container, start.$roots$, start.$qrls$);
    codeLoads = loadChunks(container, code);
    if (code.$renderChunks$.length) {
      requestPreload(code.$renderChunks$, 1);
    }
  } catch {
    // ignore
  }
  let loading: Promise<unknown> | undefined = codeLoads?.$all$;
  if (start.$loads$?.length || start.$own$) {
    loading = Promise.all([loading, start.$own$, ...(start.$loads$ || [])]);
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
  if (qTest) {
    const all = lastWaits.get(container);
    const latest = Promise.all([all, waited]).then(ignore);
    lastWaits.set(container, latest);
    latest.then(() => lastWaits.get(container) === latest && lastWaits.delete(container));
  }
  return waited.then((isReady) => {
    try {
      if (start.$failed$) {
        return onStall(start.$failed$ as Error);
      }
      if (isReady) {
        return run();
      }
      const error = new TypeError('Qwik: code needed before running did not arrive in time');
      markQrlImportError(error, '');
      return onStall(error);
    } finally {
      codeLoads?.$endTurn$(isReady);
    }
  });
};
