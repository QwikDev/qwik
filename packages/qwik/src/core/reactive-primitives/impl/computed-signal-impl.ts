import { isBrowser, isDev, isServer } from '@qwik.dev/core/build';
import type { DomContainer } from '../../client/dom-container';
import type { PendingView } from '../../client/pending-view';
import { qwikDebugToString } from '../../debug';
import { modulepreloadAtLowPriority } from '../../preloader/bridge';
import { QError, qError } from '../../shared/error/error';
import { toBoundaryError } from '../../shared/error/error-handling';
import { isServerPlatform, toImportUrl } from '../../shared/platform/platform';
import type { QRLInternal } from '../../shared/qrl/qrl-class';
import { SubscriptionPatchChannel } from '../../shared/serdes/subscription-patch';
import type { Container } from '../../shared/types';
import { isPromise, maybeThen, retryOnPromise } from '../../shared/utils/promises';
import { qTest } from '../../shared/utils/qdev';
import type { SSRContainer } from '../../ssr/ssr-types';
import { activeView, invokeApply, newInvokeContext, tryGetInvokeContext } from '../../use/use-core';
import type { Tracker } from '../../use/use-task';
import { trackFn } from '../../use/utils/tracker';
import { _EFFECT_BACK_REF, type BackRef } from '../backref';
import { clearAllEffects, clearEffectSubscription } from '../cleanup';
import { getSubscriber } from '../subscriber';
import {
  AsyncSignalFlags,
  ComputeQRL,
  ComputedSignalFlags,
  EffectProperty,
  EffectSubscription,
  NEEDS_COMPUTATION,
  NOT_READY,
  SerializationSignalFlags,
  type ComputeCtx,
  type ComputedOptions,
} from '../types';
import {
  getEffectSerializationContainer,
  invalidateDerived,
  pullSourcesIfCheck,
  retryCompute,
  scheduleEffects,
  throwIfQRLNotResolved,
} from '../utils';
import { SignalImpl } from './signal-impl';
import { Brand, brandClass } from '../../shared/utils/brand';

const DEBUG = false;
// eslint-disable-next-line no-console
const log = (...args: any[]) => console.log('COMPUTED SIGNAL', ...args.map(qwikDebugToString));

/** Only execution state is private. All producers and their observers stay shared. */
export class PendingComputation<T> {
  $untrackedValue$: T = NEEDS_COMPUTATION;
  $flags$: number;
  $subscriber$: EffectSubscription;
  $deps$ = new Map<Set<EffectSubscription>, number>();
  declare $untrackedPending$?: boolean;
  declare $untrackedError$?: Error;
  declare $current$?: Job<T> | null;
  declare $jobs$?: Job<T>[];
  declare $disposed$?: boolean;
  declare $computationTimeoutId$?: ReturnType<typeof setTimeout>;
  declare $info$?: unknown;
  declare $infoVersion$?: number;
  declare $didInitialize$?: boolean;
  declare $shared$?: boolean;
  declare $wait$?: Promise<void>;
  declare $release$?: () => void;

  constructor(
    public $signal$: ComputedSignalImpl<T, any>,
    public $view$: PendingView
  ) {
    this.$flags$ = ($signal$.$flags$ & ~ComputedSignalFlags.CHECK) | ComputedSignalFlags.INVALID;
    this.$subscriber$ = new EffectSubscription($signal$, EffectProperty.VNODE);
    if ($signal$.$jobs$) {
      this.$jobs$ = [];
    }
  }
}

export type Computation<T> = ComputedSignalImpl<T, any> | PendingComputation<T>;

/** Retains job metadata and also serves as the argument for CTX_ARG compute functions */
export class Job<T> implements ComputeCtx<T> {
  /** First holds the compute promise and then the cleanup promise */
  $promise$: Promise<void> | null | void = null;
  $computationSettled$: boolean = false;
  $cleanupRequested$: boolean = false;
  $canWrite$: boolean = true;
  declare $record$?: PendingComputation<T>;
  declare $cleanups$: Parameters<ComputeCtx<T>['cleanup']>[0][] | undefined;
  declare $abortController$: AbortController | undefined;
  declare info: unknown;
  declare $infoVersion$: number | undefined;

  constructor(
    public $signal$: ComputedSignalImpl<T, any>,
    info: unknown,
    $infoVersion$: number | undefined
  ) {
    if (info !== undefined) {
      this.info = info;
      this.$infoVersion$ = $infoVersion$;
    }
  }

