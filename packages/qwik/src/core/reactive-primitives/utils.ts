import { qTest } from '../shared/utils/qdev';
import { assertDefined } from '../shared/error/assert';
import { isServerPlatform } from '../shared/platform/platform';
import type { QRL } from '../shared/qrl/qrl.public';
import type { Container, SerializationStrategy } from '../shared/types';
import { isOutOfOrderSegmentContainer } from '../shared/utils/container';
import { SerializerSymbol } from '../shared/serdes/verify';
import { isObject } from '../shared/utils/types';
import type { ISsrNode, SSRContainer } from '../ssr/ssr-types';
import { TaskFlags, isTask } from '../use/use-task';
import { ComputedSignalImpl } from './impl/computed-signal-impl';
import { SignalImpl } from './impl/signal-impl';
import { WrappedSignalImpl } from './impl/wrapped-signal-impl';
import type { Signal } from './signal.public';
import { SubscriptionData, type NodeProp } from './subscription-data';
import {
  AsyncSignalFlags,
  ComputedSignalFlags,
  EffectProperty,
  LAST_RUN,
  SerializationSignalFlags,
  type Consumer,
  type CustomSerializable,
  type EffectBackRef,
  type EffectSubscription,
  type StoreTarget,
} from './types';
import { _EFFECT_BACK_REF } from './backref';
import { markVNodeDirty } from '../shared/vnode/vnode-dirty';
import { ChoreBits } from '../shared/vnode/enums/chore-bits.enum';
import { setNodeDiffPayload, setNodePropData } from '../shared/cursor/chore-execution';
import type { VNode } from '../shared/vnode/vnode';
import { NODE_PROPS_DATA_KEY } from '../shared/cursor/cursor-props';
import { isBrowser, isDev } from '@qwik.dev/core/build';
import { Brand, hasBrand } from '../shared/utils/brand';
import { invokeApply, newInvokeContext } from '../use/use-core';
import { isPromise, retryOnPromise } from '../shared/utils/promises';

export function retryCompute(signal: DerivedSignal, compute: () => void) {
  const ctx = newInvokeContext();
  ctx.$container$ = signal.$container$ || undefined;
  const running = retryOnPromise(() => invokeApply.call(signal, ctx, compute));
  if (isPromise(running)) {
    running.catch((error) => {
      if (signal.$container$) {
        signal.$container$.handleError(error, null);
      } else {
        console.error('Error during computation', error);
      }
    });
  }
}

export const throwIfQRLNotResolved = (qrl: QRL) => {
  const resolved = qrl.resolved;
  if (!resolved) {
    // When we are creating a signal using a use method, we need to ensure
    // that the computation can be lazy and therefore we need to unsure
    // that the QRL is resolved.
    // When we re-create the signal from serialization (we don't create the signal
    // using useMethod) it is OK to not resolve it until the graph is marked as dirty.
    throw qrl.resolve();
  }
};

/** @public */
export const isSignal = (value: any): value is Signal<unknown> => {
  return hasBrand(value, Brand.Signal);
};

/** Keep both sides of a subscription in sync. */
export function addEffect(
  source: EffectBackRef,
  effect: EffectSubscription,
  effects = new Set<EffectSubscription>()
) {
  effects.add(effect);
  (effect.backRef ||= new Set()).add(source);
  return effects;
}

export const getEffectSerializationContainer = (
  renderContainer: Container | undefined,
  ownerContainer: Container | null
): SSRContainer | null => {
  if (
    renderContainer &&
    (!ownerContainer ||
      renderContainer === ownerContainer ||
      isOutOfOrderSegmentContainer(renderContainer))
  ) {
    return renderContainer as SSRContainer;
  }
  return ownerContainer as SSRContainer | null;
};

export type DerivedSignal = ComputedSignalImpl<any, any> | WrappedSignalImpl<any>;
type EffectConsumer = Exclude<Consumer, SignalImpl>;

/**
 * Derived signals (computed, wrapped) are the only signals that subscribe to other signals, so a
 * signal consumer is always one of them.
 */
const isDerivedConsumer = (consumer: Consumer): consumer is DerivedSignal =>
  consumer instanceof SignalImpl;

const isDerivedSource = (source: EffectBackRef): source is DerivedSignal =>
  source instanceof ComputedSignalImpl || source instanceof WrappedSignalImpl;

/**
 * A running computed has yet to read what only its last run read, so a change there is not news.
 * After a run that stopped, a source can have both subscriptions, and one of them is enough.
 */
const isSkipped = (
  consumer: DerivedSignal,
  effect: EffectSubscription,
  effects: Set<EffectSubscription>
) =>
  effect.property === LAST_RUN &&
  (consumer.$flags$ & ComputedSignalFlags.COMPUTING ||
    effects.has(consumer[_EFFECT_BACK_REF]!.get(EffectProperty.VNODE)!));

