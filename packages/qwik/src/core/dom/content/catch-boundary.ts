import { isPromise, safeCall } from '../../shared/utils/promises';
import type { ValueOrPromise } from '../../shared/utils/types';
import { isNotReadyError } from '../../reactive/not-ready';
import { OwnerFlags } from '../../reactive/flags';
import type { Owner } from '../../runtime/owner';
import type { CatchContentSubscription, SSRCatchContentSubscription } from './catch';
import { getOwnPendingBoundary, type PendingBoundary } from './pending-boundary';
import { getFailedImportSymbol, isQrlImportError } from '../../shared/qrl/qrl-utils';
import { Brand, hasBrand } from '../../shared/utils/brand';
import { isServer } from '@qwik.dev/core/build';
import { qTest } from '../../shared/utils/qdev';
import { isServerPlatform } from '../../shared/platform/platform';

export type CatchBoundary = CatchContentSubscription | SSRCatchContentSubscription;

/** Where a caught error came from: rendering, an event handler, or a task. @public */
export const enum CatchPhase {
  Render = 'render',
  Event = 'event',
  Hook = 'hook',
}

export function isCatchBoundary(value: unknown): value is CatchBoundary {
  return hasBrand(value, Brand.CatchContentSubscription | Brand.SsrCatchContentSubscription);
}

export function registerCatchBoundary(owner: Owner, boundary: CatchBoundary): void {
  owner.catchBoundary = boundary;
  owner.flags |= OwnerFlags.HasCatch;
}

export function findCatchBoundary(owner: Owner | null): CatchBoundary | undefined {
  while (owner !== null) {
    const boundary = owner.catchBoundary;
    if (boundary !== undefined && boundary.error === undefined) {
      return boundary;
    }
    owner = owner.renderParent === undefined ? owner.parent : owner.renderParent;
  }
  return undefined;
}

export function findContentBoundary(
  owner: Owner | null
): PendingBoundary | CatchBoundary | undefined {
  while (owner !== null) {
    const boundary = owner.catchBoundary ?? getOwnPendingBoundary(owner);
    if (boundary !== undefined) {
      return boundary;
    }
    owner = owner.renderParent === undefined ? owner.parent : owner.renderParent;
  }
  return undefined;
}

/** Fires `qerror` for a failed chunk download; a server render or a site without a node fails. */
export function reportFailedDownload(at: Node | null | undefined, error: unknown): void {
  if (!at || (qTest ? isServerPlatform() : isServer)) {
    throw error;
  }
  at.ownerDocument!.dispatchEvent(
    new CustomEvent('qerror', {
      detail: {
        importError: 'async',
        error,
        element: at.nodeType === 1 ? at : at.parentElement,
        symbol: getFailedImportSymbol(error),
      },
    })
  );
}

/** A failed download inside a qerror listener would report itself again. */
export const handleEventError = (
  owner: Owner | null,
  error: unknown,
  event: Event,
  element: Element
): ValueOrPromise<void> =>
  event.type === 'qerror' && isQrlImportError(error)
    ? undefined
    : handleError(owner, error, CatchPhase.Event, element);

export function handleError(
  owner: Owner | null,
  error: unknown,
  phase?: CatchPhase,
  at?: Node | null
): ValueOrPromise<void> {
  if (owner !== null && owner.flags & OwnerFlags.Disposed) {
    return;
  }
  // The reader stays subscribed and reruns once the value arrives.
  if (isNotReadyError(error)) {
    return;
  }
  if (isQrlImportError(error)) {
    return reportFailedDownload(at, error);
  }
  // A thrown promise is a retry request, not an error.
  if (isPromise(error)) {
    throw error;
  }
  const boundary = findCatchBoundary(owner);
  if (boundary === undefined) {
    throw error;
  }
  const parent = boundary.owner;
  return safeCall(
    () => boundary.catchError(error, phase),
    () => {},
    (error) => handleError(parent, error)
  );
}
