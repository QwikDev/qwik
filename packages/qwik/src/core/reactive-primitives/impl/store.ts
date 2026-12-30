import { pad, qwikDebugToString } from '../../debug';
import { qTest } from '../../shared/utils/qdev';
import { assertTrue } from '../../shared/error/assert';
import { tryGetInvokeContext } from '../../use/use-core';
import { isObject, isSerializableObject } from '../../shared/utils/types';
import type { Container } from '../../shared/types';
import { isSameContainer } from '../../shared/utils/container';
import {
  ensureContainsBackRef,
  ensureContainsSubscription,
  getEffectSerializationContainer,
  scheduleEffects,
} from '../utils';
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
  $effects$: undefined | Map<string | symbol, Set<EffectSubscription>> = undefined;
  $inLengthSettingCall$ = 0;

  constructor(
    public $flags$: StoreFlags,
    public $container$: Container | null
  ) {}

  toString(): string {
    return '[Store]';
  }

  force(prop: keyof StoreTarget): void {
    const target = getStoreTarget(this)!;
    scheduleEffects(this.$container$, this, getEffects(target, prop, this.$effects$));
  }

  get(target: StoreTarget, prop: string | symbol) {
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
      const effectSubscriber = ctx.$effectSubscriber$;
      if (effectSubscriber) {
        addStoreEffect(
          target,
          Array.isArray(target) ? STORE_ALL_PROPS : prop,
          this,
          effectSubscriber,
          ctx.$container$
        );
      }
    }

    if (prop === 'toString' && value === Object.prototype.toString) {
      return this.toString;
    }
    const lengthSettingMethod = Array.isArray(target) && lengthSettingArrayMethods.get(value);
    if (lengthSettingMethod) {
      return lengthSettingMethod;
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
  set(target: StoreTarget, prop: string | symbol, value: any): boolean {
    if (typeof prop === 'symbol') {
      target[prop] = value;
      return true;
    }
    const newValue = this.$flags$ & StoreFlags.RECURSIVE ? unwrapStore(value) : value;
    if (prop in target) {
      const oldValue = target[prop];

      if (newValue !== oldValue) {
        DEBUG && log('Store.set', oldValue, '->', newValue, pad('\n' + this.toString(), '  '));
        setNewValueAndTriggerEffects(prop, newValue, target, this);
      }
    } else {
      DEBUG && log('Store.set', 'create property', newValue, pad('\n' + this.toString(), '  '));
      setNewValueAndTriggerEffects(prop, newValue, target, this);
    }
    return true;
  }

  deleteProperty(target: StoreTarget, prop: string | symbol): boolean {
    if (typeof prop != 'string' || !delete target[prop]) {
      return false;
    }
    if (!this.$inLengthSettingCall$) {
      scheduleEffects(this.$container$, this, getEffects(target, prop, this.$effects$));
    }
    return true;
  }

  has(target: StoreTarget, prop: string | symbol) {
    if (prop === STORE_TARGET) {
      return true;
    }
    if (typeof prop === 'string') {
      const ctx = tryGetInvokeContext();
      if (ctx) {
        const effectSubscriber = ctx.$effectSubscriber$;
        if (effectSubscriber) {
          addStoreEffect(
            target,
            Array.isArray(target) ? STORE_ALL_PROPS : prop,
            this,
            effectSubscriber,
            ctx.$container$
          );
        }
      }
    }
    return Object.prototype.hasOwnProperty.call(target, prop);
  }

  ownKeys(target: StoreTarget): ArrayLike<string | symbol> {
    const ctx = tryGetInvokeContext();
    const effectSubscriber = ctx?.$effectSubscriber$;
    if (effectSubscriber) {
      addStoreEffect(target, STORE_ALL_PROPS, this, effectSubscriber, ctx.$container$);
    }
    return Reflect.ownKeys(target);
  }
}
brandClass(StoreHandler, Brand.StoreHandler);

// Their deletes are followed by a `length` change, which notifies once.
const lengthSettingArrayMethods = new Map<unknown, Function>(
  [Array.prototype.pop, Array.prototype.shift, Array.prototype.splice].map((method: Function) => [
    method,
    function (this: StoreTarget, ...args: unknown[]) {
      const handler = getStoreHandler(this);
      if (!handler || !Array.isArray(this)) {
        return method.apply(this, args);
      }
      handler.$inLengthSettingCall$++;
      try {
        return method.apply(this, args);
      } finally {
        handler.$inLengthSettingCall$--;
      }
    },
  ])
);

export function addStoreEffect(
  target: StoreTarget | PropsProxy,
  prop: string | symbol,
  store: StoreHandler | PropsProxyHandler,
  effectSubscription: EffectSubscription,
  renderContainer?: Container
) {
  const effectsMap = (store.$effects$ ||= new Map());
  let effects = effectsMap.get(prop);
  if (!effects) {
    effects = new Set();
    effectsMap.set(prop, effects);
  }
  // Let's make sure that we have a reference to this effect.
  // Adding reference is essentially adding a subscription, so if the signal
  // changes we know who to notify.
  ensureContainsSubscription(effects, effectSubscription);
  // But when effect is scheduled in needs to be able to know which signals
  // to unsubscribe from. So we need to store the reference from the effect back
  // to this signal.
  ensureContainsBackRef(effectSubscription, target);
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

function setNewValueAndTriggerEffects<T extends Record<string | symbol, any>>(
  prop: keyof T,
  value: any,
  target: T,
  currentStore: StoreHandler
): void {
  target[prop] = value;
  const effects = getEffects(target, prop as string | symbol, currentStore.$effects$);
  if (effects) {
    scheduleEffects(currentStore.$container$, currentStore, effects);
  }
}

function getEffects<T extends Record<string | symbol, any>>(
  target: T,
  prop: string | symbol,
  storeEffects: Map<string | symbol, Set<EffectSubscription>> | undefined
) {
  let effectsToTrigger: Set<EffectSubscription> | undefined;

  if (storeEffects) {
    if (Array.isArray(target)) {
      for (const effects of storeEffects.values()) {
        effectsToTrigger ||= new Set();
        for (const effect of effects) {
          effectsToTrigger.add(effect);
        }
      }
    } else {
      effectsToTrigger = storeEffects.get(prop);
    }
  }

  const storeArrayValue = storeEffects?.get(STORE_ALL_PROPS);
  if (storeArrayValue) {
    effectsToTrigger ||= new Set();
    for (const effect of storeArrayValue) {
      effectsToTrigger!.add(effect);
    }
  }
  return effectsToTrigger;
}
