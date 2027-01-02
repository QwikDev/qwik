// keep these imports above the rest to prevent circular dep issues
import { getPlatform, isServerPlatform } from '../platform/platform';
// ^^^ keep these imports above the rest to prevent circular dep issues

import { isBrowser, isDev, isServer } from '@qwik.dev/core/build';
import { invokeApply, tryGetInvokeContext, type InvokeContext } from '../../use/use-core';
import { assertDefined } from '../error/assert';
import { codeToText, QError, qError } from '../error/error';
import { registerSingleton, qwikSymbol } from '../singletons';
import { logError } from '../utils/log';
import { getQFuncs } from '../utils/markers';
import { isPromise, maybeThen } from '../utils/promises';
import { qDev, qTest } from '../utils/qdev';
import { isFunction, type ValueOrPromise } from '../utils/types';
import { requestPreload } from '../../preloader/bridge';
import type { QRLDev } from './qrl';
import { initLazyRefDev, initQrlClassDev, setupHmr } from './qrl-class-dev';
import { getSymbolHash, SYNC_QRL } from './qrl-utils';
import type { QRL, QrlArgs, QrlReturn } from './qrl.public';
import { DomContainer } from '../../client/dom-container';
import { loadingHolder } from '../serdes/inflate';
import { walkCheck } from '../serdes/loading-holder';
import { waitForReachablePreloads } from './reachable-preloads';
import type { Container } from '../types';
import { ElementVNode } from '../vnode/element-vnode';

interface SyncQRLSymbol {
  $symbol$: typeof SYNC_QRL;
}

export type SyncQRLInternal = QRLInternal & SyncQRLSymbol;

// Share import errors across core copies without mutating potentially frozen rejection values.
const failedImportSymbols = registerSingleton(
  'qrlImportSymbols',
  () => new WeakMap<object, string>()
);

const tagImportError = (err: unknown, symbol: string): never => {
  if (err instanceof TypeError) {
    failedImportSymbols.set(err, symbol);
  }
  throw err;
};

/** @internal Whether `err` came from a failed QRL import rather than from running user code. */
export const isQrlImportError = (err: unknown): boolean => failedImportSymbols.has(err as object);

export const getFailedImportSymbol = (err: unknown): string | undefined =>
  failedImportSymbols.get(err as object);

/** Starts the download early. A failure is reported when the QRL runs. */
export const resolveQrlAhead = (qrl: QRL<any>): void => {
  (qrl as QRLInternal).$resolveCode$().catch(() => {});
};

const PRELOAD_WAIT_LIMIT_MS = 10_000;

export type QrlCaptures = Readonly<unknown[]> | string | null;

/** @internal */
export type QRLInternal<TYPE = unknown> = QRL<TYPE> & QRLInternalMethods<TYPE>;

export type QRLInternalMethods<TYPE> = {
  readonly $chunk$: string | null;
  readonly $symbol$: string;
  readonly $hash$: string;

  /** Captures are stored lazily after deserialization. */
  readonly $captures$?: QrlCaptures;
  readonly $hasMovedCaptures$?: boolean;
  dev?: QRLDev | null;

  resolve(container?: Container): Promise<TYPE>;
  $resolveCode$(container?: Container): Promise<TYPE>;
  resolved: undefined | TYPE;

  getSymbol(): string;
  getHash(): string;
  getCaptured(): unknown[] | null;
  getFn(
    currentCtx?: InvokeContext,
    /** If this returns false, the function execution will be skipped */
    beforeFn?: () => void | false,
    waitsForReachablePreloads?: boolean
  ): TYPE extends (...args: any) => any
    ? (...args: Parameters<TYPE>) => ValueOrPromise<ReturnType<TYPE> | undefined>
    : // unknown instead of never so we allow assigning function QRLs to any
      unknown;

  $callFn$(withThis: unknown, ...args: QrlArgs<TYPE>): ValueOrPromise<QrlReturn<TYPE>>;
  $setDev$(dev: QRLDev | null): void;

  /**
   * "with captures" - Get a new QRL for these captures, reusing the lazy ref. It's an internal
   * method but we need to have a stable name because it gets called in user code by the optimizer,
   * after the $name$ props are mangled
   */
  w(captures: QrlCaptures): QRLInternal<TYPE>;

  /** Mark that the handler receives captures moved to its element. */
  m(): QRLInternal<TYPE>;

  /**
   * "set ref" - Set the ref of the QRL. It's an internal method but we need to have a stable name
   * because it gets called in user code by the optimizer, after the $name$ props are mangled
   */
  s(ref: ValueOrPromise<TYPE>): void;

  /**
   * Needed for deserialization and importing. We don't always have the container while creating
   * qrls in async sections of code
   */
  readonly $container$?: Container | null;

  /** The shared lazy-loading reference */
  readonly $lazy$: LazyRef<TYPE>;
};