  track: Tracker = (obj: any, prop?: any) => {
    const signal = this.$signal$;
    if (signal.$disposed$ || this.$record$?.$disposed$) {
      throw qError(QError.computedSignalDisposed);
    }
    return trackFn(signal, signal.$container$, undefined, this.$record$?.$subscriber$)(obj, prop);
  };

  get abortSignal(): AbortSignal {
    const controller = (this.$abortController$ ||= new AbortController());
    if (this.$cleanupRequested$) {
      controller.abort();
    }
    return controller.signal;
  }

  /** Backward compatible cache method for resource */
  cache(): void {
    isDev &&
      console.error(
        'useResource cache() method does not do anything. Use `useComputed$` instead of `useResource$`; for polling use the `usePoll` hook from `@qwik.dev/utils`.'
      );
  }

  get previous(): T | undefined {
    const val = (this.$record$ ?? this.$signal$).$untrackedValue$;
    if (val !== NEEDS_COMPUTATION) {
      return val;
    }
  }

  // Arrow property so the compute function can destructure `cleanup` from the context.
  cleanup = (callback: () => void) => {
    if (typeof callback === 'function') {
      (this.$cleanups$ ||= []).push(callback);
    }
  };
}

/**
 * A signal which is computed from other signals.
 *
 * Sync compute functions resolve synchronously and every read they perform is auto-tracked. When
 * the compute function turns out to be async (it returned a promise), the signal lazily switches on
 * the async engine — jobs, `loading`, `error` — giving it the same API as an AsyncSignal.
 * Auto-tracking only covers reads before the first await point (the invoke context is lost after
 * it); later reads must use the ComputeCtx `track()`.
 *
 * @internal
 */
