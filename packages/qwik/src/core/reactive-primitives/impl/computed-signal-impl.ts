import { isBrowser, isDev, isServer } from '@qwik.dev/core/build';
import type { DomContainer } from '../../client/dom-container';
import type { ClientContainer } from '../../client/types';
import { qwikDebugToString } from '../../debug';
import { modulepreloadAtLowPriority } from '../../preloader/bridge';
import { assertTrue } from '../../shared/error/assert';
import { QError, qError } from '../../shared/error/error';
import { toBoundaryError } from '../../shared/error/error-handling';
import { isServerPlatform, toImportUrl } from '../../shared/platform/platform';
import type { QRLInternal } from '../../shared/qrl/qrl-class';
import { SubscriptionPatchChannel } from '../../shared/serdes/subscription-patch';
import type { Container } from '../../shared/types';
import { isPromise, maybeThen, retryOnPromise } from '../../shared/utils/promises';
import { qTest } from '../../shared/utils/qdev';
import type { ValueOrPromise } from '../../shared/utils/types';
import type { SSRContainer } from '../../ssr/ssr-types';
import { isSameContainer } from '../../shared/utils/container';
import { invokeApply, newInvokeContext, tryGetInvokeContext } from '../../use/use-core';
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
  addEffect,
  getEffectSerializationContainer,
  invalidateDerived,
  moveEffects,
  pullSourcesIfCheck,
  scheduleEffects,
  throwIfQRLNotResolved,
} from '../utils';
import { SignalImpl } from './signal-impl';
import { Brand, brandClass } from '../../shared/utils/brand';

const DEBUG = false;
// eslint-disable-next-line no-console
const log = (...args: any[]) => console.log('COMPUTED SIGNAL', ...args.map(qwikDebugToString));

const isSettled = (copy: ComputedSignalImpl<any, any>) =>
  !(copy.$flags$ & ComputedSignalFlags.DIRTY_FLAGS) && !copy.$current$?.$promise$;

/** Retains job metadata and also serves as the argument for CTX_ARG compute functions */
export class Job<T> implements ComputeCtx<T> {
  /** First holds the compute promise and then the cleanup promise */
  $promise$: Promise<void> | null | void = null;
  $computationSettled$: boolean = false;
  $cleanupRequested$: boolean = false;
  $canWrite$: boolean = true;
  declare $track$: Tracker | undefined;
  declare $cleanups$: Parameters<ComputeCtx<T>['cleanup']>[0][] | undefined;
  declare $abortController$: AbortController | undefined;
  declare info: unknown;
  declare $infoVersion$: number | undefined;

  constructor(
    readonly $signal$: ComputedSignalImpl<T, any>,
    info: unknown,
    $infoVersion$: number | undefined
  ) {
    if (info !== undefined) {
      this.info = info;
      this.$infoVersion$ = $infoVersion$;
    }
  }

  get track(): Tracker {
    if (!this.$track$) {
      const track = trackFn(this.$signal$, this.$signal$.$container$);
      this.$track$ = (obj: any, prop?: any) => {
        if (this.$signal$.$disposed$) {
          throw qError(QError.computedSignalDisposed);
        }
        return track(obj, prop);
      };
    }
    return this.$track$;
  }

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
    const val = this.$signal$.$untrackedValue$;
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

  /** The same computation, without the value and the subscribers. */
  $copy$(): ComputedSignalImpl<T, any> {
    return new ComputedSignalImpl<T, any>(
      this.$container$,
      this.$computeQrl$,
      this.$flags$ | ComputedSignalFlags.INVALID,
      { concurrency: this.$concurrency$, timeout: this.$timeoutMs$ }
    );
  }

  /** Detach old dependencies before any source publishes its new value. */
  $prepareMerge$(copy: ComputedSignalImpl<T, any>) {
    if (!isSettled(copy)) {
      return;
    }
    this.abort();
    clearAllEffects(this.$container$!, this);
    const sources = (this[_EFFECT_BACK_REF] = copy[_EFFECT_BACK_REF]);
    if (sources) {
      for (const effect of sources.values()) {
        effect.consumer = this;
      }
    }
  }

