import type { Task, Tracker } from '../use/use-task';
import type { SubscriptionData } from './subscription-data';
import type { SignalImpl } from './impl/signal-impl';
import type { QRLInternal } from '../shared/qrl/qrl-class';
import type { SerializerSymbol } from '../shared/serdes/verify';
import type { ComputedFn } from '../use/use-computed';
import { EffectProperty, type Container, type SerializationStrategy } from '../shared/types';
import type { VNode } from '../shared/vnode/vnode';
import type { ISsrNode } from '../ssr/ssr-types';
import type { PropsProxy } from '../shared/jsx/props-proxy';
import { Brand, brandClass } from '../shared/utils/brand';
import { qwikSymbol } from '../shared/singletons';

/**
 * # ================================
 *
 * Signal Types
 *
 * # ================================
 */

/**
 * Special value used to mark that a given signal needs to be computed. This is essentially a
 * "marked as dirty" flag.
 *
 * @internal
 */
export const NEEDS_COMPUTATION: any = /*#__PURE__*/ qwikSymbol('invalid');

/** Thrown by a read with no value to give; the reader stays subscribed and reruns on a change. */
export const NOT_READY: any = /*#__PURE__*/ qwikSymbol('notReady');

export type ComputeQRL<T> = QRLInternal<ComputedFn<T>>;
export type ComputeCtx<T = unknown> = {
  /**
   * Track reactive reads so the computation re-runs when they change. Computed functions track
   * synchronous reads automatically, but after the first `await` the tracking context is lost, so
   * later reads must go through `track()`.
   */
  readonly track: Tracker;
  /**
   * Register a cleanup callback to be called when the async computation is aborted or completed.
   * The next invocation will await the previous cleanup. If you do not want this, do not return a
   * Promise.
   */
  cleanup: (callback: () => void | Promise<void>) => void;
  /**
   * A lazily created AbortSignal, for interrupting the async computation when needed, e.g. when the
   * component is unmounted or the computation is invalidated. Pass it to `fetch` or other APIs that
   * support it to ensure that unnecessary work is not performed.
   */
  readonly abortSignal: AbortSignal;
  /** The result of the previous computation, if any */
  readonly previous: T | undefined;
  /** Extra info passed to `invalidate(info)` for this computation, if any. */
  readonly info?: unknown;
};
/** @deprecated Use `ComputeQRL` instead. */
export type AsyncQRL<T> = ComputeQRL<T>;

/** @public */
export interface ComputedOptions<T = unknown> {
  serializationStrategy?: SerializationStrategy;
  container?: Container;
  /** Like useSignal's `initial`; prevents the throw on first read when uninitialized */
  initial?: Awaited<T> | (() => Awaited<T>);
  /**
   * Maximum number of concurrent computations. Use `0` for unlimited.
   *
   * Defaults to `1`.
   */
  concurrency?: number;
  /**
   * When subscribers drop to 0, run cleanup in the next tick, instead of waiting for the function
   * inputs to change.
   *
   * Defaults to `false`, meaning cleanup happens only when inputs change.
   */
  eagerCleanup?: boolean;
  /**
   * When true, the async computation is postponed to the browser. On SSR, the signal remains
   * INVALID and does not execute the function. On the client, it will compute on first read.
   *
   * Defaults to `false`.
   */
  clientOnly?: boolean;
  /**
   * Maximum time in milliseconds to wait for the async computation to complete. If exceeded, the
   * computation is aborted and an error is thrown.
   *
   * If `0`, no timeout is applied.
   *
   * Defaults to `0`.
   */
  timeout?: number;
}

/**
 * @deprecated Use `ComputedOptions` instead.
 * @public
 */
export type AsyncSignalOptions<T> = ComputedOptions<T>;

export const enum ComputedSignalFlags {
  /** A direct source changed: must recompute on next read (DIRTY) */
  INVALID = 1,
  /** The next compute must notify even from NEEDS_COMPUTATION */
  SOURCE_CHANGED = 2,
  /** A transitive source changed: pull sources before deciding to recompute (maybe dirty) */
  CHECK = 128,
  /** The code of a source failed to load, so the next change must walk this CHECK node again */
  PULL_FAILED = 256,
  /** The compute fn is running synchronously */
  COMPUTING = 2048,
  /** Runtime dirty state; never serialized */
  DIRTY_FLAGS = INVALID | SOURCE_CHANGED | CHECK | PULL_FAILED,
}

export const enum SerializationSignalFlags {
  SERIALIZATION_STRATEGY_NEVER = 8,
  SERIALIZATION_STRATEGY_ALWAYS = 16,
  SERIALIZATION_STRATEGY_AUTO = SERIALIZATION_STRATEGY_NEVER | SERIALIZATION_STRATEGY_ALWAYS,
  SERIALIZATION_ALL_STRATEGIES = SERIALIZATION_STRATEGY_NEVER | SERIALIZATION_STRATEGY_ALWAYS,
}

