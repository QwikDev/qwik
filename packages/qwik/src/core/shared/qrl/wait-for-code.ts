import { requestPreload } from '../../preloader/bridge';
import { getPlatform, importChunk, noteImportedModule } from '../platform/platform';
import { registerSingleton } from '../singletons';
import type { Props } from '../jsx/jsx-runtime';
import { computedsMadeBy } from '../serdes/page-state';
import type { Container, HostElement } from '../types';
import { _CONST_PROPS, _VAR_PROPS } from '../utils/constants';
import { Brand, hasBrand } from '../utils/brand';
import { ELEMENT_SEQ } from '../utils/markers';
import { isPromise } from '../utils/promises';
import type { ValueOrPromise } from '../utils/types';
import { qTest } from '../utils/qdev';
import { qrlCaptureRootIds } from './capture-deltas';
import { markQrlImportError, type QRLInternal } from './qrl-class';
import { isQrl } from './qrl-utils';
import {
  findReachableCode,
  markLoaded,
  startFromValues,
  type FoundQrl,
  type ReachableCode,
} from './reachable-code';

const CODE_WAIT_TIMEOUT = 10_000;

type ContainerCode = {
  $imports$: Map<string, Promise<void> | undefined>;
  $queues$: Map<string, Promise<void>>;
  $stalled$: Set<string>;
};

const imported = /*#__PURE__*/ registerSingleton(
  'importedCode',
  () => new WeakMap<object, ContainerCode>()
);

const importedBy = (container: object) => {
  let ofContainer = imported.get(container);
  if (!ofContainer) {
    imported.set(
      container,
      (ofContainer = { $imports$: new Map(), $queues$: new Map(), $stalled$: new Set() })
    );
  }
  return ofContainer;
};

const lastWaits = /*#__PURE__*/ registerSingleton(
  'codeWaits',
  () => new WeakMap<object, Promise<void>>()
);

const ignore = () => {};

const trackImport = (
  imports: Map<string, Promise<void> | undefined>,
  key: string,
  loading: Promise<unknown>
): Promise<void> => {
  const settle = () => {
    imports.set(key, undefined);
  };
  const inFlight = loading.then(settle, settle);
  imports.set(key, inFlight);
  return inFlight;
};

type CodeLoads = { $all$: Promise<void>; $endTurn$: (isReady: boolean) => void };

