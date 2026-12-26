import type { PendingView } from '../../client/pending-view';
import { pad, qwikDebugToString } from '../../debug';
import { qTest } from '../../shared/utils/qdev';
import { assertTrue } from '../../shared/error/assert';
import { activeView, tryGetInvokeContext } from '../../use/use-core';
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

export class StoreHandler implements ProxyHandler<StoreTarget> {
  declare $pendingView$?: PendingView;
  $effects$: undefined | Map<string | symbol, Set<EffectSubscription>> = undefined;

  constructor(
    public $flags$: StoreFlags,
    public $container$: Container | null
  ) {}

  toString(): string {
    return '[Store]';
  }

  $copy$(container: Container, values: StoreTarget) {
    return getOrCreateStore(values, this.$flags$, container);
  }

  $splitEffects$(view: PendingView, values: StoreTarget) {
    for (const key in values) {
      view.$splitReaders$(this.$effects$?.get(key));
    }
  }

  $merge$(copy: StoreTarget, _inPlace: boolean, store: StoreTarget) {
    const values = getStoreTarget(copy)!;
    Object.assign(store, values);
    const copied = getStoreHandler(copy)!.$effects$;
    if (copied) {
      const target = getStoreTarget(store)!;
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
    const copy = this.$pendingView$?.$readCopy$(receiver, prop);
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

  /** In the case of oldValue and value are the same, the effects are not triggered. */
  set(target: StoreTarget, prop: string | symbol, value: any, receiver: StoreTarget): boolean {
    if (typeof prop === 'symbol') {
      target[prop] = value;
      return true;
    }
    const view = this.$pendingView$ ?? activeView();
    if (view && !Array.isArray(target) && view.$write$(receiver, prop, value)) {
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
    if (typeof prop != 'string' || !delete target[prop]) {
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
    this.$subscribe$(target, STORE_ALL_PROPS);
    return Reflect.ownKeys(target);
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
