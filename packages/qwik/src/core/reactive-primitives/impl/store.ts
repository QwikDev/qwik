import type { PendingView } from '../../client/pending-view';
import { pad, qwikDebugToString } from '../../debug';
import { qTest } from '../../shared/utils/qdev';
import { assertTrue } from '../../shared/error/assert';
import { activeView, tryGetInvokeContext, untrack } from '../../use/use-core';
import { isObject, isSerializableObject } from '../../shared/utils/types';
import type { Container } from '../../shared/types';
import { isSameContainer } from '../../shared/utils/container';
import { addEffect, getEffectSerializationContainer, scheduleEffects } from '../utils';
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

const DELETED = Symbol();

function applyStoreChanges(store: StoreTarget, changes: Map<string, unknown>) {
  for (const [key, value] of changes) {
    if (value === DELETED) {
      delete store[key];
    } else {
      store[key] = value;
    }
  }
}

/** @internal */
export function readStore<T>(value: T): T {
  const changes = activeView()?.$stores$.get(value as StoreTarget);
  if (!changes) {
    return unwrapStore(value);
  }
  if (Array.isArray(changes)) {
    return changes as T;
  }
  const target = getStoreTarget(value as StoreTarget)!;
  const copy = Object.setPrototypeOf({ ...target }, Object.getPrototypeOf(target));
  applyStoreChanges(copy, changes);
  return copy as T;
}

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
    const copy = view.$stores$.get(this);
    // Each array resolves indices against its own length.
    handler.$mutating$ = true;
    try {
      const result = method.apply(this, args);
      untrack(() => method.apply(copy, args));
      handler.force(STORE_ALL_PROPS, true);
      return result;
    } finally {
      handler.$mutating$ = false;
    }
  };
}

// Preserve V8's inlining budget for store writes.
function combineEffects(direct: Set<EffectSubscription>, all: Set<EffectSubscription>) {
  return new Set([...direct, ...all]);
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

  $stage$(view: PendingView, store: StoreTarget, values: StoreTarget) {
    const target = getStoreTarget(store)!;
    this.$pendingView$ = view;
    if (Array.isArray(target)) {
      const items = Object.assign(target.slice(), values);
      view.$stores$.set(store, items);
      return items;
    }
    const changes = new Map<string, unknown>();
    view.$stores$.set(store, changes);
    for (const key in values) {
      changes.set(key, values[key]);
      if (target[key] !== values[key] || !(key in target)) {
        this.force(key, true);
      }
    }
    return changes;
  }

  $finish$(store: StoreTarget, changes: Map<string, unknown> | any[], shown: boolean) {
    if (shown) {
      if (Array.isArray(changes)) {
        store.length = changes.length;
        for (const key in getStoreTarget(store)!) {
          if (!(key in changes)) {
            delete store[key];
          }
        }
        Object.assign(store, changes);
      } else {
        applyStoreChanges(store, changes);
      }
    }
    this.$pendingView$ = undefined;
  }

  force(prop: keyof StoreTarget, pending = false): void {
    const effects = this.$effects$;
    if (effects) {
      const direct = effects.get(prop);
      const all = effects.get(STORE_ALL_PROPS);
      scheduleEffects(
        this.$container$,
        this,
        direct && all ? combineEffects(direct, all) : direct || all,
        pending
      );
    }
  }

  private $changes$(target: StoreTarget) {
    const view = this.$pendingView$;
    if (view && activeView() === view) {
      return view.$stores$.get(view.$container$.$storeProxyMap$.get(target)!);
    }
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
    const changes = this.$changes$(target);
    const ctx = tryGetInvokeContext();
    let value = Array.isArray(changes)
      ? (changes as StoreTarget)[prop]
      : changes?.has(prop)
        ? changes.get(prop)
        : target[prop];
    if (value === DELETED) {
      value = undefined;
    }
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
    if (this.$mutating$ || view.$committing$) {
      return false;
    }
    const store = view.$container$.$storeProxyMap$.get(target);
    if (!store) {
      return false;
    }
    const pending = activeView() === view;
    if (!pending && Object.hasOwn(view.$overrides$.get(store) ?? {}, prop)) {
      return false;
    }
    const changes = view.$stores$.get(store) ?? this.$stage$(view, store, {});
    if (Array.isArray(changes)) {
      const changed = remove
        ? prop in changes
        : !(prop in changes) || (changes as StoreTarget)[prop] !== value;
      if (remove) {
        delete (changes as StoreTarget)[prop];
      } else {
        (changes as StoreTarget)[prop] = value;
      }
      if (changed) {
        this.force(prop, true);
      }
    } else {
      const previous = changes.has(prop)
        ? changes.get(prop)
        : prop in target
          ? target[prop]
          : DELETED;
      const next = remove
        ? DELETED
        : this.$flags$ & StoreFlags.RECURSIVE
          ? unwrapStore(value)
          : value;
      changes.set(prop, next);
      if (previous !== next) {
        this.force(prop, true);
      }
    }
    return pending;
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
      this.force(prop);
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
      this.force(prop);
    }
    return true;
  }

  has(target: StoreTarget, prop: string | symbol) {
    if (prop === STORE_TARGET) {
      return true;
    }
    if (typeof prop === 'string') {
      this.$subscribe$(target, prop);
      const changes = this.$changes$(target);
      if (Array.isArray(changes)) {
        return prop in changes;
      }
      if (changes?.has(prop)) {
        return changes.get(prop) !== DELETED;
      }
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
    const changes = this.$changes$(target);
    if (!changes || Array.isArray(changes)) {
      return Reflect.ownKeys(changes ?? target);
    }
    const keys = new Set(Reflect.ownKeys(target));
    for (const [key, value] of changes) {
      if (value === DELETED) {
        keys.delete(key);
      } else {
        keys.add(key);
      }
    }
    return [...keys];
  }

  // Avoid a second descriptor lookup on nested proxies.
  get getOwnPropertyDescriptor() {
    return this.$pendingView$ && this.$descriptor$;
  }

  private $descriptor$(target: StoreTarget, prop: string | symbol) {
    const changes = this.$changes$(target);
    if (Array.isArray(changes)) {
      return Reflect.getOwnPropertyDescriptor(changes, prop);
    }
    if (typeof prop === 'string' && changes?.has(prop)) {
      const value = changes.get(prop);
      return value === DELETED
        ? undefined
        : { value, configurable: true, enumerable: true, writable: true };
    }
    return Reflect.getOwnPropertyDescriptor(target, prop);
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
  const existing = effectsMap.get(prop);
  const effects = addEffect(target, effectSubscription, existing);
  if (!existing) {
    effectsMap.set(prop, effects);
  }
  const view = (store as StoreHandler).$pendingView$ ?? activeView();
  if (view && effectSubscription.consumer.$observe$) {
    const changes = view.$stores$.get(view.$container$.$storeProxyMap$.get(target)!);
    effectSubscription.consumer.$observe$(
      view,
      effectSubscription,
      effects,
      !!changes &&
        (Array.isArray(changes) || prop === STORE_ALL_PROPS || changes.has(prop as string))
    );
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