  override $merge$(copy: ComputedSignalImpl<T, any>, inPlace = false) {
    if (this.$disposed$) {
      return copy.$dispose();
    }
    const settled = isSettled(copy);
    if (settled) {
      super.$merge$(copy);
      this.untrackedError = copy.$untrackedError$;
      this.$current$ = copy.$current$;
      this.$flags$ = copy.$flags$;
    } else {
      this.$effects$ = moveEffects(copy, this, copy.$effects$, this.$effects$);
      this.untrackedPending = !!copy.$untrackedPending$;
    }
    this.$loadingEffects$ = moveEffects(copy, this, copy.$loadingEffects$, this.$loadingEffects$);
    this.$errorEffects$ = moveEffects(copy, this, copy.$errorEffects$, this.$errorEffects$);
    if (!settled) {
      // Only an in-place update may keep the previous value.
      if (copy.$current$ && !inPlace) {
        this.$untrackedValue$ = copy.$untrackedValue$;
      }
      // shortcut: a computed that still loads runs again, move its job when that repeats a request
      copy.$dispose();
      this.invalidate(copy.$info$);
    }
  }

  /** Clear the value so readers see the loading state, then recompute. */
  clear(): void {
    this.$untrackedValue$ = NEEDS_COMPUTATION;
    this.invalidate();
  }

  invalidate(info?: unknown) {
    if (this.$disposed$) {
      return;
    }
    if (arguments.length > 0) {
      this.$info$ = info;
      this.$infoVersion$ = this.$infoVersion$ === undefined ? 1 : this.$infoVersion$ + 1;
    }
    invalidateDerived(this);
  }

  /** Recompute sync signals and check async sources without starting their jobs. */
  $pull$(): void {
    const ctx = newInvokeContext();
    ctx.$container$ = this.$container$ || undefined;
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
    // @ts-expect-error it's confused about args any[] vs []
    const running = retryOnPromise(invokeApply.bind(this, ctx, compute));
    if (isPromise(running)) {
      running.catch((err: unknown) => {
        if (this.$container$) {
          this.$container$.handleError(err, null);
        } else {
          console.error('Error during computation', err);
        }
      });
    }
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
    this.$flags$ &= ~ComputedSignalFlags.INVALID;
    this.untrackedError = undefined;
    if (this.$flags$ & AsyncSignalFlags.ASYNC_MODE) {
      this.untrackedPending = false;
      this.$info$ = undefined;
      // Prevent pending computations from overwriting this value
      if (this.$jobs$) {
        for (let i = 0; i < this.$jobs$.length; i++) {
          this.$jobs$[i].$canWrite$ = false;
        }
      } else if (this.$current$) {
        this.$current$.$canWrite$ = false;
      }
      super.value = value;
      return;
    }
    super.value = value;
  }

  get untrackedValue() {
    this.$computeIfNeeded$();
    if (this.$current$?.$promise$) {
      if (this.$untrackedValue$ === NEEDS_COMPUTATION || (qTest ? isServerPlatform() : isServer)) {
        DEBUG && log('Throwing promise while computing initial value', this);
        throw this.$current$?.$promise$;
      }
      DEBUG &&
        log('Returning stale value', this.$untrackedValue$, 'while computing', this.$current$);
      return this.$untrackedValue$;
    }
    if (this.$untrackedError$) {
      DEBUG && log('Throwing error while reading value', this);
      throw this.$untrackedError$;
    }
    // For clientOnly signals without initial value during SSR, throw if trying to read value
    // During SSR, clientOnly signals are skipped, so there's no computed value available
    if (
      (qTest ? isServerPlatform() : isServer) &&
      this.$flags$ & AsyncSignalFlags.CLIENT_ONLY &&
      this.$untrackedValue$ === NEEDS_COMPUTATION
    ) {
      throw qError(QError.asyncClientOnlyValueDuringSSR);
    }
    if (this.$untrackedValue$ === NEEDS_COMPUTATION) {
      // Nothing can compute a value now, e.g. a cancelled loader or an input waiting for one.
      throw NOT_READY;
    }
    return this.$untrackedValue$;
  }
  set untrackedValue(value: T) {
    this.$untrackedValue$ = value;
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
    const val = this.untrackedPending;
    this.$subscribeState$(SubscriptionPatchChannel.Pending);
    return val;
  }

