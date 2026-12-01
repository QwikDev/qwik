import type { ContainerContext } from '../../runtime/container-context';
import { cleanupDeps } from '../../reactive/cleanup';
import { SubscriberFlags } from '../../reactive/flags';
import type { Source } from '../../reactive/source';
import { getActiveCollector, runWithCollector1 } from '../../reactive/tracking';
import { getActiveInvokeContextOrNull } from '../../runtime/invoke-context';
import { registerSubscriberToOwner, type Owner } from '../../runtime/owner';
import { defaultScheduler, type Scheduler } from '../../runtime/scheduler';
import { SubscriberKind, type DomSubscriber } from '../../runtime/subscriber';
import { isPromise } from '../../shared/utils/promises';
import { handleError } from '../content/catch-boundary';
import type { ValueOrPromise } from '../../shared/utils/types';
import { isSubscriberDisposed } from '../../runtime/subscriber';

export abstract class DomEffect implements DomSubscriber {
  readonly kind = SubscriberKind.Dom;
  owner: Owner | null = null;
  flags = SubscriberFlags.None;
  deps: Source[] | null = null;
  declare private asyncGeneration: number | undefined;
  declare private asyncInvalidation: Promise<void> | undefined;
  declare private invalidateAsync: (() => void) | undefined;

  constructor(readonly scheduler: Scheduler = getActiveScheduler()) {}

  /** The node this effect writes; a failed download is reported on it. */
  abstract readonly node: Node | undefined;

  abstract execute(): ValueOrPromise<void>;

  invalidate(): void {
    const invalidate = this.invalidateAsync;
    if (invalidate !== undefined) {
      this.asyncInvalidation = this.invalidateAsync = undefined;
      this.asyncGeneration!++;
      invalidate();
    }
  }

  run(): ValueOrPromise<void> {
    if (isSubscriberDisposed(this)) {
      return;
    }
    this.invalidate();
    try {
      cleanupDeps(this);
      if (isSubscriberDisposed(this)) {
        return;
      }
      const result = runWithCollector1(this, executeDomEffect, this);
      return isPromise(result)
        ? result.catch((error) => handleError(this.owner, error, undefined, this.node))
        : result;
    } catch (error) {
      return handleError(this.owner, error, undefined, this.node);
    }
  }

  trackPromise<T>(promise: Promise<T>, commit: (value: T) => void): Promise<void> {
    const generation = (this.asyncGeneration ??= 0);
    const invalidation = (this.asyncInvalidation ??= new Promise<void>((resolve) => {
      this.invalidateAsync = resolve;
    }));
    const pending = Promise.race([
      promise
        .then((value) => {
          if (!isSubscriberDisposed(this) && generation === this.asyncGeneration) {
            commit(value);
          }
        })
        .catch((error) => {
          if (!isSubscriberDisposed(this) && generation === this.asyncGeneration) {
            return handleError(this.owner, error, undefined, this.node);
          }
        }),
      invalidation,
    ]);
    this.scheduler.waitFor(pending, this.owner);
    return pending;
  }
}

export function registerDomEffect<T extends DomEffect>(effect: T): T {
  return registerSubscriberToOwner(effect);
}

function executeDomEffect(effect: DomEffect): ValueOrPromise<void> {
  return effect.execute();
}

export function commitDomPromise<T>(
  promise: Promise<T>,
  commit: (value: T) => void
): Promise<void> {
  const collector = getActiveCollector();
  if (collector?.kind === SubscriberKind.Dom) {
    return (collector as DomSubscriber).trackPromise(promise, commit);
  }
  return promise.then(commit);
}

function getActiveScheduler(): Scheduler {
  return getActiveInvokeContextOrNull<ContainerContext>()?.container?.scheduler ?? defaultScheduler;
}
