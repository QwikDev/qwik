// keep these imports above the rest to prevent circular dep issues
import { getPlatform, isServerPlatform } from '../platform/platform';
// ^^^ keep these imports above the rest to prevent circular dep issues

import { isBrowser, isDev, isServer } from '@qwik.dev/core/build';
import {
  getActiveInvokeContextOrNull,
  setActiveInvokeContext,
  type RuntimeInvokeContext,
} from '../../runtime/invoke-context';
import { assertDefined } from '../error/assert';
import { QError, qError } from '../error/error';
import { getQFuncs, QInstanceAttr } from '../utils/markers';
import { isPromise, maybeThen, promiseAll } from '../utils/promises';
import { qDev, qTest } from '../utils/qdev';
import { isFunction, isObject, type ValueOrPromise } from '../utils/types';
import type { QRLDev } from './qrl';
import { withCaptures } from './qrl-captures';
import { getActiveCollector, runWithCollector } from '../../reactive/tracking';
import { initLazyRefDev, initQrlClassDev, setupHmr } from './qrl-class-dev';
import { getSymbolHash, rememberQrlOfBody, recordQrlImportError } from './qrl-utils';
import type { QRL, QrlArgs, QrlReturn } from './qrl.public';
import { requestPreload as preload } from '../../preloader/bridge';
import type { RuntimeContainerContext } from '../../runtime/invoke-context';
import type { ContainerContext } from '../../runtime/container-context';
import { qwikSymbol } from '../singletons';

export type SyncQRLInternal = QRLInternal & { $chunk$: null };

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

  resolve(container?: RuntimeContainerContext, bindCaptures?: boolean): Promise<TYPE>;
  resolved: undefined | TYPE;

  getSymbol(): string;
  getHash(): string;
  getCaptured(): ValueOrPromise<Readonly<unknown[]> | null | undefined>;
  getFn(
    currentCtx?: RuntimeInvokeContext,
    /** If this returns false, the function execution will be skipped */
    beforeFn?: () => void | false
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
  readonly $container$?: RuntimeContainerContext | null;

  /** The shared lazy-loading reference */
  readonly $lazy$: LazyRef<TYPE>;
};

let reportedChunkFailures: WeakMap<RuntimeContainerContext, Set<string>> | undefined;
let getLazyRef: <TYPE>(
  chunk: string | null,
  symbol: string,
  symbolFn: null | (() => Promise<Record<string, TYPE>>),
  ref: ValueOrPromise<TYPE> | undefined,
  container: RuntimeContainerContext | undefined
) => LazyRef<TYPE> = (chunk, symbol, symbolFn, ref, container) => {
  return new LazyRef(chunk, symbol, symbolFn, ref, container);
};

const tagFailedImport = (error: unknown, symbol: string) => {
  // Browsers reject a failed download with a TypeError; a server import may reject with anything.
  if (
    error instanceof TypeError ||
    ((qTest ? isServerPlatform() : isServer) && (isObject(error) || isFunction(error)))
  ) {
    recordQrlImportError(error, symbol);
  }
};

/**
 * Shared lazy-loading reference that holds module loading metadata. Multiple QRLs pointing to the
 * same chunk+symbol can share a single LazyRef, differing only in their captured scope.
 */
export class LazyRef<TYPE = unknown> {
  $container$: RuntimeContainerContext | undefined;
  declare $hasMovedCaptures$?: boolean;
  // Don't allocate dev property immediately so that in prod we don't have this property
  declare dev?: QRLDev | null | undefined;
  // documenter fails on WeakRef
  declare qrls?: Set<any>;
  declare readonly $isSync$?: true;

