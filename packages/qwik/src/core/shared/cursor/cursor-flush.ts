import { VNodeFlags, type ClientContainer } from '../../client/types';
import {
  registerQwikLoaderEvent,
  vnode_isDescendantOf,
  vnode_journalToString,
  type VNodeJournal,
} from '../../client/vnode-utils';
import { runTask, TaskFlags, type Task } from '../../use/use-task';
import { registerSingleton } from '../singletons';
import { QContainerValue, type Container } from '../types';
import { directSetAttribute } from '../utils/attribute';
import { dangerouslySetInnerHTML, QContainerAttr } from '../utils/markers';
import { isPromise, maybeThen, retryOnPromise } from '../utils/promises';
import { serializeAttribute } from '../utils/styles';
import type { ElementVNode } from '../vnode/element-vnode';
import {
  CallRefOperation,
  DeleteOperation,
  InsertOrMoveOperation,
  RemoveAllChildrenOperation,
  SetAttributeOperation,
  SetTextOperation,
} from '../vnode/types/dom-vnode-operation';
import type { VNode } from '../vnode/vnode';
import type { Cursor } from './cursor';
import { getCursorData, getPendingQwikLoaderEvents, type CursorData } from './cursor-props';

const DEBUG = false;

interface RefWaits {
  /** Elements whose function ref waits for an async value. */
  refs: Map<ElementVNode, Promise<void>>;
  /** Visible tasks that wait for a ref inside their component. */
  tasks: Set<Task>;
}

/** Weak, so a ref that never finishes doesn't keep its app alive. */
const refWaits = /*#__PURE__*/ registerSingleton(
  'refWaits',
  () => new WeakMap<Container, RefWaits>()
);

function getRefWaits(container: Container): RefWaits {
  let waits = refWaits.get(container);
  if (!waits) {
    refWaits.set(container, (waits = { refs: new Map(), tasks: new Set() }));
  }
  return waits;
}

/**
 * Executes the flush phase for a cursor.
 *
 * @param cursor - The cursor to execute the flush phase for
 * @param container - The container to execute the flush phase for
 */
export function executeFlushPhase(cursor: Cursor, container: Container): void {
  const cursorData = getCursorData(cursor)!;
  const journal = cursorData.journal;
  let refCalls: CallRefOperation[] | null = null;
  if (journal && journal.length > 0) {
    refCalls = _flushJournal(journal);
    // Keep the array: a chore waiting on a promise still writes to it.
    journal.length = 0;
  }
  if (refCalls) {
    callRefs(refCalls, container);
  }
  const loaderEvents = getPendingQwikLoaderEvents(cursorData);
  if (loaderEvents) {
    for (let i = 0; i < loaderEvents.length; i++) {
      registerQwikLoaderEvent(container as ClientContainer, loaderEvents[i]);
    }
  }
  runWaitingTasks(container);
  executeAfterFlush(container, cursorData);
}

function callRefs(refCalls: CallRefOperation[], container: Container): void {
  const { refs } = getRefWaits(container);
  for (let i = 0; i < refCalls.length; i++) {
    const { target, ref } = refCalls[i];
    const result = maybeThen(refs.get(target), () =>
      // Reading a pending async value throws its promise.
      retryOnPromise(
        () => {
          // It has no parent when creating it failed.
          if (target.parent && !(target.flags & VNodeFlags.Deleted)) {
            ref(target.node);
          }
        },
        (error) => container.handleError(error, target)
      )
    );
    if (isPromise(result)) {
      refs.set(target, result);
      result.finally(() => {
        if (refs.get(target) === result) {
          refs.delete(target);
          runWaitingTasks(container);
        }
      });
    }
  }
}

function runWaitingTasks(container: Container): void {
  const { refs, tasks } = getRefWaits(container);
  for (const [target] of refs) {
    // The ref of a removed element may never finish.
    if (target.flags & VNodeFlags.Deleted) {
      refs.delete(target);
    }
  }
  for (const task of new Set(tasks)) {
    runVisibleTask(task, container);
  }
}

let _insertBefore: typeof Element.prototype.insertBefore | null = null;

const fastInsertBefore = (
  insertBeforeParent: Node,
  target: Node,
  insertBefore: Node | null
): void => {
  if (!_insertBefore) {
    _insertBefore = insertBeforeParent.insertBefore;
  }
  _insertBefore.call(insertBeforeParent, target, insertBefore);
};

