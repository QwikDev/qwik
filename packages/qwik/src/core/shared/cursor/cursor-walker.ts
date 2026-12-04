/**
 * @file Cursor walker implementation for cursor-based scheduling.
 *
 *   Implements depth-first traversal of the vDOM tree, processing dirty vNodes and their children.
 *   Handles promise blocking, time-slicing, and cursor position tracking.
 */

import { isServerPlatform } from '../platform/platform';
import { qTest } from '../utils/qdev';
import type { VNode } from '../vnode/vnode';
import {
  executeCleanup,
  executeComponentChore,
  executeCompute,
  executeInlineComponentChore,
  executeNodeDiff,
  executeNodeProps,
  executeReconcile,
  executeTasks,
} from './chore-execution';
import { addCursor, isCursor, type Cursor } from './cursor';
import {
  setCursorPosition,
  getCursorData,
  blockEarlyCommit,
  canCommitEarly,
  getHeldProjections,
  hasWaitingHosts,
  type CursorData,
} from './cursor-props';
import { ChoreBits } from '../vnode/enums/chore-bits.enum';
import {
  getHighestPriorityCursor,
  pauseCursor,
  removeCursorFromQueue,
  resumeCursor,
} from './cursor-queue';
import { executeFlushPhase } from './cursor-flush';
import { createMicroTask, createMacroTask } from '../platform/next-tick';
import { isPromise } from '../utils/promises';
import type { ValueOrPromise } from '../utils/types';
import { assertDefined, assertFalse } from '../error/assert';
import type { Container } from '../types';
import { VNodeFlags } from '../../client/types';
import { isDev, isServer } from '@qwik.dev/core/build';
import {
  addCursorBoundary,
  clearCursorBoundary,
  clearNearestCursorBoundary,
  getOwnCursorBoundary,
  resolveCursorBoundaries,
} from '../../use/use-cursor-boundary';
import { registerSingleton } from '../singletons';

const DEBUG = false;

const nextMicroTask = createMicroTask(processCursorQueue);
const nextMacroTask = createMacroTask(processCursorQueue);
const cursorTick = /*#__PURE__*/ registerSingleton('cursorTick', () => ({ isScheduled: false }));

export function triggerCursors(): void {
  if (!cursorTick.isScheduled) {
    cursorTick.isScheduled = true;
    nextMicroTask();
  }
}

/** Schedule continuation as macrotask to yield to browser (for time-slicing) */
function scheduleYield(): void {
  if (!cursorTick.isScheduled) {
    cursorTick.isScheduled = true;
    nextMacroTask();
  }
}

/**
 * Processes the cursor queue, walking each cursor in turn.
 *
 * @param options - Walk options (time budget, etc.)
 */
export function processCursorQueue(): void {
  cursorTick.isScheduled = false;
  const yieldTime = performance.now() + 15; // 16 ms = 60 FPS, use 15 to yield slightly before next frame

  let cursor: Cursor | null = null;
  while ((cursor = getHighestPriorityCursor())) {
    if (walkCursor(cursor, yieldTime)) {
      // Cursor overran time budget, yield to browser
      // Note that each tick we process at least one thing
      scheduleYield();
      return;
    }
  }
}

/**
 * Walks a cursor through the vDOM tree, processing dirty vNodes in depth-first order.
 *
 * The walker:
 *
 * 1. Starts from the cursor root (or resumes from cursor position)
 * 2. Processes dirty vNodes using executeChoreSequence
 * 3. If the vNode is not dirty, moves to the next vNode
 * 4. If the vNode is dirty, executes the chores
 * 5. If the chore is a promise, pauses the cursor and resumes in next tick
 * 6. If the time budget is exceeded, pauses the cursor and resumes in next tick
 * 7. Updates cursor position as it walks
 *
 * Note that there is only one walker for all containers in the app with the same Qwik version.
 *
 * @param cursor - The cursor to walk
 * @param until - Time budget (timestamp to yield by)
 * @returns `true` if the walk was paused due to time budget (do not process more cursors in this
 *   tick)
 */
