import { VNodeFlags, type ClientContainer } from '../../client/types';
import {
  registerQwikLoaderEvent,
  vnode_getNode,
  vnode_isVirtualVNode,
  vnode_journalToString,
  type VNodeJournal,
} from '../../client/vnode-utils';
import { runTask, TaskFlags } from '../../use/use-task';
import { QContainerValue, type Container } from '../types';
import { directSetAttribute } from '../utils/attribute';
import { dangerouslySetInnerHTML, QContainerAttr } from '../utils/markers';
import { serializeAttribute } from '../utils/styles';
import { DomOp } from '../vnode/types/dom-vnode-operation';
import type { VNode } from '../vnode/vnode';
import type { Cursor } from './cursor';
import { getCursorData, type CursorData } from './cursor-props';
import { forEachPendingJournal } from './cursor-queue';

const DEBUG = false;

/**
 * Executes the flush phase for a cursor.
 *
 * @param cursor - The cursor to execute the flush phase for
 * @param container - The container to execute the flush phase for
 */
export function executeFlushPhase(cursor: Cursor, container: Container): void {
  const cursorData = getCursorData(cursor)!;
  const journal = cursorData.$journal$;
  if (journal && journal.length > 0) {
    _flushJournal(journal);
    // Keep the array: a chore waiting on a promise still writes to it.
    journal.length = 0;
  }
  const events = cursorData.$events$;
  cursorData.$events$ = undefined;
  if (events) {
    for (const event of events) {
      registerQwikLoaderEvent(container as ClientContainer, event);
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

function findPendingInsertBefore(
  parent: Node,
  target: Node,
  exclude: VNodeJournal
): Node | null | undefined {
  let found: Node | null | undefined = undefined;
  forEachPendingJournal(exclude, (pending) => {
    for (let i = pending.length - 1; i >= 0; i--) {
      const op = pending[i];
      if (op.$op$ === DomOp.InsertOrMove && op.parent === parent && op.target === target) {
        found = op.$beforeTarget$;
        return true;
      }
    }
  });
  return found;
}

/** Finds an old DOM child of a waiting virtual sibling that is still attached to `parent`. */
function findPendingDeletedBefore(
  vNode: VNode,
  parent: Node,
  stopBefore: Node | null,
  exclude: VNodeJournal
): Node | null {
  const pendingDeletes = new Map<VNode, Node>();
  forEachPendingJournal(exclude, (pending) => {
    for (let i = 0; i < pending.length; i++) {
      const op = pending[i];
      if (
        op.$op$ === DomOp.Delete &&
        op.$vParent$ &&
        op.target.parentNode === parent &&
        !pendingDeletes.has(op.$vParent$)
      ) {
        pendingDeletes.set(op.$vParent$, op.target);
      }
    }
  });
  if (pendingDeletes.size === 0) {
    return null;
  }
  let cursor: VNode | null = vNode;
  let entered = false;
  let depth = 0;
  while (cursor) {
    if (entered) {
      if (cursor.flags & VNodeFlags.ELEMENT_OR_TEXT_MASK) {
        const dom = vnode_getNode(cursor);
        if (dom === stopBefore) {
          return null;
        }
        if (
          dom &&
          dom.parentNode === parent &&
          findPendingInsertBefore(parent, dom, exclude) === undefined
        ) {
          return null;
        }
      } else if (vnode_isVirtualVNode(cursor) && !(cursor.flags & VNodeFlags.HasTargetElement)) {
        if (cursor.firstChild) {
          cursor = cursor.firstChild;
          depth++;
          continue;
        }
        const deleted = pendingDeletes.get(cursor);
        if (deleted) {
          return deleted;
        }
      }
    }
    if (cursor.nextSibling) {
      cursor = cursor.nextSibling;
      entered = true;
      continue;
    }
    const vParent: VNode | null = cursor.parent;
    if (!vParent || !vnode_isVirtualVNode(vParent) || vParent.flags & VNodeFlags.HasTargetElement) {
      return null;
    }
    if (depth > 0) {
      depth--;
      const deleted = pendingDeletes.get(vParent);
      if (deleted) {
        return deleted;
      }
    }
    cursor = vParent;
    entered = false;
  }
  return null;
}

function resolveBeforeTarget(
  parent: Node,
  beforeTarget: Node | null,
  vNode: VNode | null,
  journal: VNodeJournal
): Node | null {
  if (!forEachPendingJournal(journal, () => true)) {
    return beforeTarget;
  }
  let ref = beforeTarget;
  let hops = 0;
  while (ref) {
    const next = findPendingInsertBefore(parent, ref, journal);
    if (next === undefined || ++hops > 64) {
      break;
    }
    ref = next;
  }
  if (vNode && !(vNode.flags & VNodeFlags.Deleted)) {
    const deleted = findPendingDeletedBefore(vNode, parent, ref, journal);
    if (deleted) {
      return deleted;
    }
  }
  return ref;
}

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
      const { parent } = operation;
      const beforeTarget = resolveBeforeTarget(
        parent,
        operation.$beforeTarget$,
        operation.$vNode$,
        journal
      );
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
  const visibleTasks = cursorData.$afterFlushTasks$;
  if (!visibleTasks) {
    return;
  }
  for (let i = 0; i < visibleTasks.length; i++) {
    const task = visibleTasks[i];
    // A task invalidated twice in one pass is queued twice; run it only while dirty.
    if (!(task.$flags$ & TaskFlags.DIRTY)) {
      continue;
    }
    runTask(task, container, task.$hostElement$);
  }
  cursorData.$afterFlushTasks$ = null;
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
