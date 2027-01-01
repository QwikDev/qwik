import { isServer } from '@qwik.dev/core/build';
import { qTest } from '../utils/qdev';
import { delay } from '../utils/promises';
import {
  vnode_getFirstChild,
  vnode_getProp,
  vnode_getText,
  vnode_isTextVNode,
  vnode_isVNode,
} from '../../client/vnode-utils';
import { _EFFECT_BACK_REF } from '../../internal';
import type { BackRef } from '../../reactive-primitives/backref';
import type { AsyncSignalImpl } from '../../reactive-primitives/impl/async-signal-impl';
import type { ComputedSignalImpl } from '../../reactive-primitives/impl/computed-signal-impl';
import { SignalImpl } from '../../reactive-primitives/impl/signal-impl';
import { getStoreHandler, unwrapStore } from '../../reactive-primitives/impl/store';
import type { WrappedSignalImpl } from '../../reactive-primitives/impl/wrapped-signal-impl';
import type { SubscriptionData } from '../../reactive-primitives/subscription-data';
import {
  AsyncSignalFlags,
  EffectProperty,
  NEEDS_COMPUTATION,
  ComputedSignalFlags,
  EffectSubscription,
  type AllSignalFlags,
  type AsyncQRL,
  type Consumer,
  type EffectBackRef,
  type StoreFlags,
} from '../../reactive-primitives/types';
import { Task } from '../../use/use-task';
import { SERIALIZABLE_STATE } from '../component.public';
import { qError, QError } from '../error/error';
import { JSXNodeImpl } from '../jsx/jsx-node';
import { Fragment, Props } from '../jsx/jsx-runtime';
import { PropsProxy } from '../jsx/props-proxy';
import { isServerPlatform } from '../platform/platform';
import type { QRLInternal } from '../qrl/qrl-class';
import { isQrl } from '../qrl/qrl-utils';
import type { DeserializeContainer, HostElement } from '../types';
import { _OWNER, _PROPS_HANDLER, _UNINITIALIZED } from '../utils/constants';
import { isObject, isString } from '../utils/types';
import type { VirtualVNode } from '../vnode/virtual-vnode';
import { registerSingleton } from '../singletons';
import {
  allocate,
  beginDeserialization,
  endDeserialization,
  resolvers,
  toRootId,
} from './allocate';
import { EMPTY_OBJECT_PAYLOAD, TypeIds } from './constants';
import { needsInflation } from './deser-proxy';
import type { SubscriptionPatch } from './subscription-patch';

export const loadingHolder = /*#__PURE__*/ registerSingleton('loadingHolder', () => ({
  inFlight: 0,
  preloads: new WeakMap<object, Promise<unknown>>(),
}));

const PRELOAD_RETRY_DELAY_MS = 1_000;

export const trackPreload = (owner: object, load: () => Promise<unknown>): void => {
  loadingHolder.inFlight++;
  const tracked = load()
    .catch(() => delay(PRELOAD_RETRY_DELAY_MS).then(load))
    .finally(() => {
      loadingHolder.inFlight--;
      if (loadingHolder.preloads.get(owner) === tracked) {
        loadingHolder.preloads.delete(owner);
      }
    });
  tracked.catch(() => {});
  loadingHolder.preloads.set(owner, tracked);
};

const dangerousObjectKeys = new Set([
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'toJSON',
  'then',
]);
const isSafeObjectKV = (key: unknown, value: unknown): key is string | number => {
  if (typeof key === 'number') {
    return true;
  }
  return (
    typeof key === 'string' &&
    key !== '__proto__' &&
    (typeof value !== 'function' || !dangerousObjectKeys.has(key))
  );
};

const isWellFormedString = (value: unknown): value is string =>
  typeof value === 'string' && (value as any).isWellFormed?.() !== false;

export const inflate = (
  container: DeserializeContainer,
  target: unknown,
  typeId: TypeIds,
  data: unknown
): void => {
  const ownsPendingStoreTargets = beginDeserialization(container);
  try {
    const iterator = inflateIterator(container, target, typeId, data);
    while (!iterator.next().done) {
      // Run synchronously for lazy deserialization paths.
    }
  } finally {
    endDeserialization(container, ownsPendingStoreTargets);
  }
};