const reportedChunkFailures = /*#__PURE__*/ registerSingleton(
  'reportedChunkFailures',
  () => new WeakMap<Container, Set<string>>()
);

let getLazyRef: <TYPE>(
  chunk: string | null,
  symbol: string,
  symbolFn: null | (() => Promise<Record<string, TYPE>>),
  ref: ValueOrPromise<TYPE> | undefined,
  container: Container | undefined
) => LazyRef<TYPE> = (chunk, symbol, symbolFn, ref, container) => {
  return new LazyRef(chunk, symbol, symbolFn, ref, container);
};

/**
 * Shared lazy-loading reference that holds module loading metadata. Multiple QRLs pointing to the
 * same chunk+symbol can share a single LazyRef, differing only in their captured scope.
 */
export class LazyRef<TYPE = unknown> {
  $container$: Container | undefined;
  declare $hasMovedCaptures$?: boolean;
  // Don't allocate dev property immediately so that in prod we don't have this property
  declare dev?: QRLDev | null | undefined;
  // documenter fails on WeakRef
  declare qrls?: Set<any>;

  declare readonly $chunk$: string | null;
  declare readonly $symbol$: string;
  declare readonly $symbolFn$: undefined | null | (() => Promise<Record<string, TYPE>>);
  declare $ref$?: null | ValueOrPromise<TYPE>;

  constructor(
    $chunk$: string | null,
    $symbol$: string,
    $symbolFn$: undefined | null | (() => Promise<Record<string, TYPE>>),
    $ref$?: null | ValueOrPromise<TYPE>,
    container?: Container | null
  ) {
    this.$chunk$ = $chunk$;
    this.$symbol$ = $symbol$;
    this.$symbolFn$ = $symbolFn$;
    this.$ref$ = $ref$;
    if ($ref$) {
      this.$setRef$($ref$);
    }
    if (container && !$ref$ && typeof $chunk$ === 'string' && !$symbolFn$) {
      // We only store the container if we're going to import the chunk
      // Note that this container is not necessarily the same one as from the captures
      this.$container$ = container;
    }
    qDev && initLazyRefDev(this);

    /** Preload the chunk at a lower priority when we create the QRL. */
    if (isBrowser && $chunk$) {
      requestPreload($chunk$, 0.8);
    }
  }

  /** We don't read hash very often so let's not allocate a string for every QRL */
  get $hash$(): string {
    return getSymbolHash(this.$symbol$);
  }

  $setRef$(ref: ValueOrPromise<TYPE>) {
    this.$ref$ = ref;
    if (isPromise(ref)) {
      ref.then(
        (r) => (this.$ref$ = r),
        (err) => {
          const errorMessage = `qrl ${this.$symbol$} failed to load`;

          if (qTest ? isServerPlatform() : isServer) {
            console.error(errorMessage, err);
          } else if (qTest ? !isServerPlatform() : isBrowser) {
            const failureKey =
              this.$chunk$ === null ? `symbol:${this.$symbol$}` : `chunk:${this.$chunk$}`;
            const container = this.$container$;
            let containerFailures = container && reportedChunkFailures.get(container);
            if (!containerFailures?.has(failureKey)) {
              if (container) {
                if (!containerFailures) {
                  containerFailures = new Set();
                  reportedChunkFailures.set(container, containerFailures);
                }
                containerFailures.add(failureKey);
              }
              console.error(errorMessage, err);
            }
          }

          // We shouldn't cache rejections, we can try again later
          this.$ref$ = null;
        }
      );
    }
  }

