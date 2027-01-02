/**
 * @file Cursor queue management for cursor-based scheduling.
 *
 *   Maintains a priority queue of cursors sorted by priority (lower = higher priority).
 */

import { VNodeFlags } from '../../client/types';
import { vnode_isDescendantOf, type VNodeJournal } from '../../client/vnode-utils';
import type { Container } from '../types';
import type { Cursor } from './cursor';
import { getCursorData, mergeCursorJournalAndBoundaries, type CursorData } from './cursor-props';
import { registerSingleton } from '../singletons';

// Every copy of core drains the same queues, since the tick that drains them is shared too.
/** Global cursor queue array. Cursors are sorted by priority. */
const globalCursorQueue = /*#__PURE__*/ registerSingleton<Cursor[]>('cursorQueue', () => []);

const pausedCursorQueue = /*#__PURE__*/ registerSingleton<Cursor[]>('pausedCursorQueue', () => []);

/**
 * Adds a cursor to the global queue.
 *
 * @param cursor - The cursor to add
 */
export function addCursorToQueue(container: Container, cursor: Cursor): void {
  const priority = getCursorData(cursor)!.$priority$;
  let insertIndex = globalCursorQueue.length;
  while (insertIndex && priority < getCursorData(globalCursorQueue[insertIndex - 1])!.$priority$) {
    insertIndex--;
  }
  globalCursorQueue.splice(insertIndex, 0, cursor);

  container.$pendingCount$++;
  container.$renderPromise$ ||= new Promise((r) => (container.$resolveRenderPromise$ = r));
}

/**
 * Gets the highest priority cursor (lowest priority number) from the queue.
 *
 * @returns The highest priority cursor, or null if queue is empty
 */
export function getHighestPriorityCursor(): Cursor | null {
  candidates: for (let i = 0; i < globalCursorQueue.length; i++) {
    const cursor = globalCursorQueue[i];
    for (let j = 0; j < pausedCursorQueue.length; j++) {
      if (vnode_isDescendantOf(cursor, pausedCursorQueue[j])) {
        continue candidates;
      }
    }
    return cursor;
  }

  return null;
}

export function pauseCursor(cursor: Cursor, container: Container): void {
  pausedCursorQueue.push(cursor);
  removeCursorFromQueue(cursor, container, true);
  container.$pendingCount$++;
}

export function resumeCursor(cursor: Cursor, container: Container): void {
  removeCursorFromPausedQueue(cursor, container);
  if (!(cursor.flags & VNodeFlags.Cursor)) {
    return;
  }
  addCursorToQueue(container, cursor);
}

export function abandonCursor(
  container: Container,
  targetCursorData: CursorData,
  cursor: Cursor
): void {
  const oldCursorData = getCursorData(cursor);
  if (!oldCursorData || oldCursorData === targetCursorData) {
    return;
  }

  removeCursorFromQueue(cursor, container, false);
  removeCursorFromPausedQueue(cursor, container);
  mergeCursorJournalAndBoundaries(targetCursorData, oldCursorData);

  oldCursorData.$afterFlushTasks$ = null;
  oldCursorData.$extraPromises$ = null;
  oldCursorData.$journal$ = null;
  oldCursorData.$commitBlockers$ = null;
  oldCursorData.$boundaries$ = null;
  oldCursorData.$position$ = null;
  oldCursorData.$promise$ = null;
}

/**
 * Removes a cursor from the global queue.
 *
 * @param cursor - The cursor to remove
 */
export function removeCursorFromQueue(
  cursor: Cursor,
  container: Container,
  keepCursorFlag?: boolean
): boolean {
  if (!keepCursorFlag) {
    cursor.flags &= ~VNodeFlags.Cursor;
  }
  return dequeue(globalCursorQueue, cursor, container);
}

function removeCursorFromPausedQueue(cursor: Cursor, container: Container) {
  return dequeue(pausedCursorQueue, cursor, container);
}

function dequeue(queue: Cursor[], cursor: Cursor, container: Container) {
  const index = queue.indexOf(cursor);
  if (index < 0) {
    return false;
  }
  queue.splice(index, 1);
  container.$pendingCount$--;
  return true;
}

/** Visits journals of other cursors whose DOM operations have not flushed yet. */
export function forEachPendingJournal(
  exclude: VNodeJournal,
  visit: (journal: VNodeJournal) => boolean | void
): boolean {
  for (let i = pausedCursorQueue.length - 1; i >= 0; i--) {
    const journal = getCursorData(pausedCursorQueue[i])?.$journal$;
    if (journal && journal !== exclude && journal.length > 0 && visit(journal)) {
      return true;
    }
  }
  for (let i = globalCursorQueue.length - 1; i >= 0; i--) {
    const journal = getCursorData(globalCursorQueue[i])?.$journal$;
    if (journal && journal !== exclude && journal.length > 0 && visit(journal)) {
      return true;
    }
  }
  return false;
}