let itemSteps = 0;
/** A yield climbs every enclosing generator, so items yield only once in 64. */
const isYieldStep = () => (itemSteps = (itemSteps + 1) & 63) === 0;

function* eagerDeserializeArrayIterator(
  container: DeserializeContainer,
  data: unknown[],
  output: unknown[] = Array(data.length / 2)
): Generator<void, unknown[], void> {
  for (let i = 0; i < data.length; i += 2) {
    output[i / 2] = yield* deserializeDataIterator(container, data[i] as TypeIds, data[i + 1]);
    if (isYieldStep()) {
      yield;
    }
  }
  return output;
}

export function* eagerDeserializeStateIterator(
  container: DeserializeContainer,
  data: unknown[],
  output: unknown[] = Array(data.length / 2)
): Generator<void, unknown[], void> {
  const ownsPendingStoreTargets = beginDeserialization(container);
  const length = data.length / 2;
  const allocated = new Uint8Array(length);
  const previousGetObjectById = container.$getObjectById$;

  const allocateRoot = (index: number): unknown => {
    if (!allocated[index]) {
      allocated[index] = 1;
      const typeIndex = index * 2;
      const typeId = data[typeIndex] as TypeIds;
      const value = data[typeIndex + 1];
      output[index] = typeId === TypeIds.Plain ? value : allocate(container, typeId, value);
    }
    return output[index];
  };

  container.$getObjectById$ = (id) => allocateRoot(toRootId(id));
  try {
    for (let i = 0; i < length; i++) {
      allocateRoot(i);
      yield;
    }
    for (let i = 0; i < length; i++) {
      const typeIndex = i * 2;
      const typeId = data[typeIndex] as TypeIds;
      const value = data[typeIndex + 1];
      const propValue = output[i];
      data[typeIndex] = TypeIds.Plain;
      data[typeIndex + 1] = propValue;
      if (needsInflation(typeId)) {
        yield* inflateIterator(container, propValue, typeId, value);
      }
      yield;
    }
  } finally {
    container.$getObjectById$ = previousGetObjectById;
    endDeserialization(container, ownsPendingStoreTargets);
  }
  return output;
}

function* deserializeDataIterator(
  container: DeserializeContainer,
  typeId: number,
  value: unknown
): Generator<void, unknown, void> {
  if (typeId === TypeIds.Plain) {
    return value;
  }
  const propValue = allocate(container, typeId, value);
  if (needsInflation(typeId)) {
    yield* inflateIterator(container, propValue, typeId, value);
  }
  return propValue;
}

function* inflateIterator(
  container: DeserializeContainer,
  target: unknown,
  typeId: TypeIds,
  data: unknown
): Generator<void, void, void> {
  if (typeId === TypeIds.Plain) {
    // Already processed
    return;
  }
  const serializedPayload =
    __EXPERIMENTAL__.pendingBoundary && container.$streamingObjectRefs$ ? data : undefined;
  if (
    typeId === TypeIds.ComputedSignal ||
    typeId === TypeIds.AsyncSignal ||
    typeId === TypeIds.SerializerSignal
  ) {
    keepOwnerSeqAsRootId(container, typeId, data as unknown[]);
  }
  // Restore the complex data, special case for Array
  if (typeId !== TypeIds.Array && Array.isArray(data)) {
    data = yield* eagerDeserializeArrayIterator(container, data);
  }
  yield* inflateRestoredIterator(container, target, typeId, data);
  if (
    __EXPERIMENTAL__.pendingBoundary &&
    container.$streamingObjectRefs$ &&
    Array.isArray(serializedPayload)
  ) {
    // Late references need original positions after application mutations.
    const payload = (typeId === TypeIds.Array ? target : data) as unknown[];
    let references: object[] | undefined;
    for (let i = 0; i < payload.length; i++) {
      if (serializedPayload[i * 2] === TypeIds.RootRef) {
        continue;
      }
      const value = payload[i];
      if (isObject(value) || typeof value === 'function') {
        (references ||= [])[i] = value;
      }
    }
    if (references) {
      container.$streamingObjectRefs$.set(target as object, references);
    }
  }
}

/** Fills `target` from its payload, whose items are already restored. */
export const inflateRestored = (
  container: DeserializeContainer,
  target: unknown,
  typeId: TypeIds,
  data: unknown
): void => {
  const iterator = inflateRestoredIterator(container, target, typeId, data);
  while (!iterator.next().done) {
    // Run synchronously.
  }
};