  constructor(
    readonly $chunk$: string | null,
    readonly $symbol$: string,
    readonly $symbolFn$: undefined | null | (() => Promise<Record<string, TYPE>>),
    public $ref$?: null | ValueOrPromise<TYPE>,
    container?: RuntimeContainerContext | null
  ) {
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
      preload($chunk$, 0.8);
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
          tagFailedImport(err, this.$symbol$);
          const errorMessage = `qrl ${this.$symbol$} failed to load`;

          if (qTest ? isServerPlatform() : isServer) {
            console.error(errorMessage, err);
          } else if (qTest ? !isServerPlatform() : isBrowser) {
            const failureKey =
              this.$chunk$ === null ? `symbol:${this.$symbol$}` : `chunk:${this.$chunk$}`;
            const container = this.$container$;
            let containerFailures = container && reportedChunkFailures?.get(container);
            if (!containerFailures?.has(failureKey)) {
              if (container) {
                if (!containerFailures) {
                  containerFailures = new Set();
                  (reportedChunkFailures ||= new WeakMap()).set(container, containerFailures);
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

    if (isBrowser && this.$chunk$) {
      /** We will run the QRL, so its chunk is now highest priority */
      preload(this.$chunk$, 1);
    }

    const symbol = this.$symbol$;
    let importP: ValueOrPromise<TYPE>;
    try {
      importP = this.$symbolFn$
        ? this.$symbolFn$().then((module) => module[symbol] as TYPE)
        : (getPlatform().importSymbol(
            (this.$container$ as RuntimeContainerContext | null)?.element,
            this.$chunk$,
            symbol
          ) as ValueOrPromise<TYPE>);
    } catch (error) {
      tagFailedImport(error, symbol);
      throw error;
    }

    this.$setRef$(importP);

    return this.$ref$ as TYPE;
  }
}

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
  $container$?: RuntimeContainerContext | null;
  /** The one callable that stands for this QRL. */
  readonly $fn$: QRLInternal<TYPE>;

  constructor(
    readonly $lazy$: LazyRef<TYPE>,
    $captures$?: QrlCaptures,
    container?: RuntimeContainerContext | null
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
    // The QRL has to be callable, so a function carries the per-instance state.
    const qrlFn = async function (this: unknown, ...args: QrlArgs<TYPE>) {
      return qrlCallFn.call(qrlFn, this, ...args);
    } as QRLCallable<TYPE>;
    qrlFn[QRL_STATE] = this;
    Object.setPrototypeOf(qrlFn, QRL_FUNCTION_PROTO);
    this.$fn$ = qrlFn;

    // If it is plain value with deserialized or missing captures, resolve it immediately
    // Otherwise we keep using the async path so we can wait for qrls to load
    if ($lazy$.$ref$ != null && typeof this.$captures$ !== 'string' && !isPromise($lazy$.$ref$)) {
      this.resolved = bindResolved(this, withCaptures($lazy$.$ref$ as TYPE, this.$captures$));
    }
  }
}

/**
 * A resolved body is an ordinary function, so nothing on it says where it came from. Remembering
 * its QRL is what lets serialization write the symbol instead of refusing the closure.
 */
const bindResolved = <TYPE>(qrl: QRLClass<TYPE>, resolved: TYPE): TYPE => {
  if (typeof resolved === 'function') {
    rememberQrlOfBody(resolved as object, qrl.$fn$);
  }
  return resolved;
};

const qrlCallFn = function <TYPE>(
  this: QRLClass<TYPE> | QRLCallable<TYPE>,
  withThis: unknown,
  ...args: QrlArgs<TYPE>
): ValueOrPromise<QrlReturn<TYPE>> {
  const qrl = getInstance<TYPE>(this);
  if (qrl.resolved) {
    return (qrl.resolved as any).apply(withThis, args);
  }

  // Not resolved yet: we'll return a promise

  // grab the context while we are sync
  const ctx = getActiveInvokeContextOrNull();
  const collector = getActiveCollector();

  return qrlResolve
    .call(qrl)
    .then(
      () =>
        runWithCollector(
          collector,
          invokeQrlApply,
          withThis,
          ctx,
          qrl.resolved as any,
          args
        ) as QrlReturn<TYPE>
    );
};

const qrlWithCaptures = function <TYPE>(
  this: QRLClass<TYPE> | QRLCallable<TYPE>,
  captures: QrlCaptures
): QRLInternal<TYPE> {
  const qrl = getInstance<TYPE>(this);
  return new QRLClass<TYPE>(qrl.$lazy$, captures!, qrl.$captures$ ? qrl.$container$ : undefined)
    .$fn$;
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
  if (typeof qrl.$captures$ !== 'string' && !isPromise(ref)) {
    qrl.resolved = bindResolved(qrl, withCaptures(ref as TYPE, qrl.$captures$));
  } else {
    qrl.resolved = undefined;
  }
};

const qrlResolve = async function <TYPE>(
  this: QRLClass<TYPE> | QRLCallable<TYPE>,
  container?: RuntimeContainerContext,
  bindCaptures = true
): Promise<TYPE> {
  const qrl = getInstance<TYPE>(this);
  if (qrl.resolved !== undefined) {
    return qrl.resolved;
  }
  const lazy = qrl.$lazy$;

  // Capture context while still sync
  const start = now();
  const ctx = getActiveInvokeContextOrNull();

  // Load raw value via LazyRef - may be sync (e.g. sync QRLs) or async
  const rawOrPromise = lazy.$load$();
  const capturesOrPromise = restoreQrlCaptures(qrl, container);
  const maybePromise = maybeThen(
    promiseAll([rawOrPromise, capturesOrPromise] as const),
    ([raw, captures]) => {
      if (!bindCaptures) {
        return raw as TYPE;
      }
      return (qrl.resolved = bindResolved(qrl, withCaptures(raw as TYPE, captures)));
    }
  );

  if (isPromise(rawOrPromise)) {
    // We're importing; emit symbol usage event
    const symbol = lazy.$symbol$;
    emitUsedSymbol(symbol, ctx?.container?.element, start);
  }

  return bindCaptures ? maybeThen(maybePromise, () => qrl.resolved!) : maybePromise;
};

const qrlGetSymbol = function <TYPE>(this: QRLClass<TYPE> | QRLCallable<TYPE>): string {
  return getInstance<TYPE>(this).$lazy$.$symbol$;
};

const qrlGetHash = function <TYPE>(this: QRLClass<TYPE> | QRLCallable<TYPE>): string {
  return getInstance<TYPE>(this).$lazy$.$hash$;
};

const qrlGetCaptured = function <TYPE>(
  this: QRLClass<TYPE> | QRLCallable<TYPE>
): ValueOrPromise<Readonly<unknown[]> | null | undefined> {
  const qrl = getInstance<TYPE>(this);
  return restoreQrlCaptures(qrl);
};

const qrlGetFn = function <TYPE>(
  this: QRLClass<TYPE> | QRLCallable<TYPE>,
  currentCtx?: RuntimeInvokeContext,
  beforeFn?: () => void | false
): TYPE extends (...args: any) => any
  ? (...args: Parameters<TYPE>) => ValueOrPromise<ReturnType<TYPE> | undefined>
  : // unknown instead of never so we allow assigning function QRLs to any
    unknown {
  const qrl = getInstance<TYPE>(this);
  const bound = (...args: QrlArgs<TYPE>): unknown => {
    if (!qrl.resolved) {
      return qrlResolve.call(qrl).then((fn) => {
        if (qDev && !isFunction(fn)) {
          throw qError(QError.qrlIsNotFunction);
        }
        return bound(...args);
      });
    }
    if (beforeFn && beforeFn() === false) {
      return undefined;
    }
    return invokeQrlApply(undefined, currentCtx ?? null, qrl.resolved as any, args);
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
    set(this: QRLCallable<any>, value: RuntimeContainerContext | null | undefined) {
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

export { _captures, _capturesObj, setCaptures, withCaptures } from './qrl-captures';

const getQrlContainer = (qrl: QRLClass<unknown>, container?: RuntimeContainerContext | null) => {
  if (qrl.$container$) {
    return qrl.$container$;
  }
  if (container) {
    return (qrl.$container$ = container);
  }
  return undefined;
};

const restoreQrlCaptures = (
  qrl: QRLClass<unknown>,
  container?: RuntimeContainerContext | null
): ValueOrPromise<Readonly<unknown[]> | null | undefined> => {
  const captures = qrl.$captures$;
  if (typeof captures !== 'string') {
    return captures;
  }

  const resolvedContainer = getQrlContainer(qrl, container);
  if (!resolvedContainer) {
    throw qError(QError.qrlMissingContainer);
  }

  return (resolvedContainer as ContainerContext).restoreCaptures(captures).then((refs) => {
    qrl.$captures$ = refs;
    return refs;
  });
};

function invokeQrlApply<T>(
  thisArg: unknown,
  context: RuntimeInvokeContext | null,
  fn: (...args: any[]) => T,
  args: any[]
): T {
  const previous = getActiveInvokeContextOrNull();
  setActiveInvokeContext(context);
  try {
    return fn.apply(thisArg, args);
  } finally {
    setActiveInvokeContext(previous);
  }
}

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
/** A `sync$` function: the container's table holds it under a key, so there is no chunk to load. */
export class SyncLazyRef<TYPE = unknown> extends LazyRef<TYPE> {
  readonly $isSync$ = true;

  constructor(
    key: string,
    ref?: null | ValueOrPromise<TYPE>,
    container?: RuntimeContainerContext | null
  ) {
    super(null, key, null, ref);
    this.$container$ = container ?? undefined;
  }

  $load$(): ValueOrPromise<TYPE> {
    if (this.$ref$ != null) {
      return this.$ref$;
    }
    isDev && assertDefined(this.$container$, 'Sync QRL must have container element');
    const element = (this.$container$ as ContainerContext).element;
    const doc = element.ownerDocument || document;
    const qFuncs = getQFuncs(doc, element.getAttribute(QInstanceAttr)!);
    return (this.$ref$ = qFuncs[this.$symbol$] as TYPE);
  }
}

export const createSyncQRL = <TYPE>(
  key: string,
  fn?: null | TYPE,
  container?: RuntimeContainerContext
): QRLInternal<TYPE> =>
  new QRLClass<TYPE>(new SyncLazyRef<TYPE>(key, fn, container), undefined, container).$fn$;

export const createQRL = <TYPE>(
  chunk: string | null,
  symbol: string,
  symbolRef?: null | ValueOrPromise<TYPE>,
  symbolFn?: null | (() => Promise<Record<string, TYPE>>),
  captures?: QrlCaptures,
  container?: RuntimeContainerContext
): QRLInternal<TYPE> => {
  const lazy = getLazyRef<TYPE>(chunk, symbol, symbolFn!, symbolRef!, container);
  return new QRLClass<TYPE>(lazy, captures!, container).$fn$;
};

const EMITTED = /*#__PURE__*/ new Set();

const emitUsedSymbol = (symbol: string, element: Element | undefined, reqTime: number) => {
  if (!EMITTED.has(symbol)) {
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