const loadChunks = (
  container: Container,
  code: ReachableCode,
  isDomUpdate?: boolean
): CodeLoads | undefined => {
  const element = (container as { element?: Element }).element;
  const loads: Promise<unknown>[] = [];
  const toPreload: string[] = [];
  const waitedFor: string[] = [];
  const live: string[] = [];
  const { $imports$: imports, $queues$: queues, $stalled$: stalled } = importedBy(container);
  const isGivenUpOn = (key: string) => isDomUpdate && stalled.has(key);
  const join = (key: string, inFlight: Promise<void> | undefined) => {
    if (isGivenUpOn(key)) {
      return;
    }
    const earlierRuns = isDomUpdate ? undefined : queues.get(key);
    inFlight && loads.push(inFlight);
    earlierRuns && loads.push(earlierRuns);
    if (inFlight || earlierRuns) {
      waitedFor.push(key);
    }
  };
  const load = (key: string, chunk: string, start: () => ValueOrPromise<unknown>) => {
    let inFlight = imports.get(key);
    if (!imports.has(key)) {
      toPreload.push(chunk);
      imports.set(key, undefined);
      try {
        const loading = start();
        if (isPromise(loading)) {
          inFlight = trackImport(imports, key, loading);
        }
      } catch {
        // ignore
      }
    }
    join(key, inFlight);
  };
  for (let i = 0; i < code.$logic$.length; i++) {
    const found: FoundQrl = code.$logic$[i];
    const qrl = found.$qrl$;
    if (!qrl) {
      load(found.$symbol$, found.$chunk$, () =>
        getPlatform().importSymbol(element, found.$chunk$, found.$symbol$)
      );
    } else if (!qrl.resolved && !isGivenUpOn(found.$symbol$)) {
      const resolving = qrl.resolve(container).then(ignore, ignore);
      loads.push(resolving);
      live.push(found.$symbol$);
      join(
        found.$symbol$,
        imports.get(found.$symbol$) || trackImport(imports, found.$symbol$, resolving)
      );
    }
  }
  for (let i = 0; element && i < code.$logicChunks$.length; i++) {
    const chunk = code.$logicChunks$[i];
    load(chunk, chunk, () =>
      importChunk(element, chunk).then((mod) => noteImportedModule(element, mod))
    );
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
      for (let i = 0; isReady && !isDomUpdate && i < waitedFor.length; i++) {
        leave(i);
      }
      const gaveUpOn = isReady ? [] : waitedFor.concat(live);
      for (let i = 0; i < gaveUpOn.length; i++) {
        stalled.add(gaveUpOn[i]);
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
  $chunks$?: string[];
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
    imports.get(qrl.$symbol$) || trackImport(imports, qrl.$symbol$, start.$own$);
  }
  return start;
};

const propValueOf = (value: unknown): unknown => {
  if (!hasBrand(value, Brand.WrappedSignal)) {
    return value;
  }
  try {
    return (value as { untrackedValue: unknown }).untrackedValue;
  } catch {
    return undefined;
  }
};

export const renderStartOf = (
  container: Container,
  host: HostElement,
  render: unknown,
  props: Props | null,
  isAfterRender = true
): CodeStart => {
  const captures = isQrl(render) ? render.$captures$ : null;
  const start: CodeStart = {
    $roots$: typeof captures === 'string' ? qrlCaptureRootIds(captures) : [],
    $qrls$: [],
  };
  const held: unknown[] = typeof captures === 'string' || !captures ? [] : captures.slice();
  const varProps = props && (props as any)[_VAR_PROPS];
  const propsObjects = varProps ? [varProps, (props as any)[_CONST_PROPS]] : [props];
  for (let i = 0; i < propsObjects.length; i++) {
    const values = propsObjects[i];
    if (values && typeof values === 'object') {
      const keys = Object.keys(values);
      for (let j = 0; j < keys.length; j++) {
        const field = Object.getOwnPropertyDescriptor(values, keys[j]);
        if (field && 'value' in field) {
          held.push(propValueOf(field.value));
        }
      }
    }
  }
  const seq = isAfterRender && container.getHostProp<unknown[]>(host, ELEMENT_SEQ);
  if (seq) {
    held.push(...seq);
  }
  const made = isAfterRender && computedsMadeBy.get(host);
  if (made) {
    computedsMadeBy.delete(host);
    held.push(...made);
  }
  startFromValues(
    isAfterRender ? held : held.filter((value) => !isQrl(value)),
    start.$roots$,
    start.$qrls$
  );
  return start;
};

export const whenCodeReady = <T>(
  container: Container,
  start: CodeStart,
  run: () => ValueOrPromise<T>,
  onStall: (error: Error) => ValueOrPromise<T> | void,
  isDomUpdate?: boolean
): ValueOrPromise<T | void> => {
  let codeLoads: CodeLoads | undefined;
  let searched: ReachableCode | undefined;
  try {
    const code = findReachableCode(container, start.$roots$, start.$qrls$, !isDomUpdate);
    if (start.$chunks$) {
      code.$logicChunks$.push(...start.$chunks$);
    }
    codeLoads = loadChunks(container, code, isDomUpdate);
    if (!isDomUpdate && code.$renderChunks$.length) {
      requestPreload(code.$renderChunks$, 1);
    }
    searched = code;
  } catch {
    // ignore
  }
  let loading: Promise<unknown> | undefined = codeLoads?.$all$;
  if (start.$loads$?.length || start.$own$) {
    loading = Promise.all([loading, start.$own$, ...(start.$loads$ || [])]);
  }
  if (!loading) {
    searched && markLoaded(container, searched, !isDomUpdate);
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
  if (qTest && !isDomUpdate) {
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
        searched && markLoaded(container, searched, !isDomUpdate);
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