function* inflateRestoredIterator(
  container: DeserializeContainer,
  target: unknown,
  typeId: TypeIds,
  data: unknown
): Generator<void, void, void> {
  switch (typeId) {
    case TypeIds.Array:
      // Only JSON state has arrays left to fill here; binary-only builds drop this.
      if (!(__EXPERIMENTAL__.binaryState && !qTest)) {
        // Arrays are special, we need to fill the array in place
        yield* eagerDeserializeArrayIterator(container, data as unknown[], target as unknown[]);
      }
      break;
    case TypeIds.Object:
      if (data === EMPTY_OBJECT_PAYLOAD) {
        break;
      }
      if (!Array.isArray(data)) {
        throw qError(QError.invalidSerializedPayload, ['Object']);
      }
      for (let i = 0; i < (data as any[]).length; i += 2) {
        const key = (data as unknown[])[i];
        const value = (data as unknown[])[i + 1];
        if (!isSafeObjectKV(key, value)) {
          continue;
        }
        (target as Record<string, unknown>)[key] = value;
      }
      break;
    case TypeIds.Set: {
      if (!Array.isArray(data)) {
        throw qError(QError.invalidSerializedPayload, ['Set']);
      }
      const set = target as Set<unknown>;
      const d = data as any[];
      for (let i = 0; i < d.length; i++) {
        set.add(d[i]);
        if (isYieldStep()) {
          yield;
        }
      }
      break;
    }
    case TypeIds.Map: {
      if (!Array.isArray(data)) {
        throw qError(QError.invalidSerializedPayload, ['Map']);
      }
      const map = target as Map<unknown, unknown>;
      const d = data as any[];
      for (let i = 0; i < d.length; i++) {
        map.set(d[i++], d[i]);
        if (isYieldStep()) {
          yield;
        }
      }
      break;
    }
    case TypeIds.Promise: {
      const promise = target as Promise<unknown>;
      const [resolved, result] = data as [boolean, unknown];
      const [resolve, reject] = resolvers.get(promise)!;
      if (resolved) {
        // Native Promises cannot fulfill with another Promise.
        if (resolvers.has(result as Promise<unknown>)) {
          throw qError(QError.invalidPromiseDependency);
        }
        resolve(result);
      } else {
        reject(result);
      }
      break;
    }
    case TypeIds.Error: {
      if (!Array.isArray(data)) {
        throw qError(QError.invalidSerializedPayload, ['Error']);
      }
      const d = data as string[];
      (target as Error).message = d[0] as string;
      for (let i = 1; i < d.length; i += 2) {
        const key = d[i];
        const value = d[i + 1];
        if (isSafeObjectKV(key, value)) {
          (target as any)[key] = value;
        }
        if (isYieldStep()) {
          yield;
        }
      }
      break;
    }
    case TypeIds.Task: {
      const task = target as Task;
      const v = data as any[];
      task.$qrl$ = v[0];
      task.$flags$ = v[1];
      task.$index$ = v[2];
      task.$hostElement$ = v[3] as HostElement;
      break;
    }
    case TypeIds.Component:
      (target as any)[SERIALIZABLE_STATE][0] = (data as any[])[0];
      break;
    case TypeIds.Signal: {
      const signal = target as SignalImpl<unknown>;
      const d = data as [unknown, ...EffectSubscription[]];
      signal.$untrackedValue$ = d[0];
      signal.$effects$ = new Set(d.slice(1) as EffectSubscription[]);
      restoreEffectBackRefForEffects(signal.$effects$, signal);
      break;
    }
    case TypeIds.WrappedSignal: {
      const signal = target as WrappedSignalImpl<unknown>;
      const d = data as [number, unknown[], AllSignalFlags, HostElement, ...EffectSubscription[]];
      signal.$func$ = container.getSyncFn(d[0]);
      signal.$args$ = d[1];
      signal.$untrackedValue$ = NEEDS_COMPUTATION;
      signal.$flags$ = d[2];
      signal.$flags$ |= ComputedSignalFlags.INVALID;
      signal.$hostElement$ = d[3];
      signal.$effects$ = new Set(d.slice(4) as EffectSubscription[]);
      inflateWrappedSignalValue(signal);
      restoreEffectBackRefForEffects(signal.$effects$, signal);
      break;
    }
    case TypeIds.AsyncSignal: {
      const asyncSignal = target as AsyncSignalImpl<unknown>;
      const d = data as [
        AsyncQRL<unknown>,
        Array<EffectSubscription> | undefined,
        Array<EffectSubscription> | undefined,
        Array<EffectSubscription> | undefined,
        Error | undefined,
        number?,
        unknown?,
        number?,
        number?,
        number?,
      ];
      asyncSignal.$computeQrl$ = d[0] as AsyncQRL<unknown>;
      if (d[1]) {
        asyncSignal.$effects$ = new Set(d[1] as EffectSubscription[]);
      }
      if (d[2]) {
        asyncSignal.$loadingEffects$ = new Set(d[2] as EffectSubscription[]);
      }
      if (d[3]) {
        asyncSignal.$errorEffects$ = new Set(d[3] as EffectSubscription[]);
      }
      if (d[4]) {
        asyncSignal.$untrackedError$ = d[4];
      }

      asyncSignal.$flags$ = (d[5] as number) ?? 0;
      if (container.$isRequestData$) {
        asyncSignal.$disposed$ = true;
        asyncSignal.$flags$ &= ~ComputedSignalFlags.DIRTY_FLAGS;
      }

      if (asyncSignal.$flags$ & AsyncSignalFlags.CLIENT_ONLY) {
        // If it's client only, it was serialized because it pretended to be loading
        asyncSignal.$untrackedPending$ = true;
      }

      const hasValue = d.length > 6 && d[6] !== _UNINITIALIZED;
      if (hasValue) {
        asyncSignal.$untrackedValue$ = d[6];
      }
      // can happen when never serialize etc
      if (asyncSignal.$untrackedValue$ === NEEDS_COMPUTATION) {
        asyncSignal.$flags$ |= ComputedSignalFlags.INVALID;
      }

      if (d[7] !== undefined && d[7] !== 1) {
        asyncSignal.$concurrency$ = (d[7] ?? 1) as number;
        asyncSignal.$jobs$ = [];
      }
      asyncSignal.$timeoutMs$ = (d[8] ?? 0) as number;
      asyncSignal.$ownerSeq$ = d[9];
      restoreEffectBackRefForEffects(asyncSignal.$effects$, asyncSignal);
      restoreEffectBackRefForEffects(asyncSignal.$loadingEffects$, asyncSignal);
      restoreEffectBackRefForEffects(asyncSignal.$errorEffects$, asyncSignal);
      break;
    }
    // Inflating a SerializerSignal is the same as inflating a ComputedSignal
    case TypeIds.SerializerSignal:
    case TypeIds.ComputedSignal: {
      const computed = target as ComputedSignalImpl<unknown>;
      const d = data as [
        QRLInternal<() => {}>,
        EffectSubscription[] | undefined,
        unknown?,
        number?,
      ];
      // A forged object here would have its own `resolve` called below
      if (!isQrl(d[0])) {
        throw qError(QError.invalidSerializedPayload, ['ComputedSignal']);
      }
      computed.$computeQrl$ = d[0];
      /**
       * If we try to compute value and the qrl is not resolved, then system throws an error with
       * the resolve promise. To prevent that we load it now and qrls wait for the loading to
       * finish.
       */
      const load = () => computed.$computeQrl$.$resolveCode$(container as any);
      if (container.$isRequestData$) {
        computed.$disposed$ = true;
      } else if (qTest ? isServerPlatform() : isServer) {
        load().catch(() => {
          // ignore preload errors
        });
      } else {
        trackPreload(computed, load);
      }
      if (d[1]) {
        computed.$effects$ = new Set(d[1]);
      }
      const hasValue = d.length > 2 && d[2] !== _UNINITIALIZED;
      if (hasValue) {
        computed.$untrackedValue$ = d[2];
      }
      if (typeId !== TypeIds.SerializerSignal && computed.$untrackedValue$ !== NEEDS_COMPUTATION) {
        // If we have a value after SSR, it will always be mean the signal was not invalid
        // The serialized signal is always left invalid so it can recreate the custom object
        computed.$flags$ &= ~ComputedSignalFlags.INVALID;
      }
      computed.$ownerSeq$ = d[3];
      restoreEffectBackRefForEffects(computed.$effects$, computed);
      break;
    }
    case TypeIds.FormData: {
      if (!Array.isArray(data)) {
        throw qError(QError.invalidSerializedPayload, ['FormData']);
      }
      const formData = target as FormData;
      const d = data as any[];
      for (let i = 0; i < d.length; i += 2) {
        const name = d[i];
        const value = d[i + 1];
        // Append copies anything else, at a cost the input does not show.
        if (!isWellFormedString(name) || !isWellFormedString(value)) {
          throw new Error('Invalid FormData payload');
        }
        formData.append(name, value);
        if (isYieldStep()) {
          yield;
        }
      }
      break;
    }
    case TypeIds.JSXNode: {
      const jsx = target as JSXNodeImpl<unknown>;
      const [type, key, varProps, constProps, children, toSort] = data as any[];
      jsx.type = type;
      jsx.key = key;
      jsx.varProps = varProps;
      jsx.constProps = constProps || null;
      jsx.children = children;
      jsx.toSort = !!toSort;
      break;
    }
    case TypeIds.PropsProxy: {
      const propsProxy = target as PropsProxy;
      const d = data as [
        JSXNodeImpl | typeof _UNINITIALIZED,
        Props,
        Props | null,
        Map<string | symbol, Set<EffectSubscription>> | undefined,
        boolean?,
      ];
      let owner = d[0];
      if (owner === _UNINITIALIZED) {
        owner = new JSXNodeImpl(Fragment, null, null, null, 0, null);
        // Important: var/const props can be eager-deserialization placeholders. (empty objects)
        // Do not let JSXNodeImpl constructor normalize {} to EMPTY_OBJ/null.
        owner.varProps = d[1];
        owner.constProps = d[2];
      }
      // Any other owner, such as the shared Fragment, would keep the proxy for good
      if (!(owner instanceof JSXNodeImpl)) {
        throw qError(QError.invalidSerializedPayload, ['PropsProxy']);
      }
      owner._proxy ||= propsProxy;
      propsProxy[_OWNER] = owner;
      const propsHandler = propsProxy[_PROPS_HANDLER];
      propsHandler.$effects$ = d[3];
      propsHandler.$omitChildren$ = !!d[4];
      restoreEffectBackRefForEffectsMap(propsHandler.$effects$, propsProxy);
      break;
    }
    case TypeIds.SubscriptionData: {
      const effectData = target as SubscriptionData;
      effectData.data.$scopedStyleIdPrefix$ = (data as any[])[0];
      effectData.data.$isConst$ = (data as any[])[1];
      break;
    }
    case TypeIds.SubscriptionDataConstTrue:
    case TypeIds.SubscriptionDataConstFalse:
      break;
    case TypeIds.EffectSubscription: {
      const effectSub = target as EffectSubscription;
      const d = data as [Consumer, EffectProperty | string, SubscriptionData | null];
      effectSub.consumer = d[0];
      effectSub.property = d[1];
      effectSub.data = d[2];
      restoreEffectBackRefForConsumer(effectSub);
      break;
    }
    case TypeIds.SubscriptionPatch: {
      if (!__EXPERIMENTAL__.pendingBoundary) {
        throw qError(QError.serializeErrorNotImplemented, [typeId]);
      }
      const patch = target as SubscriptionPatch;
      const d = data as [
        number,
        Set<EffectSubscription> | Map<string | symbol, Set<EffectSubscription>>,
        SubscriptionPatch['channel']?,
      ];
      patch.rootId = d[0];
      patch.subscriptions = d[1];
      if (d[2] !== undefined) {
        patch.channel = d[2];
      }
      break;
    }
    case TypeIds.EffectSubscriptionNoData: {
      const effectSub = target as EffectSubscription;
      const d = data as [Consumer, EffectProperty | string];
      effectSub.consumer = d[0];
      effectSub.property = d[1];
      effectSub.data = null;
      restoreEffectBackRefForConsumer(effectSub);
      break;
    }
    case TypeIds.Uint8Array: {
      const bytes = target as Uint8Array;
      const buf = atob(data as string);
      for (let j = 0; j < buf.length; j++) {
        bytes[j] = buf.charCodeAt(j);
        if ((j & 31) === 31 && isYieldStep()) {
          yield;
        }
      }
      break;
    }
    case TypeIds.Store: {
      const store = unwrapStore(target) as object;
      // Only JSON state leaves a store's target pending; binary-only builds drop this.
      const storeTarget =
        !(__EXPERIMENTAL__.binaryState && !qTest) && container.$pendingStoreTargets$!.get(store);
      if (storeTarget) {
        container.$pendingStoreTargets$!.delete(store);
        yield* inflateIterator(container, store, storeTarget.t, storeTarget.v);
      }
      const [, flags, effects] = data as unknown[];
      const storeHandler = getStoreHandler(target as object)!;
      storeHandler.$flags$ = flags as StoreFlags;
      storeHandler.$effects$ = effects as any;
      restoreEffectBackRefForEffectsMap(storeHandler.$effects$, store);
      break;
    }
    default:
      throw qError(QError.serializeErrorNotImplemented, [typeId]);
  }
}