  private $subscribeState$(channel: SubscriptionPatchChannel) {
    const ctx = tryGetInvokeContext();
    if (!ctx || !(this.$container$ ||= ctx.$container$ || null)) {
      return;
    }
    isDev &&
      assertTrue(
        !ctx.$container$ || isSameContainer(ctx.$container$, this.$container$),
        'Do not use signals across containers'
      );
    const effect = ctx.$effectSubscriber$;
    if (!effect) {
      return;
    }
    const effects =
      channel === SubscriptionPatchChannel.Pending
        ? (this.$loadingEffects$ ||= new Set())
        : (this.$errorEffects$ ||= new Set());
    if (!effects.has(effect)) {
      addEffect(this, effect, effects);
    }
    if (qTest ? isServerPlatform() : isServer) {
      getEffectSerializationContainer(ctx.$container$, this.$container$)?.$recordEffect$?.(
        this,
        effect,
        null,
        channel
      );
    }
  }

  set untrackedPending(value: boolean) {
    if (value !== !!this.$untrackedPending$) {
      this.$untrackedPending$ = value;
      DEBUG && log('Set untrackedPending', value);
      scheduleEffects(this.$container$, this, this.$loadingEffects$);
    }
  }

  get untrackedPending(): boolean {
    // reading `.loading` means someone is interested in the result, so we should trigger the computation. The alternative is eager computation or imperative calls to invalidate; this seems nicer.
    this.$computeIfNeeded$();
    // During SSR there's no such thing as loading state, we must render complete results
    if ((qTest ? isServerPlatform() : isServer) && this.$current$?.$promise$) {
      DEBUG && log('Throwing loading promise for SSR');
      throw this.$current$?.$promise$;
    }
    return !!this.$untrackedPending$;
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
    const val = this.untrackedError;
    this.$subscribeState$(SubscriptionPatchChannel.Error);
    return val;
  }

  set untrackedError(value: Error | undefined) {
    if (value !== this.$untrackedError$) {
      this.$untrackedError$ = value;
      scheduleEffects(this.$container$, this, this.$errorEffects$);
    }
  }

  get untrackedError() {
    this.$computeIfNeeded$();
    // During SSR we must render settled results
    if ((qTest ? isServerPlatform() : isServer) && this.$current$?.$promise$) {
      throw this.$current$?.$promise$;
    }
    return this.$untrackedError$;
  }