// TODO when we make core lazy async, lazy load the async engine part of this class
export class ComputedSignalImpl<T, S extends QRLInternal = ComputeQRL<T>>
  extends SignalImpl<T>
  implements BackRef
{
  /**
   * The compute function is stored here.
   *
   * Sync computed functions must be executed synchronously (because of this we need to eagerly
   * resolve the QRL during the mark dirty phase so that any call to it will be synchronous).
   */
  $computeQrl$: S;
  $flags$: number;
  [_EFFECT_BACK_REF]: Map<EffectProperty | string, EffectSubscription> | undefined = undefined;

  // Async engine state: only populated when the compute fn is async (ASYNC_MODE),
  // except $untrackedError$ which also captures sync compute throws
  declare $untrackedPending$: boolean | undefined;
  declare $untrackedError$: Error | undefined;
  declare $current$: Job<T> | null | undefined;
  declare $jobs$: Job<T>[] | undefined;
  declare $concurrency$: number | undefined;
  declare $timeoutMs$: number | undefined;
  declare $loadingEffects$: undefined | Set<EffectSubscription>;
  declare $errorEffects$: undefined | Set<EffectSubscription>;
  declare $disposed$: boolean | undefined;
  /**
   * The `q:seq` of the component whose hook created this signal; only that component disposes it.
   * After resume it is that seq's root id, so restoring the signal leaves the seq unrestored.
   */
  declare $ownerSeq$: unknown[] | number | undefined;
  declare $computationTimeoutId$: ReturnType<typeof setTimeout> | undefined;
  declare $info$: unknown | undefined;
  declare $infoVersion$: number | undefined;

  constructor(
    container: Container | null,
    fn: S,
    // We need a separate flag to know when the computation needs running because
    // we need the old value to know if effects need running after computation
    flags: number = ComputedSignalFlags.INVALID |
      SerializationSignalFlags.SERIALIZATION_STRATEGY_ALWAYS,
    options?: ComputedOptions<T>
  ) {
    // The value is used for comparison when signals trigger, which can only happen
    // when it was calculated before. Therefore we can pass whatever we like.
    super(container || tryGetInvokeContext()?.$container$, NEEDS_COMPUTATION);
    this.$computeQrl$ = fn;
    this.$flags$ = flags;
    if (!options) {
      return;
    }

    // Eagerly evaluate an initial value without clearing INVALID, so the compute still runs
    const initial = options.initial;
    if (initial !== undefined) {
      this.$untrackedValue$ = typeof initial === 'function' ? (initial as () => T)() : initial;
    }

    const concurrency = options.concurrency;
    if (concurrency !== undefined && concurrency >= 0 && concurrency !== 1) {
      this.$concurrency$ = concurrency;
      this.$jobs$ = [];
    }
    if (options.timeout) {
      this.$timeoutMs$ = options.timeout;
    }
    if (options.eagerCleanup) {
      this.$flags$ |= AsyncSignalFlags.EAGER_CLEANUP;
    }
    if (options.clientOnly) {
      // clientOnly can never resolve during SSR, so it must be async from the start
      this.$flags$ |= AsyncSignalFlags.CLIENT_ONLY | AsyncSignalFlags.ASYNC_MODE;
    }
  }

  /** Keep a running job and its existing subscriptions when the view wins. */
  $adopt$(record: PendingComputation<T>, inPlace = false) {
    if (this.$disposed$) {
      return this.$discard$(record);
    }
    record.$release$?.();
    const previous = this.$untrackedValue$;
    const pending = this.$untrackedPending$;
    const error = this.$untrackedError$;
    this.$stopJobs$(this);
    if (this.$container$) {
      clearAllEffects(this.$container$, this);
    }
    (this[_EFFECT_BACK_REF] ||= new Map()).set(EffectProperty.VNODE, record.$subscriber$);
    this.$flags$ = record.$flags$;
    this.$untrackedValue$ =
      inPlace && record.$untrackedPending$ ? previous : record.$untrackedValue$;
    this.$untrackedPending$ = record.$untrackedPending$;
    this.$untrackedError$ = record.$untrackedError$;
    this.$current$ = record.$current$;
    this.$jobs$ = record.$jobs$;
    this.$info$ = record.$info$;
    this.$infoVersion$ = record.$infoVersion$;
    this.$computationTimeoutId$ = record.$computationTimeoutId$;
    if (this.$current$) {
      this.$current$.$record$ = undefined;
    }
    if (this.$jobs$) {
      for (let i = 0; i < this.$jobs$.length; i++) {
        this.$jobs$[i].$record$ = undefined;
      }
    }
    if (previous !== this.$untrackedValue$ && this.$untrackedValue$ !== NEEDS_COMPUTATION) {
      scheduleEffects(this.$container$, this, this.$effects$);
    }
    if (!!pending !== !!this.$untrackedPending$) {
      scheduleEffects(this.$container$, this, this.$loadingEffects$);
    }
    if (error !== this.$untrackedError$) {
      scheduleEffects(this.$container$, this, this.$errorEffects$);
    }
  }

  $discard$(record: PendingComputation<T>) {
    record.$release$?.();
    record.$disposed$ = true;
    if (this.$container$) {
      clearEffectSubscription(this.$container$, record.$subscriber$);
    }
    this.$stopJobs$(record);
  }

  $record$(view: PendingView, shared = false) {
    let record = view.$computations$.get(this);
    if (!shared && record?.$shared$ && record.$current$?.$promise$) {
      view.$share$(record);
      record = undefined;
    }
    if (!record) {
      record = new PendingComputation(this, view);
      record.$shared$ = shared;
      view.$computations$.set(this, record);
      this.$pendingView$ = view;
      if (!shared) {
        const value = view.$splitReaders$(this.$effects$);
        const pending = view.$splitReaders$(this.$loadingEffects$);
        const error = view.$splitReaders$(this.$errorEffects$);
        if (value || pending || error) {
          this.$schedule$(record);
        }
      }
    }
    return record;
  }

  private $schedule$(record: PendingComputation<T>) {
    queueMicrotask(() => {
      if (record.$view$.$computations$.get(this) === record) {
        this.$pullPending$(record);
      }
    });
  }

  $accepts$(
    view: PendingView,
    effect: EffectSubscription,
    pending: boolean | undefined,
    effects: Set<EffectSubscription>
  ) {
    const record = view.$computations$.get(this);
    if (view.$committing$ && record) {
      return false;
    }
    if (record?.$subscriber$ === effect) {
      if (
        pending !== false &&
        (!record.$deps$.has(effects) || record.$deps$.get(effects) !== view.$versions$.get(effects))
      ) {
        record.$flags$ |= ComputedSignalFlags.INVALID;
        if (record.$flags$ & AsyncSignalFlags.ASYNC_MODE) {
          this.$schedule$(record);
        } else {
          this.$pullPending$(record);
        }
      }
      return false;
    }
    return !pending;
  }

  $shouldAdopt$(record: PendingComputation<T>, shown: boolean) {
    return (
      (shown || !!(record.$shared$ && record.$wait$)) &&
      (record.$untrackedValue$ !== NEEDS_COMPUTATION ||
        !!record.$current$ ||
        !!record.$untrackedError$ ||
        !!record.$infoVersion$)
    );
  }

  $observe$(
    view: PendingView,
    effect: EffectSubscription,
    effects: Set<EffectSubscription>,
    different: boolean
  ) {
    const record = view.$computations$.get(this);
    if (record?.$subscriber$ === effect) {
      record.$deps$.set(effects, view.$versions$.get(effects) ?? 0);
      if (different && record.$shared$) {
        record.$shared$ = false;
        record.$release$?.();
      }
    } else if (different) {
      this.$record$(view);
    }
  }

  private $writeState$(): Computation<T> {
    const view = activeView();
    return view ? this.$record$(view) : this;
  }

  clear(): void {
    this.$writeState$().$untrackedValue$ = NEEDS_COMPUTATION;
    this.invalidate();
  }

  invalidate(info?: unknown) {
    if (this.$disposed$) {
      return;
    }
    const state = this.$writeState$();
    if (arguments.length) {
      state.$info$ = info;
      state.$infoVersion$ = (state.$infoVersion$ ?? 0) + 1;
    }
    if (state === this) {
      invalidateDerived(this);
      return;
    }
    state.$flags$ |= ComputedSignalFlags.INVALID;
    if (!(state.$flags$ & AsyncSignalFlags.ASYNC_MODE)) {
      this.$pullPending$(state);
    }
  }

  $pullPending$(state: Computation<T>) {
    retryCompute(this, () => this.$computeIfNeeded$(state));
  }

  /** Recompute sync signals and check async sources without starting their jobs. */
  $pull$(): void {
    const compute =
      this.$flags$ & AsyncSignalFlags.ASYNC_MODE
        ? () => {
            if (this.$flags$ & ComputedSignalFlags.CHECK) {
              const { $chunk$, resolved } = this.$computeQrl$;
              const element = (this.$container$ as DomContainer | null)?.element;
              if ($chunk$ && !resolved && element && (qTest ? !isServerPlatform() : isBrowser)) {
                modulepreloadAtLowPriority(element.ownerDocument, toImportUrl(element, $chunk$));
              }
              pullSourcesIfCheck(this);
            }
          }
        : this.$computeIfNeeded$;
    retryCompute(this, compute);
  }

  private $state$(status = false): Computation<T> {
    const view = this.$pendingView$ ?? activeView();
    if (!view) {
      return this;
    }
    const record = view.$computations$.get(this);
    if (activeView() !== view) {
      if (record?.$shared$ && record.$current$?.$promise$) {
        if (status) {
          return record;
        }
        // A can continue once a late dependency makes this run private.
        throw (record.$wait$ ||= new Promise<void>((resolve) => (record.$release$ = resolve)));
      }
      return this;
    }
    if (!record && this.$flags$ & ComputedSignalFlags.INVALID && !this.$current$?.$promise$) {
      return this.$record$(view, true);
    }
    return record ?? this;
  }

  /**
   * Read the value, subscribing if in a tracking context. Triggers computation if needed.
   *
   * Setting the value will mark the signal as not loading and clear any error, and prevent any
   * pending computations from writing their results.
   *
   * If you want to set the value without affecting loading or error state, set `untrackedValue`
   * instead and make sure to trigger effects manually if needed.
   *
   * If you want to abort pending computations when setting, you have to call `abort()` manually.
   */
  override get value(): T {
    try {
      return super.value;
    } catch (err) {
      if (err === NOT_READY) {
        // The reader reruns once a value arrives.
        this.$subscribe$();
      }
      throw err;
    }
  }

  override set value(value: T) {
    const state = this.$writeState$();
    state.$flags$ &= ~ComputedSignalFlags.INVALID;
    this.$error$(undefined, state);
    if (state.$flags$ & AsyncSignalFlags.ASYNC_MODE) {
      this.$pending$(false, state);
      state.$info$ = undefined;
      // Prevent pending computations from overwriting this value
      if (state.$jobs$) {
        for (let i = 0; i < state.$jobs$.length; i++) {
          state.$jobs$[i].$canWrite$ = false;
        }
      } else if (state.$current$) {
        state.$current$.$canWrite$ = false;
      }
    }
    this.$publish$(value, state);
  }

  override $readValue$() {
    const state = this.$state$();
    this.$computeIfNeeded$(state);
    if (state.$current$?.$promise$) {
      if (state.$untrackedValue$ === NEEDS_COMPUTATION || (qTest ? isServerPlatform() : isServer)) {
        DEBUG && log('Throwing promise while computing initial value', this);
        throw state.$current$?.$promise$;
      }
      DEBUG &&
        log('Returning stale value', state.$untrackedValue$, 'while computing', state.$current$);
      return state.$untrackedValue$;
    }
    if (state.$untrackedError$) {
      DEBUG && log('Throwing error while reading value', this);
      throw state.$untrackedError$;
    }
    // For clientOnly signals without initial value during SSR, throw if trying to read value
    // During SSR, clientOnly signals are skipped, so there's no computed value available
    if (
      (qTest ? isServerPlatform() : isServer) &&
      state.$flags$ & AsyncSignalFlags.CLIENT_ONLY &&
      state.$untrackedValue$ === NEEDS_COMPUTATION
    ) {
      throw qError(QError.asyncClientOnlyValueDuringSSR);
    }
    if (state.$untrackedValue$ === NEEDS_COMPUTATION) {
      // Nothing can compute a value now, e.g. a cancelled loader or an input waiting for one.
      throw NOT_READY;
    }
    return state.$untrackedValue$;
  }

  /**
   * Loading is true if the signal is still waiting for the promise to resolve, false if the promise
   * has resolved or rejected (or the compute function is synchronous).
   *
   * Accessing `.pending` will trigger computation if needed, since it's often used like
   *
   * ```ts
   * signal.pending ? <Loading /> : signal.value
   * ```
   */
  get pending(): boolean {
    const signal = this.$readState$();
    this.$subscribe$(SubscriptionPatchChannel.Pending);
    return !!signal.$untrackedPending$;
  }

  private $readState$() {
    const signal = this.$state$(true);
    if (!signal.$untrackedPending$ || signal.$current$) {
      this.$computeIfNeeded$(signal);
    }
    if ((qTest ? isServerPlatform() : isServer) && signal.$current$?.$promise$) {
      throw signal.$current$.$promise$;
    }
    return signal;
  }

  set untrackedPending(value: boolean) {
    this.$pending$(value, this.$writeState$());
  }

  private $pending$(value: boolean, state: Computation<T>) {
    if (value !== !!state.$untrackedPending$) {
      state.$untrackedPending$ = value;
      DEBUG && log('Set untrackedPending', value);
      scheduleEffects(this.$container$, this, this.$loadingEffects$, state !== this);
    }
  }

  get untrackedPending(): boolean {
    return !!this.$readState$().$untrackedPending$;
  }

  /** @deprecated Use `pending` instead */
  get loading(): boolean {
    return this.pending;
  }

  /** @deprecated Use `untrackedPending` instead */
  get untrackedLoading(): boolean {
    return this.untrackedPending;
  }

  set untrackedLoading(value: boolean) {
    this.untrackedPending = value;
  }

  /**
   * The error the compute function threw or rejected with.
   *
   * Accessing .error will trigger computation if needed, since it's often used like
   *
   * ```ts
   * signal.error ? <Failed /> : signal.value
   * ```
   */
  get error(): Error | undefined {
    const signal = this.$readState$();
    this.$subscribe$(SubscriptionPatchChannel.Error);
    return signal.$untrackedError$;
  }

  set untrackedError(value: Error | undefined) {
    this.$error$(value, this.$writeState$());
  }

  private $error$(value: Error | undefined, state: Computation<T>) {
    if (value !== state.$untrackedError$) {
      state.$untrackedError$ = value;
      scheduleEffects(this.$container$, this, this.$errorEffects$, state !== this);
    }
  }

  get untrackedError() {
    return this.$readState$().$untrackedError$;
  }

  $setInvalid$(allowRecalc: boolean): void {
    if (this.$disposed$) {
      return;
    }
    this.$flags$ |= ComputedSignalFlags.INVALID;
    if (allowRecalc && this.$hasSubscribers$()) {
      // compute in next microtask
      Promise.resolve().then(() => this.$computeIfNeeded$());
    }
  }

  /** Abort the current computation and run cleanups if needed. */
  abort(reason?: any): void {
    if (this.$current$) {
      this.$requestCleanups$(this.$current$, reason);
    }
  }

  /** Schedule eager cleanup on next macro task if no subscribers remain. */
  $scheduleEagerCleanup$(): void {
    if (!(this.$flags$ & AsyncSignalFlags.EAGER_CLEANUP) || this.$hasSubscribers$()) {
      return;
    }
    if (!(qTest ? !isServerPlatform() : isBrowser)) {
      return;
    }
    setTimeout(() => {
      if (!this.$hasSubscribers$()) {
        this.abort();
      }
    });
  }

  /** Wait for the computation selected before the first retry. */
  async promise(): Promise<void> {
    let signal!: Computation<T>;
    await retryOnPromise(() => {
      signal ??= this.$state$();
      return this.$computeIfNeeded$(signal);
    });
    while (signal.$current$?.$promise$) {
      await signal.$current$.$promise$;
    }
  }

  /** Run the computation if needed */
  $computeIfNeeded$(state: Computation<T> = this): void {
    if (state.$disposed$ || this.$disposed$) {
      return;
    }
    if (state === this) {
      pullSourcesIfCheck(this);
    }
    if (state.$flags$ & ComputedSignalFlags.INVALID) {
      this.$compute$(state);
      if (state instanceof PendingComputation && state.$shared$ && !state.$current$?.$promise$) {
        state.$view$.$share$(state);
      }
    }
  }

  private $compute$(state: Computation<T>): void {
    if (state.$flags$ & AsyncSignalFlags.ASYNC_MODE) {
      return this.$computeAsync$(state);
    }
    const computeQrl = this.$computeQrl$;
    throwIfQRLNotResolved(computeQrl);

    // The previous compute's cleanups run before the new compute, like the async engine
    const prevJob = state.$current$;
    if (prevJob && !prevJob.$cleanupRequested$) {
      prevJob.$cleanupRequested$ = true;
      prevJob.$abortController$?.abort();
      this.$runCleanupCallbacks$(prevJob);
    }
    const running = new Job<T>(this, state.$info$, state.$infoVersion$);
    if (state instanceof PendingComputation) {
      running.$record$ = state;
    }
    state.$current$ = running;

    let result: T | Promise<T>;
    try {
      result = this.$invokeComputeFn$(computeQrl.resolved as Function, running);
    } catch (err) {
      // A thrown promise is a retry request
      if (isPromise(err)) {
        throw err;
      }
      // A missing input leaves this computed invalid; its value read throws NOT_READY
      if (err === NOT_READY) {
        return;
      }
      this.$finishSync$(running, state);
      this.$setError$(running, err);
      return;
    }
    if (isPromise(result)) {
      state.$flags$ = (state.$flags$ | AsyncSignalFlags.ASYNC_MODE) & ~ComputedSignalFlags.INVALID;
      running.$promise$ = this.$settleComputation$(running, result);
      return;
    }
    this.$finishSync$(running, state);
    this.$publish$(result, state);
  }

  private $finishSync$(running: Job<T>, state: Computation<T>) {
    if (running.$infoVersion$ === state.$infoVersion$) {
      state.$info$ = undefined;
    }
    state.$flags$ &= ~ComputedSignalFlags.INVALID;
    running.$computationSettled$ = true;
  }

  /**
   * Invoke the compute fn with the ComputeCtx argument. CTX_ARG signals (createAsyncQrl,
   * useResource$) only track via its explicit track(). Computeds auto-track every synchronous read
   * instead; after the first await they must use the explicit track() too.
   */
  $invokeComputeFn$(fn: Function, job: Job<T>): T | Promise<T> {
    if (this.$disposed$ || job.$record$?.$disposed$) {
      throw qError(QError.computedSignalDisposed);
    }
    const computeFn = fn as (job: Job<T>) => T;
    if (this.$flags$ & AsyncSignalFlags.CTX_ARG) {
      // Strip the ambient effect subscriber: these compute fns track only via their track()
      let iCtx = tryGetInvokeContext();
      if (iCtx?.$effectSubscriber$) {
        iCtx = { ...iCtx, $effectSubscriber$: undefined };
      }
      return invokeApply(iCtx, computeFn, [job]);
    }
    const container = (this.$container$ ||= tryGetInvokeContext()?.$container$ || null);
    const subscriber = job.$record$?.$subscriber$ ?? getSubscriber(this, EffectProperty.VNODE);
    job.$record$?.$deps$.clear();
    if (container) {
      clearEffectSubscription(container, subscriber);
    }
    const ctx = newInvokeContext();
    const isOnServer = qTest ? isServerPlatform() : isServer;
    ctx.$container$ =
      (isOnServer && __EXPERIMENTAL__.pendingBoundary
        ? getEffectSerializationContainer(tryGetInvokeContext()?.$container$, container)
        : container) || undefined;
    ctx.$effectSubscriber$ = subscriber;
    return invokeApply(ctx, computeFn, [job]);
  }

  /** Start an async computation (the async engine; assumes the INVALID flag is set) */
  $computeAsync$(state: Computation<T> = this): void {
    // Skip computation on SSR for clientOnly signals
    if ((qTest ? isServerPlatform() : isServer) && state.$flags$ & AsyncSignalFlags.CLIENT_ONLY) {
      // We must pretend to load, and register as a listener for the captures
      state.$untrackedPending$ = true;
      (this.$container$ as SSRContainer)?.serializationCtx.$eagerResume$.add(this);
      return;
    }

    // Clear flag here to make sure the cleanups don't start another compute
    state.$flags$ &= ~ComputedSignalFlags.INVALID;

    const current = state.$current$;
    if (current) {
      this.$requestCleanups$(current);
    }

    const limit = this.$concurrency$ === 0 ? Number.POSITIVE_INFINITY : (this.$concurrency$ ?? 1);
    // We only have $jobs$[] when concurrency != 1
    if (state.$jobs$ ? state.$jobs$.length >= limit : current?.$promise$) {
      DEBUG && log(`Concurrency limit ${limit} reached, not starting new computation`);
      // We requested cleanups for all the previous jobs, once one finishes it will be removed from the jobs array and trigger computeIfNeeded
      // Restore invalid state
      state.$flags$ |= ComputedSignalFlags.INVALID;
      return;
    }

    DEBUG && log('Starting new async computation');

    // We put the actual computation in a separate method so we can easily retain the promise
    const infoVersion = state.$infoVersion$;
    const running = new Job<T>(this, state.$info$, infoVersion);
    if (state instanceof PendingComputation) {
      running.$record$ = state;
    }
    state.$current$ = running;
    if (state.$jobs$) {
      state.$jobs$.push(running);
    }
    const promise = this.$settleComputation$(running);
    if (!running.$computationSettled$) {
      running.$promise$ = promise;
    }
  }

  $publish$(value: T, state: Computation<T>) {
    this.$error$(undefined, state);
    if (state.$untrackedValue$ !== value) {
      state.$untrackedValue$ = value;
      scheduleEffects(this.$container$, this, this.$effects$, state !== this);
    }
  }

  async $settleComputation$(running: Job<T>, first?: Promise<T>): Promise<void> {
    let fn = this.$computeQrl$.resolved;
    if (!fn) {
      // QRL resolution is async — we have to publish loading=true before awaiting so
      // subscribers know the value isn't ready yet.
      this.$pending$(true, running.$record$ ?? this);
      try {
        fn = await this.$computeQrl$.resolve();
      } catch (err) {
        running.$computationSettled$ = true;
        running.$promise$ = null;
        if (running === (running.$record$ ?? this).$current$) {
          this.$pending$(false, running.$record$ ?? this);
        }
        this.$container$?.handleError(err, null);
        return;
      }
      if (
        this.$disposed$ ||
        running.$record$?.$disposed$ ||
        running.$abortController$?.signal.aborted
      ) {
        DEBUG && log('Computation aborted before it started');
        running.$computationSettled$ = true;
        running.$promise$ = null;
        return;
      }
    }

    if (!first && this.$timeoutMs$) {
      (running.$record$ ?? this).$computationTimeoutId$ = setTimeout(() => {
        const error = new Error(`timeout ${this.$timeoutMs$}ms`);
        this.$setError$(running, error);
        running.$abortController$?.abort(error);
      }, this.$timeoutMs$);
    }

    try {
      const valuePromise = retryOnPromise(() => {
        if (!first) {
          return running.$signal$.$invokeComputeFn$(fn as Function, running);
        }
        const initial = first;
        first = undefined;
        return initial;
      });
      let value: T;
      if (isPromise(valuePromise)) {
        this.$pending$(true, running.$record$ ?? this);
        value = await valuePromise;
      } else {
        value = valuePromise;
      }

      running.$computationSettled$ = true;
      running.$promise$ = null;

      if (running.$canWrite$) {
        const jobs = (running.$record$ ?? this).$jobs$;
        if (jobs) {
          for (let i = jobs.indexOf(running); i > 0; i--) {
            jobs[i - 1].$canWrite$ = false;
          }
        }
        DEBUG && log('Promise resolved', value);
        this.$publish$(value, running.$record$ ?? this);
      }
    } catch (err) {
      running.$computationSettled$ = true;
      running.$promise$ = null;
      DEBUG && log('Error caught in promise.catch', err);
      running.$signal$.$setError$(running, err);
    }

    const owner = running.$record$ ?? this;
    if (running === owner.$current$ && !owner.$disposed$) {
      clearTimeout(owner.$computationTimeoutId$);
      if (running.$infoVersion$ === owner.$infoVersion$) {
        owner.$info$ = undefined;
      }

      if (owner.$flags$ & ComputedSignalFlags.INVALID) {
        DEBUG && log('Computation finished but signal is invalid, re-running');
        // we became invalid again while running, so we need to re-run the computation to get the new promise
        this.$computeIfNeeded$(owner);
      } else {
        this.$pending$(false, owner);
        if (owner instanceof PendingComputation && owner.$shared$) {
          owner.$view$.$share$(owner);
        }
      }
    }
  }

  /**
   * Sets the error from the given job. We only accept errors from the current job and we ignore
   * AbortErrors.
   */
  $setError$(job: Job<T>, error: unknown): void {
    const state = job.$record$ ?? this;
    if (job !== state.$current$ || !job.$canWrite$) {
      return;
    }
    job.$canWrite$ = false;
    if ((error instanceof Error && error.name === 'AbortError') || error === NOT_READY) {
      // A cancellation or a missing input is not an actual error
      return;
    }
    this.$error$(toBoundaryError(error), state);
    // Job failures should be rare and require retrying
    state.$untrackedValue$ = NEEDS_COMPUTATION;
  }

  /** Permanently stop computations; keep this cross-package name stable. */
  $dispose(): void {
    if (this.$disposed$) {
      return;
    }
    this.$disposed$ = true;
    this.$flags$ &= ~ComputedSignalFlags.DIRTY_FLAGS;
    this.$stopJobs$(this);
    if (this.$container$) {
      clearAllEffects(this.$container$, this);
    }
  }

  private $stopJobs$(state: Computation<T>) {
    clearTimeout(state.$computationTimeoutId$);
    const jobs = new Set(state.$jobs$);
    if (state.$current$) {
      jobs.add(state.$current$);
    }
    for (const job of jobs) {
      job.$canWrite$ = false;
      this.$requestCleanups$(job);
    }
  }

  /** Clean computations after SSR while preserving dependencies for serialization. */
  async $destroy$() {
    clearTimeout(this.$computationTimeoutId$);
    const current = this.$current$;
    this.abort();
    if (this.$jobs$) {
      await Promise.all(this.$jobs$.map((job) => job.$promise$));
    } else {
      await current?.$promise$;
    }
  }

  private $hasSubscribers$(): boolean {
    return !!(this.$effects$?.size || this.$loadingEffects$?.size || this.$errorEffects$?.size);
  }

  $requestCleanups$(job: Job<T>, reason?: any) {
    if (job.$cleanupRequested$) {
      return;
    }
    DEBUG && log('Requesting cleanups for job', job);
    job.$cleanupRequested$ = true;
    job.$abortController$?.abort(reason);
    job.$promise$ = maybeThen(job.$promise$, () => this.$runCleanups$(job));
  }
  /** Run a job's cleanup callbacks, returning a promise when any of them are async. */
  $runCleanupCallbacks$(job: Job<T>): Promise<void> | undefined {
    const cleanups = job.$cleanups$;
    const onError = (err: any) => {
      const handleError = this.$container$?.handleError;
      if (handleError) {
        handleError(err, null!);
      } else {
        console.error('Error in async signal cleanup', err);
      }
    };
    let promiseChain: Promise<void> | undefined = undefined;
    if (cleanups) {
      DEBUG && log('cleanup start for real', job);
      // Keep this sync-ish so sync functions run immediately.
      for (let i = 0; i < cleanups.length; i++) {
        const cleanup = cleanups[i];
        try {
          const result = cleanup();
          if (isPromise(result)) {
            promiseChain = (promiseChain ? promiseChain.then(() => result) : result).catch(onError);
          }
        } catch (err) {
          onError(err);
        }
      }
      cleanups.length = 0;
    }
    return promiseChain;
  }

  /** Clean up and trigger signal compute once complete */
  $runCleanups$(job: Job<T>) {
    DEBUG && log('cleanup start', job);
    const onDone = () => {
      job.$promise$ = null;
      DEBUG && log('cleanup finished', job);
      // Now trigger compute
      const state = job.$record$ ?? this;
      const jobs = state.$jobs$;
      if (jobs) {
        const idx = jobs.indexOf(job);
        if (idx !== -1) {
          jobs.splice(idx, 1);
        }
      }
      if (state.$current$ === job || jobs) {
        this.$computeIfNeeded$(state);
      }
    };
    return maybeThen(this.$runCleanupCallbacks$(job), onDone);
  }
}
brandClass(ComputedSignalImpl, Brand.ComputedSignal);