/**
 * Notify the subscribers of a changed signal. First the whole derived closure is marked (direct
 * observers DIRTY, transitive ones CHECK) so no consumer can observe a half-marked graph, then the
 * task/vnode effects are dispatched, and finally the derived signals that have such effects are
 * pulled in topological order. Each derived signal recomputes at most once per change.
 */
export const scheduleEffects = (
  container: Container | null,
  signal: SignalImpl | StoreTarget,
  effects: Set<EffectSubscription> | undefined
) => {
  if (!effects) {
    return;
  }
  let toPull: DerivedSignal[] | undefined;
  let toDispatch: EffectSubscription[] | undefined;
  for (const effectSubscription of effects) {
    const consumer = effectSubscription.consumer;
    if (isDerivedConsumer(consumer)) {
      if (!isSkipped(consumer, effectSubscription, effects)) {
        toPull = markDirty(consumer, toPull);
      }
    } else {
      (toDispatch ||= []).push(effectSubscription);
    }
  }
  if (toDispatch) {
    isDev && assertDefined(container, 'Container must be defined.');
    for (let i = 0; i < toDispatch.length; i++) {
      dispatchEffect(container!, signal, toDispatch[i]);
    }
  }
  if (toPull) {
    pullAll(toPull);
  }
};

const dispatchEffect = (
  container: Container,
  signal: SignalImpl | StoreTarget,
  effectSubscription: EffectSubscription
) => {
  const consumer = effectSubscription.consumer as EffectConsumer;
  const property = effectSubscription.property;
  if (isTask(consumer)) {
    consumer.$flags$ |= TaskFlags.DIRTY;
    consumer.$interruptRun$?.();
    markVNodeDirty(container, consumer.$hostElement$, ChoreBits.TASKS);
  } else if (property === EffectProperty.COMPONENT) {
    markVNodeDirty(container, consumer, ChoreBits.COMPONENT);
  } else if (property === EffectProperty.VNODE) {
    if (qTest ? !isServerPlatform() : isBrowser) {
      setNodeDiffPayload(consumer as VNode, signal as Signal);
      markVNodeDirty(container, consumer, ChoreBits.NODE_DIFF);
    }
  } else {
    const effectData = effectSubscription.data;
    if (effectData instanceof SubscriptionData) {
      const data = effectData.data;
      const payload: NodeProp = {
        isConst: data.$isConst$,
        scopedStyleIdPrefix: data.$scopedStyleIdPrefix$,
        value: signal as SignalImpl,
      };
      if (qTest ? !isServerPlatform() : isBrowser) {
        setNodePropData(consumer as VNode, property, payload);
      } else {
        const node = consumer as ISsrNode;
        let data = node.getProp(NODE_PROPS_DATA_KEY) as Map<string, NodeProp> | null;
        if (!data) {
          data = new Map();
          node.setProp(NODE_PROPS_DATA_KEY, data);
        }
        data.set(property, payload);
      }
      markVNodeDirty(container, consumer, ChoreBits.NODE_PROPS);
    }
  }
};

/**
 * Mark a derived signal DIRTY because a direct source changed, and mark everything downstream
 * CHECK. Returns the list of signals that must be pulled now because tasks or vnodes depend on
 * them; the rest stay lazy until read. An async node's pull only resolves CHECK: a promotion
 * schedules its job in a microtask, so several writes in one tick still start one job.
 */
export const markDirty = (
  signal: DerivedSignal,
  toPull: DerivedSignal[] | undefined
): DerivedSignal[] | undefined => {
  if ((signal as ComputedSignalImpl<unknown>).$disposed$) {
    return toPull;
  }
  signal.$flags$ &= ~ComputedSignalFlags.CHECK;
  if (signal.$flags$ & AsyncSignalFlags.ASYNC_MODE) {
    // async signals compute in a microtask and push when they settle
    (signal as ComputedSignalImpl<unknown>).$setInvalid$(true);
  } else if (signal instanceof ComputedSignalImpl) {
    signal.$flags$ |= ComputedSignalFlags.INVALID;
  } else {
    signal.$flags$ |= ComputedSignalFlags.INVALID | ComputedSignalFlags.SOURCE_CHANGED;
  }
  // Observers already marked stop the walk, so re-marking an INVALID node is cheap
  return markObserversCheck(signal, toPull);
};