  $setInvalid$(allowRecalc: boolean): void {
    if (this.$disposed$) {
      return;
    }
    this.$flags$ |= ComputedSignalFlags.INVALID;
    if (
      allowRecalc &&
      (this.$effects$?.size || this.$loadingEffects$?.size || this.$errorEffects$?.size)
    ) {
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

  /** Returns a promise resolves when the signal finished computing. */
  async promise(): Promise<void> {
    await retryOnPromise(() => this.$computeIfNeeded$());
    // Wait for the current computation to finish, but if we became invalid while running, we need to wait for the new computation instead. So we loop until we are no longer invalid
    while (this.$current$?.$promise$) {
      await this.$current$?.$promise$;
    }
  }

  /** Run the computation if needed */
  $computeIfNeeded$(): void {
    if (this.$disposed$) {
      return;
    }
    if (this.$flags$ & ComputedSignalFlags.CHECK) {
      pullSourcesIfCheck(this);
    }
    if (!(this.$flags$ & ComputedSignalFlags.INVALID)) {
      return;
    }
    if (this.$flags$ & AsyncSignalFlags.ASYNC_MODE) {
      return this.$computeAsync$();
    }
    const computeQrl = this.$computeQrl$;
    throwIfQRLNotResolved(computeQrl);

    // The previous compute's cleanups run before the new compute, like the async engine
    const prevJob = this.$current$;
    if (prevJob && !prevJob.$cleanupRequested$) {
      prevJob.$cleanupRequested$ = true;
      prevJob.$abortController$?.abort();
      this.$runCleanupCallbacks$(prevJob);
    }
    const running = new Job<T>(this, this.$info$, this.$infoVersion$);
    this.$current$ = running;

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
      if (running.$infoVersion$ === this.$infoVersion$) {
        this.$info$ = undefined;
      }
      this.$flags$ &= ~ComputedSignalFlags.INVALID;
      running.$computationSettled$ = true;
      this.$setError$(running, err);
      return;
    }
    if (isPromise(result)) {
      // The compute fn is async: hand the in-flight computation to the async engine
      this.$flags$ |= AsyncSignalFlags.ASYNC_MODE;
      this.$flags$ &= ~ComputedSignalFlags.INVALID;
      // Consume the in-flight promise first; retries re-invoke the compute fn
      let first: Promise<T> | undefined = result;
      const compute = () => {
        const r =
          first ?? (this.$invokeComputeFn$(this.$computeQrl$.resolved as Function, running) as T);
        first = undefined;
        return r;
      };
      running.$promise$ = this.$settleComputation$(running, () => retryOnPromise(compute));
      return;
    }
    DEBUG && log('Signal.$compute$', result);

    if (running.$infoVersion$ === this.$infoVersion$) {
      this.$info$ = undefined;
    }
    this.$flags$ &= ~ComputedSignalFlags.INVALID;
    running.$computationSettled$ = true;
    this.untrackedError = undefined;
    super.value = result;
  }

  /**
   * Invoke the compute fn with the ComputeCtx argument. CTX_ARG signals (createAsyncQrl,
   * useResource$) only track via its explicit track(). Computeds auto-track every synchronous read
   * instead; after the first await they must use the explicit track() too.
   */
  $invokeComputeFn$(fn: Function, job: Job<T>): T | Promise<T> {
    if (this.$disposed$) {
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
    const subscriber = getSubscriber(this, EffectProperty.VNODE);
    if (container) {
      clearEffectSubscription(container, subscriber);
    }
    // A pending view has to know for whom this computes.
    const ctx = newInvokeContext(
      undefined,
      (container as ClientContainer | null)?.$pendingView$?.$getReader$()
    );
    const isOnServer = qTest ? isServerPlatform() : isServer;
    ctx.$container$ =
      (isOnServer && __EXPERIMENTAL__.pendingBoundary
        ? getEffectSerializationContainer(tryGetInvokeContext()?.$container$, container)
        : container) || undefined;
    ctx.$effectSubscriber$ = subscriber;
    return invokeApply(ctx, computeFn, [job]);
  }

  /** Start an async computation (the async engine; assumes the INVALID flag is set) */
  $computeAsync$(): void {
    // Skip computation on SSR for clientOnly signals
    if ((qTest ? isServerPlatform() : isServer) && this.$flags$ & AsyncSignalFlags.CLIENT_ONLY) {
      // We must pretend to load, and register as a listener for the captures
      this.$untrackedPending$ = true;
      (this.$container$ as SSRContainer)?.serializationCtx.$eagerResume$.add(this);
      return;
    }

    // Clear flag here to make sure the cleanups don't start another compute
    this.$flags$ &= ~ComputedSignalFlags.INVALID;

    const current = this.$current$;
    if (current) {
      this.$requestCleanups$(current);
    }

    const limit = this.$concurrency$ === 0 ? Number.POSITIVE_INFINITY : (this.$concurrency$ ?? 1);
    // We only have $jobs$[] when concurrency != 1
    if (this.$jobs$ ? this.$jobs$.length >= limit : current?.$promise$) {
      DEBUG && log(`Concurrency limit ${limit} reached, not starting new computation`);
      // We requested cleanups for all the previous jobs, once one finishes it will be removed from the jobs array and trigger computeIfNeeded
      // Restore invalid state
      this.$flags$ |= ComputedSignalFlags.INVALID;
      return;
    }

    DEBUG && log('Starting new async computation');

    // We put the actual computation in a separate method so we can easily retain the promise
    const infoVersion = this.$infoVersion$;
    const running = new Job<T>(this, this.$info$, infoVersion);
    this.$current$ = running;
    if (this.$jobs$) {
      this.$jobs$.push(running);
    }
    const promise = this.$runComputation$(running);
    if (!running.$computationSettled$) {
      running.$promise$ = promise;
    }
  }

  async $runComputation$(running: Job<T>): Promise<void> {
    let fn = this.$computeQrl$.resolved;
    if (!fn) {
      // QRL resolution is async — we have to publish loading=true before awaiting so
      // subscribers know the value isn't ready yet.
      this.untrackedPending = true;
      try {
        fn = await this.$computeQrl$.resolve();
      } catch (err) {
        running.$computationSettled$ = true;
        running.$promise$ = null;
        if (running === this.$current$) {
          this.untrackedPending = false;
        }
        this.$container$?.handleError(err, null);
        return;
      }
      if (this.$disposed$ || running.$abortController$?.signal.aborted) {
        DEBUG && log('Computation aborted before it started');
        running.$computationSettled$ = true;
        running.$promise$ = null;
        return;
      }
    }

    if (this.$timeoutMs$) {
      this.$computationTimeoutId$ = setTimeout(() => {
        const error = new Error(`timeout ${this.$timeoutMs$}ms`);
        this.$setError$(running, error);
        running.$abortController$?.abort(error);
      }, this.$timeoutMs$);
    }

    return this.$settleComputation$(running, () =>
      retryOnPromise(() => this.$invokeComputeFn$(fn as Function, running))
    );
  }

  /** Await the computation and publish its result, error, and loading transitions. */
  async $settleComputation$(running: Job<T>, compute: () => ValueOrPromise<T>): Promise<void> {
    const isCurrent = () => running === this.$current$;

    try {
      // Try to stay sync if possible. Only publish loading=true to subscribers when
      // the compute is actually asynchronous — a synchronous resolve (e.g. pre-loaded
      // values injected via _injectAsyncSignalValue) should never transition through a
      // visible loading state, which on SSR would fire the loading-effect subscribers
      // (tasks) while the value is still "loading" from their perspective.
      const valuePromise = compute();
      let value: T;
      if (isPromise(valuePromise)) {
        this.untrackedPending = true;
        value = await valuePromise;
      } else {
        value = valuePromise;
      }

      running.$computationSettled$ = true;
      running.$promise$ = null;

      if (running.$canWrite$) {
        const jobs = this.$jobs$;
        if (jobs) {
          let doDisable = false;
          for (let i = jobs.length - 1; i >= 0; i--) {
            if (jobs[i] === running) {
              doDisable = true;
            } else if (doDisable) {
              jobs[i].$canWrite$ = false;
            }
          }
        }

        DEBUG && log('Promise resolved', value);
        // we leave error as-is until result

        // Note that these assignments run setters
        this.untrackedError = undefined;
        /**
         * Use SignalImpl.value instead of this.value to persist invalid state, so that invalidation
         * during computation recomputes
         */
        super.value = value;
      }
    } catch (err) {
      running.$computationSettled$ = true;
      running.$promise$ = null;
      DEBUG && log('Error caught in promise.catch', err);
      this.$setError$(running, err);
    }

    if (isCurrent() && !this.$disposed$) {
      clearTimeout(this.$computationTimeoutId$);
      if (running.$infoVersion$ === this.$infoVersion$) {
        this.$info$ = undefined;
      }

      if (this.$flags$ & ComputedSignalFlags.INVALID) {
        DEBUG && log('Computation finished but signal is invalid, re-running');
        // we became invalid again while running, so we need to re-run the computation to get the new promise
        this.$computeIfNeeded$();
      } else {
        this.untrackedPending = false;
      }
    }
  }

  /**
   * Sets the error from the given job. We only accept errors from the current job and we ignore
   * AbortErrors.
   */
  $setError$(job: Job<T>, error: unknown): void {
    if (job !== this.$current$ || !job.$canWrite$) {
      return;
    }
    job.$canWrite$ = false;
    if ((error instanceof Error && error.name === 'AbortError') || error === NOT_READY) {
      // A cancellation or a missing input is not an actual error
      return;
    }
    this.untrackedError = toBoundaryError(error);
    // Job failures should be rare and require retrying
    this.untrackedValue = NEEDS_COMPUTATION;
  }

  /** Permanently stop computations; keep this cross-package name stable. */
  $dispose(): void {
    if (this.$disposed$) {
      return;
    }
    this.$disposed$ = true;
    this.$flags$ &= ~ComputedSignalFlags.DIRTY_FLAGS;
    clearTimeout(this.$computationTimeoutId$);
    if (this.$container$) {
      clearAllEffects(this.$container$, this);
    }
    const jobs = new Set(this.$jobs$);
    if (this.$current$) {
      jobs.add(this.$current$);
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
    if (current) {
      this.$requestCleanups$(current);
    }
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
        try {
          const result = cleanups[i]();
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
      const jobs = this.$jobs$;
      if (jobs) {
        const idx = jobs.indexOf(job);
        if (idx !== -1) {
          jobs.splice(idx, 1);
        }
      }
      this.$computeIfNeeded$();
    };
    const promiseChain = this.$runCleanupCallbacks$(job);
    if (promiseChain) {
      return promiseChain.then(onDone);
    } else {
      onDone();
    }
  }
}
brandClass(ComputedSignalImpl, Brand.ComputedSignal);
