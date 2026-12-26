import type { PendingView } from '../../client/pending-view';
import { pad, qwikDebugToString } from '../../debug';
import { qTest } from '../../shared/utils/qdev';
import { assertTrue } from '../../shared/error/assert';
import { activeView, tryGetInvokeContext, untrack } from '../../use/use-core';
import { isObject, isSerializableObject } from '../../shared/utils/types';
import type { Container } from '../../shared/types';
import { isSameContainer } from '../../shared/utils/container';
import { addEffect, getEffectSerializationContainer, moveEffects, scheduleEffects } from '../utils';
import {
  STORE_ALL_PROPS,
  STORE_HANDLER,
  STORE_TARGET,
  StoreFlags,
  type EffectSubscription,
  type StoreTarget,
} from '../types';
import type { PropsProxy, PropsProxyHandler } from '../../shared/jsx/props-proxy';
import { isDev, isServer } from '@qwik.dev/core/build';
import { isServerPlatform } from '../../shared/platform/platform';
import { Brand, brandClass } from '../../shared/utils/brand';

const DEBUG = false;

// eslint-disable-next-line no-console
const log = (...args: any[]) => console.log('STORE', ...args.map(qwikDebugToString));

/** @internal */
export const getStoreHandler = (value: StoreTarget): StoreHandler | null => {
  return value[STORE_HANDLER] as StoreHandler | null;
};

/** @internal */
export const getStoreTarget = <T extends StoreTarget>(value: T): T | null => {
  try {
    return value?.[STORE_TARGET] || null;
  } catch {
    return null;
  }
};

/**
 * Force a store to recompute and schedule effects.
 *
 * @public
 */
export const forceStoreEffects = (value: StoreTarget, prop: keyof StoreTarget): void => {
  const handler = getStoreHandler(value);
  if (handler) {
    handler.force(prop);
  }
};

/**
 * @returns True if the store has effects for the given prop
 * @internal
 */
export const _hasStoreEffects = (value: StoreTarget, prop: keyof StoreTarget): boolean => {
  const handler = getStoreHandler(value);
  if (handler) {
    return (handler.$effects$?.get(prop)?.size ?? 0) > 0;
  }
  return false;
};

/**
 * Get the original object that was wrapped by the store. Useful if you want to clone a store
 * (structuredClone, IndexedDB,...)
 *
 * @public
 */
export const unwrapStore = <T>(value: T): T => {
  return getStoreTarget<any>(value) || value;
};

/** @internal */
export const isStore = (value: object): boolean => {
  return STORE_TARGET in value;
};

/** @internal */
export function createStore<T extends object>(
  container: Container | null | undefined,
  obj: T,
  flags: StoreFlags
): T {
  // A store of a store would track every change twice.
  if (isStore(obj)) {
    return obj;
  }
  return new Proxy(obj, new StoreHandler(flags, container || null)) as T;
}

export const getOrCreateStore = <T extends object>(
  obj: T,
  flags: StoreFlags,
  container: Container | null
): T => {
  if (isSerializableObject(obj) && container) {
    let store: T | undefined = container.$storeProxyMap$.get(obj);
    if (!store) {
      store = createStore(container, obj, flags);
      container.$storeProxyMap$.set(obj, store);
    }
    return store;
  }
  return obj;
};

const mutators = [
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'fill',
  'copyWithin',
];
const arrayMutations: Record<string, (...args: any[]) => any> = Object.create(null);
for (let i = 0; i < mutators.length; i++) {
  const name = mutators[i];
  const method = (Array.prototype as StoreTarget)[name];
  arrayMutations[name] = function (this: StoreTarget, ...args: any[]) {
    const handler = getStoreHandler(this);
    const view = handler?.$pendingView$;
    if (!view || activeView() === view || handler.$mutating$) {
      return method.apply(this, args);
    }
    const copy = view.$copies$.get(this);
    // Each array resolves indices against its own length.
    handler.$mutating$ = true;
    try {
      const result = method.apply(this, args);
      untrack(() => method.apply(copy, args));
      return result;
    } finally {
      handler.$mutating$ = false;
    }
  };
}