  /** Load the raw module export without capture binding. */
  $load$(): ValueOrPromise<TYPE> {
    if (this.$ref$ != null) {
      return this.$ref$;
    }

    if (this.$chunk$ === '') {
      // Sync QRL
      isDev && assertDefined(this.$container$, 'Sync QRL must have container element');
      const hash = (this.$container$ as DomContainer).$instanceHash$;
      const doc = (this.$container$ as DomContainer).element?.ownerDocument || document;
      const qFuncs = getQFuncs(doc, hash);
      return (this.$ref$ = qFuncs[Number(this.$symbol$)] as TYPE);
    }

    if (isBrowser && this.$chunk$) {
      /** We will run the QRL, so its chunk is now highest priority */
      requestPreload(this.$chunk$, 1);
    }

    const symbol = this.$symbol$;
    let importP: ValueOrPromise<TYPE> = this.$symbolFn$
      ? this.$symbolFn$().then((module) => module[symbol] as TYPE)
      : (getPlatform().importSymbol(
          (this.$container$ as DomContainer | null)?.element,
          this.$chunk$,
          symbol
        ) as ValueOrPromise<TYPE>);
    if (isPromise(importP)) {
      importP = importP.then(undefined, (err) => tagImportError(err, symbol));
    }

    this.$setRef$(importP);

    return this.$ref$ as TYPE;
  }
}

qDev &&
  isBrowser &&
  import.meta.hot &&
  setupHmr(LazyRef, (fn) => {
    getLazyRef = fn;
  });

const QRL_STATE: unique symbol = /*#__PURE__*/ qwikSymbol('qrl-state');

type QRLCallable<TYPE = unknown> = QRLInternal<TYPE> & {
  [QRL_STATE]: QRLClass<TYPE>;
};

/**
 * QRL methods may run with `this` set either to the callable wrapper or directly to the backing
 * state object. This helper normalizes both cases to the shared backing state.
 */
const getInstance = <TYPE>(instance: any): QRLClass<TYPE> => {
  return (instance?.[QRL_STATE] as QRLClass<TYPE> | undefined) ?? instance;
};

/**
 * QRL state lives in a plain object. The callable wrapper stores that state under a symbol and uses
 * a shared prototype derived from Function.prototype for methods/getters. This keeps QRLs callable
 * without using a unique state object as each function's prototype.
 */
export class QRLClass<TYPE> {
  resolved: undefined | TYPE = undefined;
  // This is defined or undefined for the lifetime of the QRL, so we set it lazily
  $captures$?: QrlCaptures;
  $container$?: Container | null;

  constructor(
    readonly $lazy$: LazyRef<TYPE>,
    $captures$?: QrlCaptures,
    container?: Container | null
  ) {
    if (qDev) {
      initQrlClassDev($lazy$, $captures$, this);
    }
    if ($captures$) {
      this.$captures$ = $captures$;
      if (typeof $captures$ === 'string') {
        // We cannot rely on the container of the lazy ref, it may be missing or different
        this.$container$ = container;
      }
    }

    // If it is plain value with deserialized or missing captures, resolve it immediately
    // Otherwise we keep using the async path so we can wait for qrls to load
    if (
      $lazy$.$ref$ != null &&
      (!this.$captures$ || typeof this.$captures$ !== 'string') &&
      !isPromise($lazy$.$ref$)
    ) {
      this.resolved = bindCaptures(this, $lazy$.$ref$ as TYPE);
    }
  }
}

