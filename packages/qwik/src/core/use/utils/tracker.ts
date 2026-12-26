import {
  addStoreEffect,
  getStoreHandler,
  getStoreTarget,
  isStore,
} from '../../reactive-primitives/impl/store';
import type { Signal } from '../../reactive-primitives/signal.public';
import { getSubscriber } from '../../reactive-primitives/subscriber';
import {
  EffectProperty,
  STORE_ALL_PROPS,
  type Consumer,
  type EffectSubscription,
} from '../../reactive-primitives/types';
import { isSignal } from '../../reactive-primitives/utils';
import { qError, QError } from '../../shared/error/error';
import type { Container } from '../../shared/types';
import { isPromise, safeCall } from '../../shared/utils/promises';
import { isFunction, isObject, type ValueOrPromise } from '../../shared/utils/types';
import { invoke, newInvokeContext } from '../use-core';
import { type Tracker } from '../use-task';
import type { Destroyable } from './destroyable';

export const trackFn =
  (
    target: Consumer,
    container: Container | null,
    isCurrent?: () => boolean,
    subscriber?: EffectSubscription
  ): Tracker =>
  (obj: (() => unknown) | object | Signal<unknown>, prop?: string) => {
    const ctx = newInvokeContext();
    if (!isCurrent || isCurrent()) {
      ctx.$effectSubscriber$ = subscriber ?? getSubscriber(target, EffectProperty.VNODE);
    }
    ctx.$container$ = container || undefined;
    return invoke(ctx, () => {
      if (isFunction(obj)) {
        return obj();
      }
      if (prop) {
        return (obj as Record<string, unknown>)[prop];
      } else if (isSignal(obj)) {
        return obj.value;
      } else if (isObject(obj) && isStore(obj)) {
        // TODO: handle props proxy
        // track whole store
        if (ctx.$effectSubscriber$) {
          addStoreEffect(
            getStoreTarget(obj)!,
            STORE_ALL_PROPS,
            getStoreHandler(obj)!,
            ctx.$effectSubscriber$
          );
        }
        return obj;
      } else {
        throw qError(QError.trackObjectWithoutProp);
      }
    });
  };

/**
 * This adds $destroy$ to the target if a cleanup function is registered. It must be called before
 * running any computations again.
 */
export const cleanupFn = (target: Destroyable, handleError: (err: unknown) => void) => {
  let cleanupFns: (() => ValueOrPromise<void>)[] | null = null;
  let activeCleanups: Promise<void>[] | null = null;
  let isDestroyed = false;
  const runCleanup = (fn: () => ValueOrPromise<void>) => safeCall(fn, () => undefined, handleError);

  const destroy = (): ValueOrPromise<void> => {
    target.$destroy$ = null;
    isDestroyed = true;
    const fns = cleanupFns;
    cleanupFns = null;
    if (!fns?.length) {
      return;
    }
    activeCleanups = [];
    for (let i = 0; i < fns.length; i++) {
      const result = runCleanup(fns[i]);
      if (isPromise(result)) {
        activeCleanups.push(result);
      }
    }
    if (!activeCleanups.length) {
      activeCleanups = null;
      return;
    }
    return (async () => {
      try {
        while (activeCleanups!.length) {
          const pending = activeCleanups!;
          activeCleanups = [];
          await Promise.all(pending);
        }
      } finally {
        activeCleanups = null;
      }
    })();
  };

  const registerDestroy = () => {
    if (!cleanupFns && !isDestroyed) {
      cleanupFns = [];
      target.$destroy$ = destroy;
    }
  };

  const cleanup = (fn: () => ValueOrPromise<void>) => {
    if (typeof fn != 'function') {
      return;
    }
    if (isDestroyed) {
      const result = runCleanup(fn);
      if (activeCleanups && isPromise(result)) {
        activeCleanups.push(result);
      }
      return;
    }
    registerDestroy();
    cleanupFns!.push(fn);
  };

  return [cleanup, registerDestroy] as const;
};
