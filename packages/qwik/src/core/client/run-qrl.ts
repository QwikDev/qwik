import { isDev } from '@qwik.dev/core/build';
import {
  _capturesObj,
  deserializeCaptureDeltas,
  isQrlImportError,
  setCaptures,
  type QRLInternal,
} from '../shared/qrl/qrl-class';
import { assertQrl, isSyncQrl } from '../shared/qrl/qrl-utils';
import type { QRL } from '../shared/qrl/qrl.public';
import { ITERATION_ITEM_MULTI, ITERATION_ITEM_SINGLE } from '../shared/utils/markers';
import { retryOnPromise } from '../shared/utils/promises';
import type { ValueOrPromise } from '../shared/utils/types';
import type { ElementVNode } from '../shared/vnode/element-vnode';
import { invokeApply, newInvokeContextFromDOM, type InvokeContext } from '../use/use-core';
import { getDomContainer, whenContainerDataReady } from './dom-container';
import { VNodeFlags } from './types';
import { vnode_ensureElementInflated, vnode_getProp } from './vnode-utils';
import { CatchPhase, dispatchQrlImportError } from '../shared/error/error-handling';

/** Settles once every handler that waited for its chunk has started. */
let lastTurn: Promise<void> | undefined;
/** The latest turn of each handler that has yet to start. */
const pendingTurns = new Map<QRLInternal, Promise<void>>();

/** Chunks can load in any order, but their handlers start in the order the events fired. */
const startInEventOrder = <T>(
  handler: QRLInternal,
  event: Event,
  ctx: InvokeContext,
  start: () => ValueOrPromise<T>
): ValueOrPromise<T> => {
  if (
    // Lifecycle events (`qvisible`, ...) must not delay the user's events.
    event.type.charAt(0) === 'q' ||
    ((handler.resolved || isSyncQrl(handler)) && !pendingTurns.has(handler))
  ) {
    return start();
  }
  let failure: { error: unknown } | undefined;
  // The `qsymbol` event reads its element from the context
  const loaded = invokeApply(ctx, () => handler.resolve()).catch((error) => {
    failure = { error };
  });
  const turn = (lastTurn = Promise.all([loaded, lastTurn]).then(() => {}));
  pendingTurns.set(handler, turn);
  return turn.then(() => {
    if (pendingTurns.get(handler) === turn) {
      pendingTurns.delete(handler);
    }
    if (failure) {
      throw failure.error;
    }
    return start();
  });
};

/**
 * This safely calls an event handler, handling errors and retrying on thrown Promises, and
 * providing extra parameters defined on the elements as arguments (used for loop optimization)
 */
export function runEventHandlerQRL(
  handler: QRL<(...args: any[]) => void>,
  event: Event,
  element: Element,
  ctx?: InvokeContext
): void | Promise<void> {
  if (!element.isConnected) {
    // ignore events on disconnected elements, this can happen when the event is triggered while the element is being removed
    return;
  }
  if (!ctx) {
    const container = getDomContainer(element);
    return whenContainerDataReady(container, () =>
      runEventHandlerQRL(
        handler,
        event,
        element,
        newInvokeContextFromDOM(event, element, container)
      )
    );
  }
  const container = ctx.$container$!;
  const hostElement = ctx.$hostElement$ as ElementVNode;
  vnode_ensureElementInflated(container, hostElement);
  // Sync handlers must not defer subsequent handlers.
  const handlerFn = isSyncQrl(handler)
    ? (...args: any[]) =>
        ((handler as QRLInternal).$lazy$.$load$() as (...args: any[]) => void)(...args)
    : handler;
  let realHandler = handlerFn;

  if (hostElement.flags & VNodeFlags.HasIterationItems) {
    let shouldInflate: boolean | undefined;
    if (!(hostElement.flags & VNodeFlags.InflatedIterationItems)) {
      shouldInflate = true;
      hostElement.flags |= VNodeFlags.InflatedIterationItems;
    }
    const getObj = shouldInflate ? container.$getObjectById$ : null;
    const singleItem = vnode_getProp<unknown>(hostElement, ITERATION_ITEM_SINGLE, getObj);
    if (singleItem !== null || hostElement.props?.[ITERATION_ITEM_SINGLE] === null) {
      realHandler = (() => handlerFn(event, element, singleItem)) as typeof handler;
    } else {
      const multiItems = vnode_getProp<unknown[]>(hostElement, ITERATION_ITEM_MULTI, getObj);
      if (multiItems !== null) {
        realHandler = (() => handlerFn(event, element, ...multiItems)) as typeof handler;
      }
    }
  }

  return retryOnPromise(
    () => {
      // Check if the host element was deleted while waiting for the promise to resolve
      if (!(hostElement.flags & VNodeFlags.Deleted)) {
        return startInEventOrder(handler as QRLInternal, event, ctx, () =>
          invokeApply(ctx, realHandler, [event, element])
        );
      }
    },
    (err) => {
      if (isQrlImportError(err)) {
        // Import failures bypass error boundaries, matching qwikloader (#8962).
        if (event.type !== 'qerror') {
          dispatchQrlImportError(element, err);
        }
        return;
      }
      return container.handleError(err, hostElement, CatchPhase.Event);
    }
  );
}

/**
 * This is called by qwik-loader to run a QRL. It has to be synchronous when possible.
 *
 * @internal
 */
export function _run(this: string, event: Event, element: Element): ValueOrPromise<unknown> {
  if (!element.isConnected) {
    // ignore events on disconnected elements, this can happen when the event is triggered while the element is being removed
    return;
  }
  const container = getDomContainer(element);
  return whenContainerDataReady(container, () => {
    const ctx = newInvokeContextFromDOM(event, element, container);
    if (typeof this === 'string') {
      setCaptures(deserializeCaptureDeltas(ctx.$container$!, this));
    }
    const qrlToRun = _capturesObj._![0] as QRLInternal<(...args: any[]) => void>;
    isDev && assertQrl(qrlToRun);
    return runEventHandlerQRL(qrlToRun, event, element, ctx);
  });
}