export function inflateWrappedSignalValue(signal: WrappedSignalImpl<unknown>) {
  if (signal.$hostElement$ !== null && vnode_isVNode(signal.$hostElement$)) {
    const hostVNode = signal.$hostElement$ as VirtualVNode;
    const effects = signal.$effects$;
    let hasAttrValue = false;
    if (effects) {
      // Find string keys (attribute names) in the effect back refs
      for (const effect of effects) {
        const key = effect.property;
        if (isString(key)) {
          // This is an attribute name, try to read its value
          const attrValue = vnode_getProp(hostVNode, key, null);
          if (attrValue !== null) {
            signal.$untrackedValue$ = attrValue;
            hasAttrValue = true;
            break; // Take first non-null attribute value
          }
        }
      }
    }

    if (!hasAttrValue) {
      // If no attribute value found, check if this is a text content signal
      const firstChild = vnode_getFirstChild(hostVNode);
      if (
        firstChild &&
        hostVNode.firstChild === hostVNode.lastChild &&
        vnode_isTextVNode(firstChild)
      ) {
        signal.$untrackedValue$ = vnode_getText(firstChild);
      }
    }
  }
}

/**
 * Swaps a signal's owner ref for its root id, so restoring the signal leaves that seq alone. An
 * owner seq that was not serialized becomes -1, which no root has.
 */