export function walkCursor(cursor: Cursor, until: number): boolean | void {
  const isRunningOnServer = qTest ? isServerPlatform() : isServer;

  const cursorData = getCursorData(cursor)!;

  // Check if cursor is blocked by a promise
  if (cursorData.promise) {
    return;
  }

  const container = cursorData.container;
  isDev && assertDefined(container, 'Cursor container not found');

  // Check if cursor is already complete
  if (!cursor.dirty) {
    finishWalk(container, cursor, cursorData, isRunningOnServer);
    return;
  }

  const journal = (cursorData.journal ||= []);

  // Get starting position (resume from last position or start at root)
  let currentVNode: VNode | null = null;

  let count = 0;
  while ((currentVNode = cursorData.position)) {
    DEBUG && console.warn('walkCursor', currentVNode.toString());
    if (DEBUG && count++ > 1000) {
      throw new Error('Infinite loop detected in cursor walker');
    }
    // Skip if the vNode is not dirty
    if (!(currentVNode.dirty & ChoreBits.DIRTY_MASK)) {
      // Move to next node
      __EXPERIMENTAL__.pendingBoundary && clearNearestCursorBoundary(currentVNode);
      setCursorPosition(container, cursorData, getNextVNode(currentVNode, cursor, container));
      continue;
    }

    // Skip if the vNode is deleted
    if (currentVNode.flags & VNodeFlags.Deleted) {
      // if deleted, run cleanup if needed
      if (currentVNode.dirty & ChoreBits.CLEANUP) {
        executeCleanup(currentVNode, container);
      }
      if (currentVNode.dirty & ChoreBits.CHILDREN) {
        if (tryDescendDirtyChildren(container, cursorData, currentVNode, cursor)) {
          continue;
        }
      }
      // Clear dirty bits and move to next node
      currentVNode.dirty &= ~ChoreBits.DIRTY_MASK;
      setCursorPosition(container, cursorData, getNextVNode(currentVNode, cursor, container));
      continue;
    }

    const journalSizeBefore = journal.length;
    let result: ValueOrPromise<void> | undefined;
    try {
      // Execute chores in order
      if (currentVNode.dirty & ChoreBits.TASKS) {
        result = executeTasks(currentVNode, container, cursorData);
      } else if (currentVNode.dirty & ChoreBits.NODE_DIFF) {
        result = executeNodeDiff(currentVNode, container, journal, cursor);
      } else if (currentVNode.dirty & ChoreBits.COMPONENT) {
        result = executeComponentChore(currentVNode, container, journal, cursor) as Promise<void>;
      } else if (currentVNode.dirty & ChoreBits.INLINE_COMPONENT) {
        result = executeInlineComponentChore(currentVNode, container, journal, cursor);
      } else if (currentVNode.dirty & ChoreBits.RECONCILE) {
        result = executeReconcile(currentVNode, container, journal, cursor);
      } else if (currentVNode.dirty & ChoreBits.NODE_PROPS) {
        executeNodeProps(currentVNode, journal);
      } else if (currentVNode.dirty & ChoreBits.COMPUTE) {
        result = executeCompute(currentVNode, container);
      } else if (currentVNode.dirty & ChoreBits.CHILDREN) {
        if (tryDescendDirtyChildren(container, cursorData, currentVNode, cursor)) {
          continue;
        }
      }
    } catch (error) {
      container.handleError(error, currentVNode);
    }

    const hasJournaled = journal.length > journalSizeBefore;

    // Handle blocking promise
    if (result && isPromise(result)) {
      DEBUG && console.warn('walkCursor: blocking promise', currentVNode.toString());
      let journalSizeAtWait = journalSizeBefore;
      if (!isRunningOnServer && !hasJournaled && canCommitEarly(cursorData, currentVNode)) {
        // Show finished updates now instead of holding them behind this wait.
        executeFlushPhase(cursor, container);
        cursorData.$commitBlockers$ = null;
        journalSizeAtWait = 0;
      }
      addCursorBoundary(cursorData, currentVNode);
      // Store promise on cursor and pause
      const blockingPromise = result;
      cursorData.promise = blockingPromise;
      pauseCursor(cursor, container);

      const host = currentVNode;
      blockingPromise
        .catch((error) => {
          if (cursorData.promise === blockingPromise) {
            container.handleError(error, host);
          }
        })
        .finally(() => {
          if (cursorData.promise !== blockingPromise) {
            return;
          }
          cursorData.promise = null;
          if (journal.length > journalSizeAtWait && host.dirty & ChoreBits.DIRTY_MASK) {
            blockEarlyCommit(cursorData, host);
          }
          resumeCursor(cursor, container);
          triggerCursors();
        });
      return;
    }
    if (hasJournaled && currentVNode.dirty & ChoreBits.DIRTY_MASK) {
      // Its subtree is still rendering, so its journal entries are not yet a whole update.
      blockEarlyCommit(cursorData, currentVNode);
    }

    // Check time budget (only for DOM, not SSR)
    if (performance.now() >= until) {
      return true;
    }
  }
  isDev &&
    assertFalse(
      !!(cursor.dirty & ChoreBits.DIRTY_MASK && !cursorData.position),
      'Cursor is still dirty and position is not set after walking'
    );
  finishWalk(container, cursor, cursorData, isRunningOnServer);
}