export class StoreHandler implements ProxyHandler<StoreTarget> {
  declare $pendingView$?: PendingView;
  declare $mutating$?: boolean;
  $effects$: undefined | Map<string | symbol, Set<EffectSubscription>> = undefined;

  constructor(
    public $flags$: StoreFlags,
    public $container$: Container | null
  ) {}

  toString(): string {
    return '[Store]';
  }

  $copy$(container: Container, values: StoreTarget, store: StoreTarget) {
    const target = getStoreTarget(store)!;
    const copy = Array.isArray(target) ? target.slice() : { ...target };
    return getOrCreateStore(Object.assign(copy, values), this.$flags$, container);
  }

  $splitEffects$(view: PendingView, values: StoreTarget) {
    view.$splitReaders$(this.$effects$?.get(STORE_ALL_PROPS));
    for (const key in values) {
      view.$splitReaders$(this.$effects$?.get(key));
    }
  }

  $merge$(copy: StoreTarget, _inPlace: boolean, store: StoreTarget) {
    const target = getStoreTarget(store)!;
    const values = getStoreTarget(copy)!;
    if (Array.isArray(values)) {
      store.length = values.length;
    }
    for (const key in target) {
      if (!Object.hasOwn(values, key)) {
        delete store[key];
      }
    }
    Object.assign(store, values);
    const copied = getStoreHandler(copy)!.$effects$;
    if (copied) {
      const effects = (this.$effects$ ||= new Map());
      for (const [key, from] of copied) {
        effects.set(key, moveEffects(values, target, from, effects.get(key))!);
      }
    }
  }

  force(prop: keyof StoreTarget): void {
    const target = getStoreTarget(this)!;
    scheduleEffects(this.$container$, this, getEffects(target, prop, this.$effects$));
  }

  private $readCopy$(target: StoreTarget) {
    const view = this.$pendingView$;
    return view?.$readCopy$(view.$container$.$storeProxyMap$.get(target));
  }

  get(target: StoreTarget, prop: string | symbol, receiver: StoreTarget) {
    // TODO(perf): handle better `slice` calls
    if (typeof prop === 'symbol') {
      if (prop === STORE_TARGET) {
        return target;
      }
      if (prop === STORE_HANDLER) {
        return this;
      }
      return target[prop];
    }
    const view = this.$pendingView$;
    const copy = view?.$readCopy$(receiver);
    if (copy) {
      return copy[prop];
    }
    const ctx = tryGetInvokeContext();
    const value = target[prop];
    if (ctx) {
      if (this.$container$ === null) {
        if (!ctx.$container$) {
          return value;
        }
        // Grab the container now we have access to it
        this.$container$ = ctx.$container$;
      } else {
        isDev &&
          assertTrue(
            !ctx.$container$ || isSameContainer(ctx.$container$, this.$container$),
            'Do not use signals across containers'
          );
      }
      this.$subscribe$(target, prop, ctx);
    }

    if (
      view &&
      typeof value === 'function' &&
      Array.isArray(target) &&
      value === (Array.prototype as StoreTarget)[prop]
    ) {
      return arrayMutations[prop] ?? value;
    }
    if (prop === 'toString' && value === Object.prototype.toString) {
      return this.toString;
    }

    const flags = this.$flags$;
    let shouldWrapRecursively = false;
    if (flags & StoreFlags.RECURSIVE && isObject(value)) {
      try {
        shouldWrapRecursively = !Object.isFrozen(value) && !Object.isFrozen(target);
      } catch {
        // ignore
      }
    }
    if (shouldWrapRecursively) {
      return getOrCreateStore(value, this.$flags$, this.$container$);
    }
    return value;
  }

  private $write$(
    view: PendingView,
    target: StoreTarget,
    prop: string,
    value: any,
    remove?: boolean
  ) {
    const store = !this.$mutating$ && view.$container$.$storeProxyMap$.get(target);
    if (store && view.$write$(store, prop, value, remove)) {
      view.$splitReaders$(this.$effects$?.get(prop));
      return true;
    }
    return false;
  }