function keepOwnerSeqAsRootId(
  container: DeserializeContainer,
  typeId: TypeIds,
  data: unknown[]
): void {
  const ownerAt = (typeId === TypeIds.AsyncSignal ? 9 : 3) * 2;
  if (data.length <= ownerAt) {
    return;
  }
  const ref = data[ownerAt + 1] as number;
  data[ownerAt + 1] = Number(
    data[ownerAt] === TypeIds.ForwardRef ? container.$getForwardRef$(ref) : ref
  );
  data[ownerAt] = TypeIds.Plain;
}

function restoreEffectBackRefForConsumer(effect: EffectSubscription): void {
  const isServerSide = qTest ? isServerPlatform() : isServer;
  const consumerBackRef = effect.consumer as BackRef;
  if (isServerSide && !consumerBackRef) {
    // on browser, we don't serialize for example VNodes, so then on server side we don't have consumer
    return;
  }
  if (
    !(consumerBackRef instanceof Task) &&
    !(consumerBackRef instanceof SignalImpl) &&
    !vnode_isVNode(consumerBackRef)
  ) {
    throw qError(QError.invalidSerializedPayload, ['effect consumer']);
  }
  consumerBackRef[_EFFECT_BACK_REF] ||= new Map();
  consumerBackRef[_EFFECT_BACK_REF].set(effect.property, effect);
}

function restoreEffectBackRefForEffects(
  effects: Set<EffectSubscription> | null | undefined,
  consumer: EffectBackRef
): void {
  if (effects) {
    for (const effect of effects) {
      if (!(effect instanceof EffectSubscription)) {
        throw qError(QError.invalidSerializedPayload, ['effect subscription']);
      }
      effect.backRef ||= new Set();
      effect.backRef.add(consumer);
    }
  }
}

function restoreEffectBackRefForEffectsMap(
  effectsMap: Map<string | symbol, Set<EffectSubscription>> | null | undefined,
  consumer: EffectBackRef
): void {
  if (effectsMap) {
    for (const [, effects] of effectsMap) {
      restoreEffectBackRefForEffects(effects, consumer);
    }
  }
}
