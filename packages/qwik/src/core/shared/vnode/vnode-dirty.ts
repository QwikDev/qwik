import { isServer } from '@qwik.dev/core/build';
import { qTest } from '../utils/qdev';
import { type VNodeJournal } from '../../client/vnode-utils';
import type { ISsrNode, SSRContainer } from '../../ssr/ssr-types';
import { addCursor, findCursor, isCursor } from '../cursor/cursor';
import { getCursorData } from '../cursor/cursor-props';
import { _executeSsrChores } from '../cursor/ssr-chore-execution';
import { isServerPlatform } from '../platform/platform';
import type { Container } from '../types';
import { throwErrorAndStop } from '../utils/log';
import { isPromise } from '../utils/promises';
import type { ValueOrPromise } from '../utils/types';
import { ChoreBits } from './enums/chore-bits.enum';
import type { VNodeOperation } from './types/dom-vnode-operation';
import type { VNode } from './vnode';

/** Reusable path array to avoid allocations */
const reusablePath: VNode[] = [];

/** Propagates CHILDREN dirty bits through the collected path up to the target ancestor */
function propagatePath(target: VNode): void {
  for (let i = 0; i < reusablePath.length; i++) {
    const child = reusablePath[i];
    const parent = reusablePath[i + 1] || target;
    parent.dirty |= ChoreBits.CHILDREN;
    parent.dirtyChildren ||= [];
    if (!parent.dirtyChildren.includes(child)) {
      parent.dirtyChildren.push(child);
    }
  }
}

/** Attach to the supplied cursor or find the nearest blocking one. */
export function propagateToCursorRoot(vNode: VNode, cursorRoot?: VNode): boolean {
  reusablePath.push(vNode);
  let current = vNode.slotParent || vNode.parent;
  while (current) {
    const currentIsCursor = isCursor(current);
    if (cursorRoot && currentIsCursor) {
      const cursorData = getCursorData(current)!;
      if (cursorData.position !== current) {
        cursorData.position = vNode;
      }
    }
    const reached = cursorRoot
      ? current === cursorRoot || current.dirty & ChoreBits.DIRTY_MASK
      : currentIsCursor;
    if (reached) {
      propagatePath(current);
      reusablePath.length = 0;
      return true;
    }
    reusablePath.push(current);
    current = current.slotParent || current.parent;
  }
  reusablePath.length = 0;
  if (cursorRoot) {
    throwErrorAndStop('Cursor root not found in current path!');
  }
  return false;
}

function isSsrNodeGuard(_vNode: VNode | ISsrNode): _vNode is ISsrNode {
  return qTest ? isServerPlatform() : isServer;
}
/**
 * Marks a vNode as dirty and propagates dirty bits up the tree.
 *
 * @param container - The container
 * @param vNode - The vNode to mark dirty
 * @param bits - The dirty bits to set
 * @param cursorRoot - If provided, propagate dirty bits up to this cursor root (used during diff).
 *   If null, will search for a blocking cursor or create a new one.
 */
export function markVNodeDirty(
  container: Container,
  vNode: VNode | ISsrNode,
  bits: ChoreBits,
  cursorRoot: VNode | null = null
): ValueOrPromise<void> {
  const prevDirty = vNode.dirty;
  vNode.dirty |= bits;
  if (isSsrNodeGuard(vNode)) {
    const result = _executeSsrChores(container as SSRContainer, vNode as ISsrNode);
    if (isPromise(result)) {
      container.$renderPromise$ = container.$renderPromise$
        ? container.$renderPromise$.then(() => result)
        : result;
    }
    return result;
  }
  const isRealDirty = bits & ChoreBits.DIRTY_MASK;
  // If already dirty, no need to propagate again
  if ((isRealDirty ? prevDirty & ChoreBits.DIRTY_MASK : prevDirty) || vNode === cursorRoot) {
    return;
  }
  const parent = vNode.slotParent || vNode.parent;

  // If cursorRoot is provided, propagate up to it
  if (cursorRoot && isRealDirty && parent && !parent.dirty) {
    propagateToCursorRoot(vNode, cursorRoot);
    return;
  }

  // We must attach to a cursor subtree if it exists
  if (parent && parent.dirty & ChoreBits.DIRTY_MASK) {
    if (isRealDirty) {
      parent.dirty |= ChoreBits.CHILDREN;
    }
    parent.dirtyChildren ||= [];
    if (!parent.dirtyChildren.includes(vNode)) {
      parent.dirtyChildren.push(vNode);
    }

    if (isRealDirty && vNode.dirtyChildren) {
      // this node is maybe an ancestor of the current cursor position
      // if so we must restart from here
      const cursor = findCursor(vNode);
      if (cursor) {
        const cursorData = getCursorData(cursor)!;
        let cursorPosition = cursorData.position;
        if (cursorPosition) {
          // find the ancestor of the cursor position that is current vNode
          while (cursorPosition !== cursor) {
            cursorPosition = cursorPosition.slotParent || cursorPosition.parent!;
            if (cursorPosition === vNode) {
              // set cursor position to this node
              cursorData.position = vNode;
              break;
            }
          }
        }
      }
    }
  } else if (!isCursor(vNode) && !propagateToCursorRoot(vNode)) {
    addCursor(container, vNode, 0);
  }
}

export function addVNodeOperation(journal: VNodeJournal, operation: VNodeOperation): void {
  while (journal.$mergedInto$) {
    journal = journal.$mergedInto$;
  }
  journal.push(operation);
}