  set(target: StoreTarget, prop: string | symbol, value: any): boolean {
    if (typeof prop === 'symbol') {
      target[prop] = value;
      return true;
    }
    const view = this.$pendingView$ ?? activeView();
    if (view && this.$write$(view, target, prop, value)) {
      return true;
    }
    const newValue = this.$flags$ & StoreFlags.RECURSIVE ? unwrapStore(value) : value;
    if (!(prop in target) || newValue !== target[prop]) {
      target[prop] = newValue;
      scheduleEffects(this.$container$, this, getEffects(target, prop, this.$effects$));
    }
    return true;
  }

  deleteProperty(target: StoreTarget, prop: string | symbol): boolean {
    if (typeof prop !== 'string') {
      return false;
    }
    const view = this.$pendingView$ ?? activeView();
    if (view && this.$write$(view, target, prop, undefined, true)) {
      return true;
    }
    if (!delete target[prop]) {
      return false;
    }
    if (!Array.isArray(target)) {
      // If the target is an array, we don't need to trigger effects.
      // Changing the length property will trigger effects.
      scheduleEffects(this.$container$, this, getEffects(target, prop, this.$effects$));
    }
    return true;
  }

  has(target: StoreTarget, prop: string | symbol) {
    if (prop === STORE_TARGET) {
      return true;
    }
    const copy = this.$readCopy$(target);
    if (copy) {
      return prop in copy;
    }
    if (typeof prop === 'string') {
      this.$subscribe$(target, prop);
    }
    return Object.prototype.hasOwnProperty.call(target, prop);
  }

  private $subscribe$(target: StoreTarget, prop: string | symbol, ctx = tryGetInvokeContext()) {
    if (ctx?.$effectSubscriber$) {
      addStoreEffect(
        target,
        Array.isArray(target) ? STORE_ALL_PROPS : prop,
        this,
        ctx.$effectSubscriber$,
        ctx.$container$
      );
    }
  }

  ownKeys(target: StoreTarget): ArrayLike<string | symbol> {
    const copy = this.$readCopy$(target);
    if (copy) {
      return Reflect.ownKeys(copy);
    }
    this.$subscribe$(target, STORE_ALL_PROPS);
    return Reflect.ownKeys(target);
  }

  // Avoid a second descriptor lookup on nested proxies.
  get getOwnPropertyDescriptor() {
    return this.$pendingView$ && this.$descriptor$;
  }

  private $descriptor$(target: StoreTarget, prop: string | symbol) {
    return Reflect.getOwnPropertyDescriptor(this.$readCopy$(target) ?? target, prop);
  }
}
brandClass(StoreHandler, Brand.StoreHandler);

export function addStoreEffect(
  target: StoreTarget | PropsProxy,
  prop: string | symbol,
  store: StoreHandler | PropsProxyHandler,
  effectSubscription: EffectSubscription,
  renderContainer?: Container
) {
  const effectsMap = (store.$effects$ ||= new Map());
  const effects = effectsMap.get(prop);
  if (effects) {
    addEffect(target, effectSubscription, effects);
  } else {
    effectsMap.set(prop, addEffect(target, effectSubscription));
  }
  if (qTest ? isServerPlatform() : isServer) {
    getEffectSerializationContainer(renderContainer, store.$container$)?.$recordEffect$?.(
      target,
      effectSubscription,
      prop
    );
  }

  DEBUG &&
    log(
      'sub',
      pad(
        '\n' +
          [...(store.$effects$?.entries() || [])]
            .map(([key, value]) => `${String(key)}: ${String(value)}`)
            .join(','),
        '  '
      )
    );
}

function getEffects<T extends Record<string | symbol, any>>(
  target: T,
  prop: string | symbol,
  storeEffects: Map<string | symbol, Set<EffectSubscription>> | undefined
) {
  if (!storeEffects) {
    return;
  }
  if (!Array.isArray(target)) {
    const direct = storeEffects.get(prop);
    const all = storeEffects.get(STORE_ALL_PROPS);
    return all ? new Set([...(direct || []), ...all]) : direct;
  }
  const effectsToTrigger = new Set<EffectSubscription>();
  for (const effects of storeEffects.values()) {
    for (const effect of effects) {
      effectsToTrigger.add(effect);
    }
  }
  return effectsToTrigger;
}
