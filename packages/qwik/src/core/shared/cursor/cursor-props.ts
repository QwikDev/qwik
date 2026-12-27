import type { VNode } from '../vnode/vnode';
import { isCursor, type Cursor } from './cursor';
import { removeCursorFromQueue } from './cursor-queue';
import type { Container } from '../types';
import type { VNodeJournal } from '../../client/vnode-utils';
import type { Task } from '../../use/use-task';
import type { CursorBoundary } from '../../use/use-cursor-boundary';
import { ChoreBits } from '../vnode/enums/chore-bits.enum';

/** Key used to store pending node prop updates in vNode props. */
export const NODE_PROPS_DATA_KEY = ':nodeProps';
export const NODE_DIFF_DATA_KEY = ':nodeDiff';
export const HOST_SIGNAL = ':signal';
export const INLINE_COMPONENT_DATA_KEY = ':inlineComponentData';

export function queueQwikLoaderEvent(cursorData: CursorData, eventName: string) {
  while (cursorData.$mergedInto$) {
    cursorData = cursorData.$mergedInto$;
  }
  (cursorData.$events$ ||= new Set()).add(eventName);
}

export function blockEarlyCommit(cursorData: CursorData, vNode: VNode): void {
  (cursorData.$commitBlockers$ ||= []).push(vNode);
}

/** The journal may commit while `waitingVNode` waits only if no blocker is still rendering. */
export function canCommitEarly(cursorData: CursorData, waitingVNode: VNode): boolean {
  return !cursorData.$commitBlockers$?.some(
    (blocker) => blocker === waitingVNode || blocker.dirty & ChoreBits.DIRTY_MASK
  );
}

export interface CursorData {
  $events$?: Set<string>;
  $afterFlushTasks$: Task[] | null;
  $extraPromises$: Promise<void>[] | null;
  $journal$: VNodeJournal | null;
  /** VNodes whose subtrees must finish rendering before the journal may commit early. */
  $commitBlockers$: VNode[] | null;
  $container$: Container;
  $position$: VNode | null;
  $priority$: number;
  $promise$: Promise<void> | null;
  $boundaries$: CursorBoundary[] | null;
  /** The cursor that commits what a render still queues here. */
  $mergedInto$?: CursorData;
}

/**
 * Sets the cursor position in a cursor vNode.
 *
 * @param vNode - The cursor vNode
 * @param position - The vNode position to set, or null for root
 */
export function setCursorPosition(
  container: Container,
  cursorData: CursorData,
  position: VNode | null
): void {
  cursorData.$position$ = position;
  if (position && isCursor(position)) {
    mergeCursors(container, cursorData, position);
  }
}

export function mergeCursors(
  container: Container,
  newCursorData: CursorData,
  oldCursor: VNode
): void {
  const oldCursorData = getCursorData(oldCursor);
  if (!oldCursorData || oldCursorData === newCursorData) {
    return;
  }

  // delete from global cursors queue
  removeCursorFromQueue(oldCursor, container);
  newCursorData.$afterFlushTasks$ = append(
    newCursorData.$afterFlushTasks$,
    oldCursorData.$afterFlushTasks$
  );
  newCursorData.$extraPromises$ = append(
    newCursorData.$extraPromises$,
    oldCursorData.$extraPromises$
  );
  if (oldCursorData.$events$) {
    for (const event of oldCursorData.$events$) {
      queueQwikLoaderEvent(newCursorData, event);
    }
  }
  oldCursorData.$events$ = undefined;
  oldCursorData.$mergedInto$ = newCursorData;
  const oldJournal = oldCursorData.$journal$;
  mergeCursorJournalAndBoundaries(newCursorData, oldCursorData);
  if (oldJournal && oldJournal !== newCursorData.$journal$) {
    oldJournal.$mergedInto$ = newCursorData.$journal$ ||= [];
  }
  blockEarlyCommit(newCursorData, oldCursor);
}

function append<T>(current: T[] | null, old: T[] | null) {
  if (!old?.length) {
    return current;
  }
  if (!current) {
    return old;
  }
  current.push(...old);
  return current;
}

export function mergeCursorJournalAndBoundaries(target: CursorData, old: CursorData): void {
  target.$journal$ = append(target.$journal$, old.$journal$);
  const oldBoundaries = old.$boundaries$;
  if (__EXPERIMENTAL__.pendingBoundary && oldBoundaries) {
    const boundaries = (target.$boundaries$ ||= []);
    for (let i = 0; i < oldBoundaries.length; i++) {
      const boundary = oldBoundaries[i];
      if (!boundaries.includes(boundary)) {
        boundaries.push(boundary);
      }
    }
  }
}

/**
 * Gets the cursor data from a vNode.
 *
 * @param vNode - The vNode
 * @returns The cursor data, or null if none or not a cursor
 */
export function getCursorData(vNode: Cursor): CursorData | null {
  return vNode.$cursorData$ ?? null;
}

/**
 * Sets the cursor data on a vNode.
 *
 * @param vNode - The vNode
 * @param cursorData - The cursor data to set, or null to clear
 */
export function setCursorData(vNode: Cursor, cursorData: CursorData): void {
  vNode.$cursorData$ = cursorData;
}