const qrlCallFn = function <TYPE>(
  this: QRLClass<TYPE> | QRLCallable<TYPE>,
  withThis: unknown,
  ...args: QrlArgs<TYPE>
): ValueOrPromise<QrlReturn<TYPE>> {
  const qrl = getInstance<TYPE>(this);
  const preloads = qrl.resolved && waitForPreloadsReachableFrom(qrl, args);
  if (qrl.resolved && !preloads) {
    return (qrl.resolved as any).apply(withThis, args);
  }
  const ctx = tryGetInvokeContext();
  const run = () => invokeApply.call(withThis, ctx, qrl.resolved as any, args);
  return preloads
    ? preloads.then(run)
    : qrlResolveCode
        .call(qrl, ctx?.$container$)
        .then(() => maybeThen(waitForPreloadsReachableFrom(qrl, args), run));
};

const qrlWithCaptures = function <TYPE>(
  this: QRLClass<TYPE> | QRLCallable<TYPE>,
  captures: QrlCaptures
): QRLInternal<TYPE> {
  const qrl = getInstance<TYPE>(this);
  const newQrl = new QRLClass<TYPE>(
    qrl.$lazy$,
    captures!,
    qrl.$captures$ ? qrl.$container$ : undefined
  );
  return makeQrlFn(newQrl);
};

const qrlWithMovedCaptures = function <TYPE>(this: QRLCallable<TYPE>): QRLInternal<TYPE> {
  this[QRL_STATE].$lazy$.$hasMovedCaptures$ = true;
  return this;
};

const qrlSetRef = function <TYPE>(
  this: QRLClass<TYPE> | QRLCallable<TYPE>,
  ref: ValueOrPromise<TYPE>
) {
  const qrl = getInstance<TYPE>(this);
  qrl.$lazy$.$setRef$(ref);
  qrl.resolved = bindCaptures(qrl, ref as TYPE);
};

const qrlResolveCode = async function <TYPE>(
  this: QRLClass<TYPE> | QRLCallable<TYPE>,
  container?: Container
): Promise<TYPE> {
  const qrl = getInstance<TYPE>(this);
  return maybeThen($resolve$(qrl, container), () => qrl.resolved!);
};

const qrlResolve = async function <TYPE>(
  this: QRLClass<TYPE> | QRLCallable<TYPE>,
  container?: Container
): Promise<TYPE> {
  const qrl = getInstance<TYPE>(this);
  return maybeThen($resolve$(qrl, container), () =>
    maybeThen(waitForPreloadsReachableFrom(qrl), () => qrl.resolved!)
  );
};

const qrlGetSymbol = function <TYPE>(this: QRLClass<TYPE> | QRLCallable<TYPE>): string {
  return getInstance<TYPE>(this).$lazy$.$symbol$;
};

const qrlGetHash = function <TYPE>(this: QRLClass<TYPE> | QRLCallable<TYPE>): string {
  return getInstance<TYPE>(this).$lazy$.$hash$;
};

const qrlGetCaptured = function <TYPE>(this: QRLClass<TYPE> | QRLCallable<TYPE>): unknown[] | null {
  const qrl = getInstance<TYPE>(this);
  ensureQrlCaptures(qrl);
  return qrl.$captures$ as unknown[] | null;
};

const qrlGetFn = function <TYPE>(
  this: QRLClass<TYPE> | QRLCallable<TYPE>,
  currentCtx?: InvokeContext,
  beforeFn?: () => void | false,
  waitsForReachablePreloads?: boolean
): TYPE extends (...args: any) => any
  ? (...args: Parameters<TYPE>) => ValueOrPromise<ReturnType<TYPE> | undefined>
  : // unknown instead of never so we allow assigning function QRLs to any
    unknown {
  const qrl = getInstance<TYPE>(this);
  const runResolved = (args: QrlArgs<TYPE>): unknown => {
    if (beforeFn && beforeFn() === false) {
      return undefined;
    }
    return invokeApply(currentCtx, qrl.resolved as any, args);
  };
  const bound = (...args: QrlArgs<TYPE>): unknown => {
    if (!qrl.resolved) {
      return qrlResolveCode.call(qrl).then((fn) => {
        if (qDev && !isFunction(fn)) {
          throw qError(QError.qrlIsNotFunction);
        }
        return bound(...args);
      });
    }
    const preloads = waitsForReachablePreloads && waitForPreloadsReachableFrom(qrl);
    if (preloads) {
      return preloads.then(() => runResolved(args));
    }
    return runResolved(args);
  };
  return bound as any;
};