export const enum AsyncSignalFlags {
  EAGER_CLEANUP = 32,
  CLIENT_ONLY = 64,
  /** The compute fn is async: the async engine (jobs, loading, error) is active */
  ASYNC_MODE = 512,
  /** Invoke the compute fn AsyncSignal-style: pass the ComputeCtx argument, no auto-tracking */
  CTX_ARG = 1024,
}

export type AllSignalFlags = ComputedSignalFlags | SerializationSignalFlags | AsyncSignalFlags;

/**
 * Effect is something which needs to happen (side-effect) due to signal value change.
 *
 * There are three types of effects:
 *
 * - `Task`: `useTask`, `useVisibleTask`, `useResource`
 * - `VNode` and `ISsrNode`: Either a component or `<Signal>`
 * - `Signal2`: A derived signal which contains a computation function.
 */
export type Consumer = Task | VNode | SignalImpl | ISsrNode;

/**
 * An effect consumer plus type of effect, back references to producers and additional data
 *
 * An effect can be trigger by one or more of signal inputs. The first step of re-running an effect
 * is to clear its subscriptions so that the effect can re add new set of subscriptions. In order to
 * clear the subscriptions we need to store them here.
 *
 * Imagine you have effect such as:
 *
 * ```
 * function effect1() {
 *   console.log(signalA.value ? signalB.value : 'default');
 * }
 * ```
 *
 * In the above case the `signalB` needs to be unsubscribed when `signalA` is falsy. We do this by
 * always clearing all of the subscriptions
 *
 * The `EffectSubscription` stores
 *
 * ```
 * subscription1 = [effectConsumer1, EffectProperty.COMPONENT, Set[(signalA, signalB)]];
 * ```
 *
 * The `signal1` and `signal2` back references are needed to "clear" existing subscriptions.
 *
 * Both `signalA` as well as `signalB` will have a reference to `subscription` to the so that the
 * effect can be scheduled if either `signalA` or `signalB` triggers. The `subscription1` is shared
 * between the signals.
 *
 * The second position `EffectProperty|string` store the property name of the effect.
 *
 * - Property name of the VNode
 * - `EffectProperty.COMPONENT` if component
 * - `EffectProperty.VNODE` if VNode
 *
 * @internal
 */
export class EffectSubscription {
  declare $ssrSegmentId$?: number;

  declare consumer: Consumer;
  declare property: EffectProperty | string;
  declare backRef: Set<EffectBackRef> | null;
  declare data: SubscriptionData | null;

  constructor(
    consumer: Consumer,
    property: EffectProperty | string,
    backRef: Set<EffectBackRef> | null = null,
    data: SubscriptionData | null = null
  ) {
    this.consumer = consumer;
    this.property = property;
    this.backRef = backRef;
    this.data = data;
  }
}
brandClass(EffectSubscription, Brand.EffectSubscription);

export type EffectBackRef = SignalImpl | StoreTarget | PropsProxy;

export { EffectProperty } from '../shared/types';

/** The subscription of a computed for its last complete run, kept until a new run completes. */
export const LAST_RUN = '<';

/** @public */
export type SerializerArgObject<T, S> = {
  /**
   * This will be called with initial or serialized data to reconstruct an object. If no
   * `initialData` is provided, it will be called with `undefined`.
   *
   * This must not return a Promise.
   */
  deserialize: (data: Awaited<S>) => T;
  /** The initial value to use when deserializing. */
  initial?: S | undefined;
  /**
   * This will be called with the object to get the serialized data. You can return a Promise if you
   * need to do async work.
   *
   * The result may be anything that Qwik can serialize.
   *
   * If you do not provide it, the object will be serialized as `undefined`. However, if the object
   * has a `[SerializerSymbol]` property, that will be used as the serializer instead.
   */
  serialize?: (obj: T) => S;
};

/**
 * Serialize and deserialize custom objects.
 *
 * If you need to use scoped state, you can pass a function instead of an object. The function will
 * be called with the current value, and you can return a new value.
 *
 * @public
 */
export type SerializerArg<T, S> =
  | SerializerArgObject<T, S>
  | (() => SerializerArgObject<T, S> & {
      /**
       * This gets called when reactive state used during `deserialize` changes. You may mutate the
       * current object, or return a new object.
       *
       * If it returns a value, that will be used as the new value, and listeners will be triggered.
       * If no change happened, don't return anything.
       *
       * If you mutate the current object, you must return it so that it will trigger listeners.
       */
      update?: (current: T) => T | void;
    });

export type CustomSerializable<T extends { [SerializerSymbol]: (obj: any) => any }, S> = {
  [SerializerSymbol]: (obj: T) => S;
};

/**
 * # ================================
 *
 * Store Types
 *
 * # ================================
 */

export const STORE_TARGET: unique symbol = /*#__PURE__*/ qwikSymbol('store.target');
export const STORE_HANDLER: unique symbol = /*#__PURE__*/ qwikSymbol('store.handler');
/** @internal */
export const STORE_ALL_PROPS: unique symbol = /*#__PURE__*/ qwikSymbol('store.all');

export type StoreTarget = Record<string | symbol, any>;

/** @internal */
export const enum StoreFlags {
  NONE = 0,
  RECURSIVE = 1,
  IMMUTABLE = 2,
}