/** @returns The ref calls that must wait until the whole journal is in the DOM. */
export function _flushJournal(journal: VNodeJournal): CallRefOperation[] | null {
  DEBUG && console.warn('walkCursor: flushing journal', vnode_journalToString(journal));
  let batchParent: Node | null = null;
  let batchBefore: Node | null = null;
  let batchNodes: Node[] | null = null;
  const batchSet = new Set<Node>();
  let refCalls: CallRefOperation[] | null = null;

  const flush = () => {
    if (batchNodes) {
      if (batchNodes.length === 1) {
        fastInsertBefore(batchParent!, batchNodes[0], batchBefore);
      } else {
        const doc = batchParent!.ownerDocument || (batchParent as Document);
        const fragment = doc.createDocumentFragment();
        for (let i = 0; i < batchNodes.length; i++) {
          fragment.appendChild(batchNodes[i]);
        }
        fastInsertBefore(batchParent!, fragment, batchBefore);
      }
      batchNodes = null;
      batchParent = null;
      batchBefore = null;
      batchSet.clear();
    }
  };

  for (let i = 0; i < journal.length; i++) {
    const operation = journal[i];
    if (operation instanceof InsertOrMoveOperation) {
      if (batchParent === operation.parent && batchBefore === operation.beforeTarget) {
        if (!batchNodes) {
          batchNodes = [];
        }
        batchNodes.push(operation.target);
        batchSet.add(operation.target);
        continue;
      }

      if (batchNodes) {
        // If we have an existing batch, we need to check if the new operation conflicts with it.
        // 1. If we are inserting into the same parent but with a different "before" reference, we must flush.
        if (batchParent === operation.parent) {
          flush();
          batchParent = operation.parent;
          batchBefore = operation.beforeTarget;
          batchNodes = [operation.target];
          batchSet.add(operation.target);
          continue;
        }
        // 2. If we are moving a node that is currently in the batch, or moving the node that is the reference for the batch.
        if (
          batchSet.has(operation.target) ||
          (batchBefore && operation.target === batchBefore) ||
          (batchParent && operation.target === batchParent)
        ) {
          flush();
          batchParent = operation.parent;
          batchBefore = operation.beforeTarget;
          batchNodes = [operation.target];
          batchSet.add(operation.target);
          continue;
        }
        // 3. Otherwise, we can execute this operation immediately without flushing the current batch.
        // This is important for "interleaved" inserts, e.g. inserting <tr> into <tbody> (batched)
        // and then inserting <td> into that <tr> (immediate).
        // The <tr> is in memory, so inserting <td> into it is fine and doesn't require the <tr> to be in the DOM.
      } else {
        batchParent = operation.parent;
        batchBefore = operation.beforeTarget;
        batchNodes = [operation.target];
        batchSet.add(operation.target);
        continue;
      }

      fastInsertBefore(operation.parent, operation.target, operation.beforeTarget);
      continue;
    }

    if (operation instanceof DeleteOperation) {
      if (
        batchSet.has(operation.target) ||
        (batchBefore && operation.target === batchBefore) ||
        (batchParent && operation.target === batchParent)
      ) {
        flush();
      }
      operation.target.remove();
      continue;
    }

    if (operation instanceof RemoveAllChildrenOperation) {
      if (
        batchSet.has(operation.target) ||
        (batchBefore && operation.target === batchBefore) ||
        (batchParent && operation.target === batchParent)
      ) {
        flush();
      }
      // Removing children of a node in the batch is safe (clears detached node)
      const removeParent = operation.target;
      removeParent.textContent = '';
      continue;
    }

    if (operation instanceof SetTextOperation) {
      operation.target.nodeValue = operation.text;
    } else if (operation instanceof SetAttributeOperation) {
      const element = operation.target;
      const attrName = operation.attrName;
      const rawValue = operation.attrValue;
      const attrValue =
        rawValue != null
          ? serializeAttribute(attrName, rawValue, operation.scopedStyleIdPrefix)
          : null;
      const shouldRemove = attrValue == null || attrValue === false;
      if (isBooleanAttr(element, attrName)) {
        // `true` serializes to '', which parseBoolean() reads as false
        (element as any)[attrName] = rawValue === true || parseBoolean(attrValue);
      } else if (attrName === dangerouslySetInnerHTML) {
        if (batchParent === element) {
          flush();
        }
        (element as any).innerHTML = attrValue;
        element.setAttribute(QContainerAttr, QContainerValue.HTML);
      } else if (shouldRemove) {
        element.removeAttribute(attrName);
      } else if (attrName === 'value' && attrName in element) {
        (element as any).value = attrValue;
      } else {
        directSetAttribute(element, attrName, attrValue, operation.isSvg);
      }
    } else if (operation instanceof CallRefOperation) {
      (refCalls ||= []).push(operation);
    }
  }
  flush();
  return refCalls;
}

function executeAfterFlush(container: Container, cursorData: CursorData): void {
  const visibleTasks = cursorData.afterFlushTasks;
  if (!visibleTasks || visibleTasks.length === 0) {
    cursorData.afterFlushTasks = null;
    return;
  }
  DEBUG &&
    console.warn(
      'walkCursor: executeAfterFlush',
      visibleTasks.map((t) => t.$qrl$.$symbol$)
    );
  for (let i = 0; i < visibleTasks.length; i++) {
    runVisibleTask(visibleTasks[i], container);
  }
  cursorData.afterFlushTasks = null;
}

function runVisibleTask(task: Task, container: Container): void {
  const { refs, tasks } = getRefWaits(container);
  tasks.delete(task);
  const host = task.$el$ as VNode | null;
  // A task invalidated twice in one pass is queued twice; run it only while dirty.
  if (!host || host.flags & VNodeFlags.Deleted || !(task.$flags$ & TaskFlags.DIRTY)) {
    return;
  }
  for (const [target] of refs) {
    if (vnode_isDescendantOf(target, host)) {
      tasks.add(task);
      return;
    }
  }
  runTask(task, container, host);
}

const isBooleanAttr = (element: Element, key: string): boolean => {
  const isBoolean =
    key == 'allowfullscreen' ||
    key == 'async' ||
    key == 'autofocus' ||
    key == 'autoplay' ||
    key == 'checked' ||
    key == 'controls' ||
    key == 'default' ||
    key == 'defer' ||
    key == 'disabled' ||
    key == 'formnovalidate' ||
    key == 'inert' ||
    key == 'ismap' ||
    key == 'itemscope' ||
    key == 'loop' ||
    key == 'multiple' ||
    key == 'muted' ||
    key == 'nomodule' ||
    key == 'novalidate' ||
    key == 'open' ||
    key == 'playsinline' ||
    key == 'readonly' ||
    key == 'required' ||
    key == 'reversed' ||
    key == 'selected';
  return isBoolean && key in element;
};

const parseBoolean = (value: string | boolean | null): boolean => {
  if (value === 'false') {
    return false;
  }
  return Boolean(value);
};