const QRL_FUNCTION_PROTO: QRLInternalMethods<any> = Object.create(Function.prototype, {
  resolved: {
    get(this: QRLCallable<any>) {
      return this[QRL_STATE].resolved;
    },
    set(this: QRLCallable<any>, value: unknown) {
      this[QRL_STATE].resolved = value;
    },
  },
  $captures$: {
    get(this: QRLCallable<any>) {
      return this[QRL_STATE].$captures$;
    },
    set(this: QRLCallable<any>, value: QrlCaptures | undefined) {
      this[QRL_STATE].$captures$ = value;
    },
  },
  $hasMovedCaptures$: {
    get(this: QRLCallable<any>) {
      return this[QRL_STATE].$lazy$.$hasMovedCaptures$;
    },
  },
  $container$: {
    get(this: QRLCallable<any>) {
      return this[QRL_STATE].$container$;
    },
    set(this: QRLCallable<any>, value: Container | null | undefined) {
      this[QRL_STATE].$container$ = value;
    },
  },
  $lazy$: {
    get(this: QRLCallable<any>) {
      return this[QRL_STATE].$lazy$;
    },
  },
  $chunk$: {
    get(this: QRLCallable<any>) {
      return this[QRL_STATE].$lazy$.$chunk$;
    },
  },
  $symbol$: {
    get(this: QRLCallable<any>) {
      return this[QRL_STATE].$lazy$.$symbol$;
    },
  },
  $hash$: {
    get(this: QRLCallable<any>) {
      return this[QRL_STATE].$lazy$.$hash$;
    },
  },
  dev: {
    get(this: QRLCallable<any>) {
      return this[QRL_STATE].$lazy$.dev;
    },
  },
  ...(qDev
    ? {
        $setDev$: {
          value(this: QRLCallable<any>, dev: QRLDev | null) {
            this[QRL_STATE].$lazy$.dev = dev;
          },
        },
      }
    : undefined),
  $callFn$: {
    value: qrlCallFn,
  },
  w: {
    value: qrlWithCaptures,
  },
  m: {
    value: qrlWithMovedCaptures,
  },
  s: {
    value: qrlSetRef,
  },
  resolve: {
    value: qrlResolve,
  },
  $resolveCode$: {
    value: qrlResolveCode,
  },
  getSymbol: {
    value: qrlGetSymbol,
  },
  getHash: {
    value: qrlGetHash,
  },
  getCaptured: {
    value: qrlGetCaptured,
  },
  getFn: {
    value: qrlGetFn,
  },
});

/**
 * Holder for the current captured scope during QRL invocation. This is used to provide the lexical
 * scope for QRL functions. It is used one time per invocation, synchronously, so it is safe to
 * store it in one place.
 *
 * It is an object (instead of a `let` binding) registered as a singleton, so that duplicated Qwik
 * modules (e.g. an externalized library and the app both bundling core) share the same holder.
 * Generated segment code reads captures as `_capturesObj._[N]`.
 *
 * @internal
 */
export const _capturesObj = /*#__PURE__*/ registerSingleton<{ _: Readonly<unknown[]> | null }>(
  'qrlCaptures',
  () => ({ _: null })
);
/**
 * Legacy binding for libraries built before `_capturesObj`; their segments read `_captures[N]` from
 * their own copy of core, so this live binding is kept in sync.
 *
 * @deprecated Use `_capturesObj._` instead.
 * @internal
 */
export let _captures: Readonly<unknown[]> | null = null;
export const setCaptures = (captures: Readonly<unknown[]> | null) => {
  _captures = _capturesObj._ = captures;
};

