import { vnode_getProp, vnode_setProp } from '../client/vnode-utils';
import type { Signal } from '../reactive-primitives/signal.public';
import type { CursorData } from '../shared/cursor/cursor-props';
import { QCursorBoundary } from '../shared/utils/markers';
import type { VNode } from '../shared/vnode/vnode';
import { useSignal } from './use-signal';

/** @internal */
export type CursorBoundary = Signal<number>;

/** @internal */
export const useCursorBoundary = (): CursorBoundary => {
  if (!__EXPERIMENTAL__.pendingBoundary) {
    throw new Error(
      'useCursorBoundary is experimental and must be enabled with `experimental: ["pendingBoundary"]` in the `qwikVite` plugin.'
    );
  }
  return useSignal(0);
};

export function addCursorBoundary(cursorData: CursorData, vNode: VNode): void {
  if (!__EXPERIMENTAL__.pendingBoundary) {
    return;
  }
  let boundary: CursorBoundary | null = null;
  // The cursor itself can start below the boundary.
  for (let current: VNode | null = vNode; current && !boundary; ) {
    boundary = getOwnCursorBoundary(current);
    current = current.slotParent || current.parent;
  }
  if (!boundary) {
    return;
  }
  const boundaries = (cursorData.boundaries ||= []);
  if (!boundaries.includes(boundary)) {
    boundaries.push(boundary);
    boundary.value++;
  }
}

export function resolveCursorBoundaries(cursorData: CursorData): void {
  if (!__EXPERIMENTAL__.pendingBoundary) {
    return;
  }
  const boundaries = cursorData.boundaries;
  if (!boundaries) {
    return;
  }
  cursorData.boundaries = null;
  for (let i = 0; i < boundaries.length; i++) {
    const boundary = boundaries[i];
    boundary.value = Math.max(0, boundary.value - 1);
  }
}

export function getOwnCursorBoundary(vNode: VNode): CursorBoundary | null {
  if (!__EXPERIMENTAL__.pendingBoundary) {
    return null;
  }
  return (vnode_getProp(vNode, QCursorBoundary, null) as CursorBoundary | null | undefined) || null;
}

export function clearCursorBoundary(vNode: VNode): void {
  if (__EXPERIMENTAL__.pendingBoundary && vNode.props && QCursorBoundary in vNode.props) {
    vnode_setProp(vNode, QCursorBoundary, null);
  }
}