const markCheck = (
  signal: DerivedSignal,
  toPull: DerivedSignal[] | undefined
): DerivedSignal[] | undefined => {
  // CHECK means "walked this round", unless its pull failed; INVALID can be left over from resume or
  // a cleared subscription, so such a node still has to be pulled for its effects
  if (
    (signal.$flags$ & (ComputedSignalFlags.CHECK | ComputedSignalFlags.PULL_FAILED)) ===
    ComputedSignalFlags.CHECK
  ) {
    return toPull;
  }
  signal.$flags$ &= ~ComputedSignalFlags.PULL_FAILED;
  if (!(signal.$flags$ & ComputedSignalFlags.INVALID)) {
    signal.$flags$ |= ComputedSignalFlags.CHECK;
  } else if (!(signal instanceof ComputedSignalImpl)) {
    // a wrapped signal without a value must still notify once it recomputes
    signal.$flags$ |= ComputedSignalFlags.SOURCE_CHANGED;
  }
  return markObserversCheck(signal, toPull);
};

const markObserversCheck = (
  signal: DerivedSignal,
  toPull: DerivedSignal[] | undefined
): DerivedSignal[] | undefined => {
  // Keep the leaf path small enough for V8 to inline.
  if (
    !signal.$effects$ &&
    !(signal instanceof ComputedSignalImpl && (signal.$loadingEffects$ || signal.$errorEffects$))
  ) {
    return toPull;
  }
  return visitObservers(signal, toPull);
};

const visitObservers = (
  signal: DerivedSignal,
  toPull: DerivedSignal[] | undefined
): DerivedSignal[] | undefined => {
  let hasEffectSubscribers =
    signal instanceof ComputedSignalImpl &&
    !!(signal.$loadingEffects$?.size || signal.$errorEffects$?.size);
  const effects = signal.$effects$;
  if (effects) {
    for (const effectSubscription of effects) {
      const consumer = effectSubscription.consumer;
      if (isDerivedConsumer(consumer)) {
        if (!isSkipped(consumer, effectSubscription, effects)) {
          toPull = markCheck(consumer, toPull);
        }
      } else {
        hasEffectSubscribers = true;
      }
    }
  }
  if (hasEffectSubscribers) {
    (toPull ||= []).push(signal);
  }
  return toPull;
};

/** Public `invalidate()`: mark, recompute this signal now (sync only), then pull its dependents. */
export const invalidateDerived = (signal: DerivedSignal) => {
  const toPull = markDirty(signal, undefined);
  if (!(signal.$flags$ & AsyncSignalFlags.ASYNC_MODE)) {
    signal.$pull$();
  }
  if (toPull) {
    pullAll(toPull);
  }
};

export const pullAll = (toPull: DerivedSignal[]) => {
  for (let i = 0; i < toPull.length; i++) {
    toPull[i].$pull$();
  }
};

/** Resolve CHECK through the derived sources until one publishes a change. */
export const pullSourcesIfCheck = (signal: DerivedSignal) => {
  if (!(signal.$flags$ & ComputedSignalFlags.CHECK)) {
    return;
  }
  const sources = signal[_EFFECT_BACK_REF]?.get(EffectProperty.VNODE)?.backRef;
  if (!sources) {
    // A resumed signal has no source list, so the only safe answer is to recompute
    signal.$flags$ |= ComputedSignalFlags.INVALID;
  } else {
    const sourcesSnapshot = Array.from(sources);
    for (let i = 0; i < sourcesSnapshot.length; i++) {
      const source = sourcesSnapshot[i];
      if (isDerivedSource(source)) {
        if (source.$flags$ & AsyncSignalFlags.ASYNC_MODE) {
          if (source.$flags$ & ComputedSignalFlags.CHECK) {
            source.$pull$();
          }
        } else {
          try {
            source.$computeIfNeeded$();
          } catch (error) {
            // a thrown promise loads the source's code
            if (isPromise(error)) {
              error.then(undefined, () => (signal.$flags$ |= ComputedSignalFlags.PULL_FAILED));
            }
            throw error;
          }
        }
      }
      if (signal.$flags$ & ComputedSignalFlags.INVALID) {
        break;
      }
    }
  }
  signal.$flags$ &= ~ComputedSignalFlags.CHECK;
};

/** @internal */
export const isSerializerObj = <T extends { [SerializerSymbol]: (obj: any) => any }, S>(
  obj: unknown
): obj is CustomSerializable<T, S> => {
  return isObject(obj) && typeof (obj as any)[SerializerSymbol] === 'function';
};

export const getComputedSignalFlags = (
  serializationStrategy: SerializationStrategy
): SerializationSignalFlags | ComputedSignalFlags => {
  let flags = ComputedSignalFlags.INVALID;
  switch (serializationStrategy) {
    case 'auto':
      flags |= SerializationSignalFlags.SERIALIZATION_STRATEGY_AUTO;
      break;
    case 'never':
      flags |= SerializationSignalFlags.SERIALIZATION_STRATEGY_NEVER;
      break;
    case 'always':
      flags |= SerializationSignalFlags.SERIALIZATION_STRATEGY_ALWAYS;
      break;
  }
  return flags;
};