export const deserializeCaptureDeltas = (
  container: Container,
  deltaString: string,
  startIndex = 0,
  previousRootId?: number
) => {
  const refs = [];
  let previous = previousRootId;
  let start = startIndex;
  for (let i = startIndex; i <= deltaString.length; i++) {
    if (i === deltaString.length || deltaString.charCodeAt(i) === 32) {
      if (i > start) {
        const delta = Number(deltaString.slice(start, i));
        previous = previous === undefined ? delta : previous + delta;
        refs.push(container.$getObjectById$(previous));
      }
      start = i + 1;
    }
  }
  return refs;
};

const deserializeQrlCaptureDeltas = (container: Container, qrlString: string) => {
  const firstHash = qrlString.indexOf('#');
  if (firstHash === -1) {
    return deserializeCaptureDeltas(container, qrlString);
  }

  const secondHash = qrlString.indexOf('#', firstHash + 1);
  const previousRootId =
    Number(qrlString.slice(0, firstHash)) + Number(qrlString.slice(firstHash + 1, secondHash));
  return deserializeCaptureDeltas(container, qrlString, secondHash + 1, previousRootId);
};

/** Puts the qrl captures into `_capturesObj` */
const ensureQrlCaptures = (qrl: QRLClass<unknown>) => {
  // We read the captures once, synchronously, so no need to keep previous
  const serializedCaptures = qrl.$captures$;
  const container = qrl.$container$;
  if (typeof serializedCaptures === 'string') {
    if (!container) {
      throw qError(QError.qrlMissingContainer);
    }
    const captures = (qrl.$captures$ = deserializeQrlCaptureDeltas(container, serializedCaptures));
    setCaptures(captures);
  } else {
    setCaptures(serializedCaptures || null);
  }
};

const findPreloadsReachableFrom = (
  qrl: QRLClass<unknown>,
  args?: readonly unknown[]
): Promise<unknown> | undefined => {
  if (
    !loadingHolder.inFlight ||
    qrl.$lazy$.$chunk$ === '' ||
    (qTest ? isServerPlatform() : isServer)
  ) {
    if (qTest && walkCheck.onLook && !isServerPlatform()) {
      const captures = qrl.$captures$;
      waitForReachablePreloads(typeof captures === 'string' ? null : captures, args, true);
    }
    return;
  }
  if (typeof qrl.$captures$ === 'string' && qrl.$container$) {
    ensureQrlCaptures(qrl);
  }
  const captures = qrl.$captures$;
  return waitForReachablePreloads(typeof captures === 'string' ? null : captures, args);
};

const waitForPreloadsReachableFrom = (
  qrl: QRLClass<unknown>,
  args?: readonly unknown[]
): Promise<unknown> | undefined => {
  const preloads = findPreloadsReachableFrom(qrl, args);
  if (!preloads) {
    return;
  }
  return new Promise<void>((resolve, reject) => {
    const fail = (cause?: unknown) => {
      clearTimeout(timer);
      const error = logError(codeToText(QError.codeNotPreloaded));
      if (cause !== undefined) {
        (error as Error & { cause?: unknown }).cause = cause;
      }
      failedImportSymbols.set(error, getFailedImportSymbol(cause) ?? qrl.$lazy$.$symbol$);
      reject(error);
    };
    const timer = setTimeout(fail, PRELOAD_WAIT_LIMIT_MS);
    const checkAgain = () => {
      const next = findPreloadsReachableFrom(qrl, args);
      if (next) {
        next.then(checkAgain, fail);
      } else {
        clearTimeout(timer);
        resolve();
      }
    };
    preloads.then(checkAgain, fail);
  });
};

// Wrap functions to provide their lexical scope
const bindCaptures = <TYPE>(qrl: QRLClass<unknown>, ref: TYPE): TYPE => {
  if (typeof ref !== 'function' || !qrl.$captures$) {
    return ref;
  }
  return function boundCaptures(this: unknown, ...args: QrlArgs<TYPE>) {
    ensureQrlCaptures(qrl);
    return ref.apply(this, args);
  } as TYPE;
};