function finishWalk(
  container: Container,
  cursor: Cursor,
  cursorData: CursorData,
  isServer: boolean
): void {
  if (!(cursor.dirty & ChoreBits.DIRTY_MASK)) {
    removeCursorFromQueue(cursor, container);
    DEBUG && console.warn('walkCursor: cursor done', cursor.toString());
    if (!isServer) {
      executeFlushPhase(cursor, container);
      // Cursor data outlives the walk; it must not keep vNodes alive.
      cursorData.journal = null;
      cursorData.$commitBlockers$ = null;
    }

    resolveCursorBoundaries(cursorData);
    clearCursorBoundary(cursor);

    if (cursorData.extraPromises) {
      Promise.all(cursorData.extraPromises).then(() => {
        resolveCursor(container);
      });
      return;
    }

    resolveCursor(container);
  }
}

export function resolveCursor(container: Container): void {
  DEBUG && console.warn(`walkCursor: cursor resolved, ${container.$pendingCount$} remaining`);
  container.$checkPendingCount$();
}

/**
 * If the vNode has dirty children, partitions them, sets cursor to first dirty child, and returns
 * that child. Otherwise clears CHILDREN bit and returns null.
 */
export function tryDescendDirtyChildren(
  container: Container,
  cursorData: CursorData,
  currentVNode: VNode,
  cursor: Cursor
): VNode | null {
  const dirtyChildren = currentVNode.dirtyChildren;
  if (!dirtyChildren || dirtyChildren.length === 0) {
    currentVNode.dirty &= ~ChoreBits.CHILDREN;
    clearNearestCursorBoundary(currentVNode);
    return null;
  }
  partitionDirtyChildren(dirtyChildren, currentVNode);
  currentVNode.nextDirtyChildIndex = 0;
  const next = getNextVNode(dirtyChildren[0], cursor, container)!;
  setCursorPosition(container, cursorData, next);
  return next;
}

/**
 * Partitions dirtyChildren array so non-projections come first, projections last. Uses in-place
 * swapping to avoid allocations.
 */
export function partitionDirtyChildren(dirtyChildren: VNode[], parent: VNode): void {
  let writeIndex = 0;
  for (let readIndex = 0; readIndex < dirtyChildren.length; readIndex++) {
    const child = dirtyChildren[readIndex];
    if (child.parent === parent) {
      // Non-projection, move to front
      if (writeIndex !== readIndex) {
        const temp = dirtyChildren[writeIndex];
        dirtyChildren[writeIndex] = child;
        dirtyChildren[readIndex] = temp;
      }
      writeIndex++;
    }
  }
}

/** @returns Next vNode to process, or null if traversal is complete */
export function getNextVNode(vNode: VNode, cursor: Cursor, container?: Container): VNode | null {
  if (vNode === cursor) {
    return cursor.dirty & ChoreBits.DIRTY_MASK ? cursor : null;
  }
  // Prefer slotParent (logical owner) for Projections, fall back to parent
  let parent: VNode | null = null;
  if (vNode.slotParent && vNode.slotParent.dirty & ChoreBits.CHILDREN) {
    parent = vNode.slotParent;
  } else if (vNode.parent && vNode.parent.dirty & ChoreBits.CHILDREN) {
    parent = vNode.parent;
  }

  if (!parent) {
    return cursor.dirty & ChoreBits.DIRTY_MASK ? cursor : null;
  }
  const dirtyChildren = parent.dirtyChildren!;
  let index = parent.nextDirtyChildIndex;

  const len = dirtyChildren!.length;
  let count = len;
  while (count-- > 0) {
    const nextVNode = dirtyChildren[index];
    if (nextVNode.dirty & ChoreBits.DIRTY_MASK) {
      if (
        (hasWaitingHosts() && holdForWaitingHost(nextVNode)) ||
        (container && splitCursorBoundary(container, nextVNode))
      ) {
        index++;
        if (index === len) {
          index = 0;
        }
        continue;
      }
      parent.nextDirtyChildIndex = (index + 1) % len;
      return nextVNode;
    }
    index++;
    if (index === len) {
      index = 0;
    }
  }
  // all array items checked, children are no longer dirty
  parent!.dirty &= ~ChoreBits.CHILDREN;
  parent!.dirtyChildren = null;
  parent!.nextDirtyChildIndex = 0;
  __EXPERIMENTAL__.pendingBoundary && clearNearestCursorBoundary(parent!);
  return getNextVNode(parent!, cursor, container);
}

/** Holds content that needs a waiting host's contexts until that host renders. */
function holdForWaitingHost(vNode: VNode): boolean {
  let root = vNode;
  while (root.parent) {
    root = root.parent;
  }
  const held = root.slotParent && getHeldProjections(root.slotParent);
  if (!held) {
    return false;
  }
  if (!held.includes(vNode)) {
    held.push(vNode);
  }
  return true;
}

function splitCursorBoundary(container: Container, vNode: VNode): boolean {
  if (!getOwnCursorBoundary(vNode)) {
    return false;
  }

  if (!isCursor(vNode)) {
    addCursor(container, vNode, 0);
  }
  return true;
}
