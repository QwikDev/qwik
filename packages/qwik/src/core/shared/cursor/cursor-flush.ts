import type { ClientContainer } from '../../client/types';
import {
  registerQwikLoaderEvent,
  vnode_journalToString,
  type VNodeJournal,
} from '../../client/vnode-utils';
import { runTask, TaskFlags } from '../../use/use-task';
import { QContainerValue, type Container } from '../types';
import { directSetAttribute } from '../utils/attribute';
import { dangerouslySetInnerHTML, QContainerAttr } from '../utils/markers';
import { serializeAttribute } from '../utils/styles';
import { DomOp } from '../vnode/types/dom-vnode-operation';
import type { Cursor } from './cursor';
import { getCursorData, getPendingQwikLoaderEvents, type CursorData } from './cursor-props';

const DEBUG = false;

/**
 * Executes the flush phase for a cursor.
 *
 * @param cursor - The cursor to execute the flush phase for
 * @param container - The container to execute the flush phase for
 */
export function executeFlushPhase(cursor: Cursor, container: Container): void {
  const cursorData = getCursorData(cursor)!;
  const journal = cursorData.journal;
  if (journal && journal.length > 0) {
    _flushJournal(journal);
    // Keep the array: a chore waiting on a promise still writes to it.
    journal.length = 0;
  }
  const loaderEvents = getPendingQwikLoaderEvents(cursorData);
  if (loaderEvents) {
    for (let i = 0; i < loaderEvents.length; i++) {
      registerQwikLoaderEvent(container as ClientContainer, loaderEvents[i]);
    }
  }
  executeAfterFlush(container, cursorData);
}

let _insertBefore: typeof Element.prototype.insertBefore | null = null;

const fastInsertBefore = (
  insertBeforeParent: Node,
  target: Node,
  insertBefore: Node | null
): void => {
  (_insertBefore ||= insertBeforeParent.insertBefore).call(
    insertBeforeParent,
    target,
    insertBefore
  );
};

export function _flushJournal(journal: VNodeJournal): void {
  DEBUG && console.warn('walkCursor: flushing journal', vnode_journalToString(journal));
  let batchParent: Node | null = null;
  let batchBefore: Node | null = null;
  const batchSet = new Set<Node>();

  const flush = () => {
    if (!batchParent) {
      return;
    }
    let node: Node;
    if (batchSet.size === 1) {
      node = batchSet.values().next().value!;
    } else {
      const doc = batchParent.ownerDocument || (batchParent as Document);
      node = doc.createDocumentFragment();
      for (const child of batchSet) {
        node.appendChild(child);
      }
    }
    fastInsertBefore(batchParent, node, batchBefore);
    batchParent = batchBefore = null;
    batchSet.clear();
  };

  const conflicts = (node: Node) =>
    batchSet.has(node) || node === batchBefore || node === batchParent;
  for (let i = 0; i < journal.length; i++) {
    const operation = journal[i];
    const target = operation.target;
    if (operation.$op$ === DomOp.InsertOrMove) {
      const { parent, $beforeTarget$: beforeTarget } = operation;
      if (batchParent && (parent !== batchParent || beforeTarget !== batchBefore)) {
        // Independent inserts can proceed while the batch is detached.
        if (parent !== batchParent && !conflicts(target)) {
          fastInsertBefore(parent, target, beforeTarget);
          continue;
        }
        flush();
      }
      batchParent = parent;
      batchBefore = beforeTarget;
      // A repeated move takes its last position.
      batchSet.delete(target);
      batchSet.add(target);
      continue;
    }
    if (operation.$op$ === DomOp.Delete || operation.$op$ === DomOp.RemoveAllChildren) {
      if (conflicts(target)) {
        flush();
      }
      if (operation.$op$ === DomOp.Delete) {
        target.remove();
      } else {
        target.textContent = '';
      }
      continue;
    }

    if (operation.$op$ === DomOp.SetText) {
      operation.target.nodeValue = operation.text;
    } else if (operation.$op$ === DomOp.SetAttribute) {
      const element = operation.target;
      const attrName = operation.$attrName$;
      const rawValue = operation.$attrValue$;
      const attrValue =
        rawValue != null
          ? serializeAttribute(attrName, rawValue, operation.$scopedStyleIdPrefix$)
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
        directSetAttribute(element, attrName, attrValue, operation.$isSvg$);
      }
    }
  }
  flush();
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
    const task = visibleTasks[i];
    // A task invalidated twice in one pass is queued twice; run it only while dirty.
    if (!(task.$flags$ & TaskFlags.DIRTY)) {
      continue;
    }
    runTask(task, container, task.$hostElement$);
  }
  cursorData.afterFlushTasks = null;
}

const booleanAttrs = new Set(
  'allowfullscreen async autofocus autoplay checked controls default defer disabled formnovalidate inert ismap itemscope loop multiple muted nomodule novalidate open playsinline readonly required reversed selected'.split(
    ' '
  )
);
const isBooleanAttr = (element: Element, key: string) => booleanAttrs.has(key) && key in element;

const parseBoolean = (value: string | boolean | null): boolean => {
  if (value === 'false') {
    return false;
  }
  return Boolean(value);
};