const $resolve$ = <TYPE>(
  qrl: QRLClass<TYPE>,
  container?: Container | null
): ValueOrPromise<void> => {
  const lazy = qrl.$lazy$;

  const shouldDeserialize = typeof qrl.$captures$ === 'string';
  if (shouldDeserialize && !qrl.$container$) {
    if (container) {
      qrl.$container$ = container;
    } else {
      qrl.$container$ = tryGetInvokeContext()?.$container$ as Container;
    }
  }

  if (qrl.resolved) {
    return;
  }

  // Decode captures first: a throw after the import starts leaves its rejection unhandled
  if (shouldDeserialize && qrl.$container$) {
    ensureQrlCaptures(qrl);
  }

  // Capture context while still sync
  const start = now();
  const ctx = tryGetInvokeContext();

  // Load raw value via LazyRef - may be sync (e.g. sync QRLs) or async
  const rawOrPromise = lazy.$load$();

  const maybePromise = maybeThen(rawOrPromise, (raw) => {
    qrl.resolved = bindCaptures(qrl, raw);
  });

  if (maybePromise) {
    // We're importing; emit symbol usage event
    const symbol = lazy.$symbol$;
    emitUsedSymbol(
      symbol,
      ctx?.$hostElement$ instanceof ElementVNode ? ctx?.$hostElement$.node : undefined,
      start
    );
  }

  return maybePromise;
};

/**
 * Creates a QRL instance to represent a lazily loaded value. Normally this is a function, but it
 * can be any value.
 *
 * When the value is a function, calling the returned qrl will load the underlying code when
 * invoked, and call it with the captured scope. This always returns a promise since the code may
 * not be loaded yet.
 *
 * To get the underlying function without invoking it, await `qrl.resolve()` and then `qrl.resolved`
 * holds the loaded function, wrapped with the captured scope.
 *
 * @internal
 */
export const createQRL = <TYPE>(
  chunk: string | null,
  symbol: string,
  symbolRef?: null | ValueOrPromise<TYPE>,
  symbolFn?: null | (() => Promise<Record<string, TYPE>>),
  captures?: QrlCaptures,
  container?: Container
): QRLInternal<TYPE> => {
  const lazy = getLazyRef<TYPE>(chunk, symbol, symbolFn!, symbolRef!, container);
  const qrl = new QRLClass<TYPE>(lazy, captures!, container);

  return makeQrlFn(qrl);
};

const makeQrlFn = <TYPE>(qrl: QRLClass<TYPE>): QRLInternal<TYPE> => {
  // The QRL has to be callable, so we create a function and attach the per-instance state to it.
  const qrlFn = async function (this: unknown, ...args: QrlArgs<TYPE>) {
    return qrlCallFn.call(qrlFn as QRLCallable<TYPE>, this, ...args);
  } as QRLCallable<TYPE>;
  qrlFn[QRL_STATE] = qrl;
  Object.setPrototypeOf(qrlFn, QRL_FUNCTION_PROTO);
  return qrlFn;
};

const EMITTED = /*#__PURE__*/ new Set();

export const emitUsedSymbol = (symbol: string, element: Element | undefined, reqTime: number) => {
  // On the server the names come from requests and would pile up
  if (!isServerPlatform() && !EMITTED.has(symbol)) {
    EMITTED.add(symbol);
    emitEvent('qsymbol', {
      symbol,
      element,
      reqTime,
    });
  }
};

export const emitEvent = <T extends CustomEvent = any>(eventName: string, detail: T['detail']) => {
  if (!qTest && !isServerPlatform() && typeof document === 'object') {
    document.dispatchEvent(
      new CustomEvent(eventName, {
        bubbles: false,
        detail,
      }) as T
    );
  }
};

const now = () => {
  if (qTest || isServerPlatform()) {
    return 0;
  }
  if (typeof performance === 'object') {
    return performance.now();
  }
  return 0;
};
