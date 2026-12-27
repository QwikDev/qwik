import { isDev } from '@qwik.dev/core/build';
import type { QRLInternal, ValueOrPromise } from '../../server/qwik-types';
import { qwikDebugToString } from '../debug';
import { createStore } from '../reactive-primitives/impl/store';
import {
  createAsyncQrl,
  type ComputedSignalInternal,
  type Signal,
} from '../reactive-primitives/signal.public';
import type { ComputeCtx } from '../reactive-primitives/types';
import { StoreFlags } from '../reactive-primitives/types';
import type { JSXOutput } from '../shared/jsx/types/jsx-node';
import { rscQrl } from '../shared/qrl/handler-qrls';
import { _capturesObj } from '../shared/qrl/qrl-class';
import { assertQrl } from '../shared/qrl/qrl-utils';
import { type QRL } from '../shared/qrl/qrl.public';
import { isPromise } from '../shared/utils/promises';
import { tryGetInvokeContext } from './use-core';
import { PENDING_CONTEXT } from './use-cursor-boundary';
import { useSequentialScope } from './use-sequential-scope';

const DEBUG = false;
// eslint-disable-next-line no-console
const log = (...args: any[]) => console.log('RESOURCE', ...args.map(qwikDebugToString));

/** @public */
export interface ResourceCtx<T = unknown> extends ComputeCtx<T> {
  /** @deprecated Does not do anything */
  cache(policyOrMilliseconds: number | 'immutable'): void;
}

/** @public */
export type ResourceFn<T> = (ctx: ResourceCtx) => ValueOrPromise<T>;

/** @public */
export type ResourceReturn<T> = {
  readonly value: Promise<T>;
  readonly loading: boolean;
};

/** @public */
export type ResourcePending<T> = ResourceReturn<T>;

/** @public */
export type ResourceResolved<T> = ResourceReturn<T>;

/** @public */
export type ResourceRejected<T> = ResourceReturn<T>;

/** @internal */
export class ResourceImpl<T> implements ResourceReturn<T> {
  constructor(public signal: ComputedSignalInternal<{ r: T }>) {}

  get value(): Promise<T> {
    const signal = this.signal;
    return signal
      .promise()
      .then(() => (signal.error ? Promise.reject(signal.error) : signal.value.r));
  }

  get loading(): boolean {
    return this.signal.loading;
  }
}

/**
 * Options to pass to `useResource$()`
 *
 * @public
 * @see useResource
 */
export interface ResourceOptions {
  /**
   * Timeout in milliseconds. If the resource takes more than the specified millisecond, it will
   * timeout. Resulting on a rejected resource.
   */
  timeout?: number;
}

/**
 * The resource function wrapper
 *
 * @internal
 */
export async function _rsc<T>(arg: ResourceCtx<T>): Promise<{ r: T }> {
  const [fn] = _capturesObj._ as [QRLInternal<ResourceFn<T>>];
  DEBUG && log('invoke resource function');
  const result = await fn(arg);
  DEBUG && log('resource function resolved', result);
  return {
    r:
      result && typeof result === 'object'
        ? createStore(fn.$container$, result, StoreFlags.RECURSIVE)
        : result,
  };
}

/** @internal */
export const useResourceQrl = <T>(
  qrl: QRL<ResourceFn<T>>,
  opts?: ResourceOptions
): ResourceReturn<T> => {
  assertQrl(qrl);

  const { val, set, iCtx } = useSequentialScope<ResourceImpl<T>>();
  if (val) {
    return val;
  }

  const wrapped = rscQrl().w([qrl]);
  const asyncSignal = createAsyncQrl<{ r: T }>(wrapped as any, {
    timeout: opts?.timeout,
    container: iCtx.$container$,
    concurrency: 0,
  });
  // Resource is eager
  asyncSignal.$computeIfNeeded$();

  const resource = new ResourceImpl(asyncSignal);
  set(resource);
  return resource;
};

/** @public */
export interface ResourceProps<T> {
  readonly value: ResourceReturn<T> | Signal<Promise<T> | T> | Promise<T>;
  onResolved: (value: T) => JSXOutput | Promise<JSXOutput>;
  onPending?: () => JSXOutput | Promise<JSXOutput>;
  onRejected?: (reason: Error) => JSXOutput | Promise<JSXOutput>;
}

/**
 * ```tsx
 * const Cmp = component$(() => {
 *   const city = useSignal('');
 *
 *   const weather = useComputed$(async ({ track, cleanup, abortSignal }) => {
 *     const cityName = track(city);
 *     const res = await fetch(`http://weatherdata.com?city=${cityName}`, {
 *       signal: abortSignal,
 *     });
 *     const temp = (await res.json()) as { temp: number };
 *     return temp;
 *   });
 *
 *   return (
 *     <div>
 *       <input name="city" bind:value={city} />
 *       <div>Temperature: {weather.value.temp}</div>
 *     </div>
 *   );
 * });
 * ```
 *
 * @deprecated Use `useComputed$` instead.
 * @public
 */
export const Resource = <T>({
  value,
  onResolved,
  onPending,
  onRejected,
}: ResourceProps<T>): JSXOutput => {
  if (__EXPERIMENTAL__.pendingBoundary && isDev) {
    const iCtx = tryGetInvokeContext();
    if (iCtx?.$container$?.resolveContext(iCtx.$hostElement$!, PENDING_CONTEXT)) {
      throw new Error(
        '`<Resource>` cannot be used inside `<Pending>`. Load the data with an async `useComputed$` and read its `.value`.'
      );
    }
  }
  if (isPromise<T>(value)) {
    DEBUG && log('value is a promise, awaiting it');
    return value.then(onResolved, onRejected) as unknown as JSXOutput;
  }
  const isRes = value instanceof ResourceImpl;
  const signal = (isRes ? value.signal : value) as ComputedSignalInternal<unknown>;
  if (onPending && signal.loading) {
    return onPending() as unknown as JSXOutput;
  }
  if (onRejected && signal.error) {
    return onRejected(signal.error) as unknown as JSXOutput;
  }
  const val = isRes ? (signal.value as { r: T } | undefined)?.r : (signal.value as T);
  return (isPromise<T>(val!)
    ? val.then(onResolved, onRejected)
    : onResolved(val!)) as unknown as JSXOutput;
};
