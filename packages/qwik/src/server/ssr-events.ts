import {
  _run,
  createQRL,
  isQrl,
  isSyncQrl,
  qrlToString,
  VisibleTaskSubscription,
  type QRL,
  type QRLInternal,
} from '@qwik.dev/core';
import type { SerializationContext } from '@qwik.dev/core/internal/serializer';
import { escapeHTML, getEventDataFromHtmlAttribute, getScopedEventName } from './qwik-copy';

/** The html-escaped attribute value of an event's handlers, or null without handlers. */
export function serializeSsrEvent(
  serializationCtx: SerializationContext,
  key: string,
  rawValue: unknown,
  /** Wrap even capture-less handlers so they run under a container invoke context. */
  needsInvokeContext: boolean
): string | null {
  let value: string | null = null;

  const appendQrl = (qrl: QRLInternal<unknown>) => {
    // sync handlers have no captures to move — wrapping would lose their sync dispatch
    const needsRunWrapper =
      !isSyncQrl(qrl) &&
      !qrl.$symbol$.startsWith('_') &&
      (qrl.$captures$?.length || qrl.$hasMovedCaptures$ || needsInvokeContext);
    const serialized = escapeHTML(
      needsRunWrapper ? serializeRunQrl(serializationCtx, qrl) : qrlToString(serializationCtx, qrl)
    );
    value = value === null ? serialized : value + '|' + serialized;
    // the preloader needs the handler's own chunk, not the core-owned _run
    addEvent(serializationCtx, key, qrl);
  };

  const visit = (current: unknown): void => {
    if (Array.isArray(current)) {
      for (let i = 0; i < current.length; i++) {
        visit(current[i]);
      }
    } else if (isQrl(current)) {
      appendQrl(current);
    }
  };

  visit(rawValue);
  return value;
}

/** `_run#captures#handlerChunk`: qwikloader imports the handler chunk with core, not after it. */
function serializeRunQrl(serializationCtx: SerializationContext, qrl: QRLInternal<unknown>) {
  const runQrl = createQRL(null, '_run', _run, null, [qrl]);
  const serialized = qrlToString(serializationCtx, runQrl);
  const handlerChunk = qrlToString(serializationCtx, qrl, 'chunk');
  // '_' is the chunk of a symbol that has no file to import
  const hasOwnChunk =
    handlerChunk !== '_' && handlerChunk !== qrlToString(serializationCtx, runQrl, 'chunk');
  return hasOwnChunk ? serialized + '#' + handlerChunk : serialized;
}

function addEvent(serializationCtx: SerializationContext, key: string, qrl: QRL): void {
  const data = getEventDataFromHtmlAttribute(key);
  if (data) {
    addToSerializationSet(
      serializationCtx,
      serializationCtx.$eventNames$,
      getScopedEventName(data[0], data[1])
    );
    addToSerializationSet(serializationCtx, serializationCtx.$eventQrls$, qrl);
    addVisibleTaskQrls(serializationCtx, qrl as QRLInternal<unknown>);
  }
}

/** The server never runs a visible task, so only its handler can name the task's chunk. */
function addVisibleTaskQrls(serializationCtx: SerializationContext, qrl: QRLInternal<unknown>) {
  const captures = qrl.$captures$;
  if (qrl.$symbol$ !== '_visibleTask' || !Array.isArray(captures)) {
    return;
  }
  const subscriptions = captures[0];
  if (!Array.isArray(subscriptions)) {
    return;
  }
  for (let i = 0; i < subscriptions.length; i++) {
    const subscription: unknown = subscriptions[i];
    if (subscription instanceof VisibleTaskSubscription && subscription.task.qrl) {
      addToSerializationSet(serializationCtx, serializationCtx.$eventQrls$, subscription.task.qrl);
    }
  }
}

function addToSerializationSet<T>(
  serializationCtx: SerializationContext,
  set: Set<T>,
  value: T
): void {
  const journal = serializationCtx.$journal$;
  if (journal === undefined) {
    set.add(value);
  } else {
    journal.add(set, value);
  }
}
