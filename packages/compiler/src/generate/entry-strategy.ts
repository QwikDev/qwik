/**
 * Which chunk group a segment joins. `smart` follows main's optimizers: the code that renders a
 * root goes to `<origin>_render_<root>`, the rest of the root to `<origin>_entry_<root>`.
 */
import type { EntryStrategy, SegmentAnalysis } from '@qwik.dev/optimizer';
import {
  BoundaryKind,
  BoundaryRole,
  QrlBodyKind,
  type LinkedModule,
  type LinkedQrl,
  type QrlId,
} from '../schema';
import { fileStem } from '../analyse/root-context';

/** `null`: render and interaction code both use it, so it gets its own chunk. */
export type SegmentGroup = 'render' | 'entry' | null;

type EntrySegment = Pick<SegmentAnalysis, 'name' | 'origin'> & {
  rootContext: string | null;
  group: SegmentGroup;
};

/** Which code a segment's own code runs with, as flags. */
const enum CodeUse {
  None = 0,
  Render = 1,
  Interaction = 2,
  Both = 3,
}

const enum SegmentKind {
  Component,
  /** Authored code: handlers, `$()`, tasks, computeds, callbacks. */
  Interaction,
  /** A pure value; the client function that uses it prints its own copy. */
  ValueBuilder,
  /** Compiler-made render code: arms, rows, content, projections. */
  RenderPart,
  LiftedFunction,
}

/** Roles whose function returns content; render programs are recognised by their body. */
const CONTENT_ROLES: ReadonlySet<BoundaryRole> = new Set([
  BoundaryRole.Content,
  BoundaryRole.CatchFallback,
  BoundaryRole.Slot,
]);

const VALUE_ROLES: ReadonlySet<BoundaryRole> = new Set([
  BoundaryRole.Expression,
  BoundaryRole.Branch,
  BoundaryRole.CollectionKey,
]);

function segmentKindOf(module: LinkedModule, qrl: LinkedQrl): SegmentKind {
  if (qrl.boundary.kind === BoundaryKind.Component) {
    return SegmentKind.Component;
  }
  if (qrl.boundary.kind !== BoundaryKind.Implicit) {
    return SegmentKind.Interaction;
  }
  const role = qrl.boundary.role;
  if (isValueContentHole(module, qrl)) {
    return SegmentKind.ValueBuilder;
  }
  if (drawsDom(qrl)) {
    return SegmentKind.RenderPart;
  }
  if (role === BoundaryRole.Function) {
    return SegmentKind.LiftedFunction;
  }
  return VALUE_ROLES.has(role) ? SegmentKind.ValueBuilder : SegmentKind.Interaction;
}

function drawsDom(qrl: LinkedQrl): boolean {
  if (qrl.boundary.kind === BoundaryKind.Component) {
    return true;
  }
  // A branch condition shares its arms' role but is a value, not a program.
  return (
    qrl.boundary.kind === BoundaryKind.Implicit &&
    (qrl.body.b === QrlBodyKind.Program || CONTENT_ROLES.has(qrl.boundary.role))
  );
}

/** A content hole that only wraps a value, so the client prints its own copy. */
export function isValueContentHole(module: LinkedModule, qrl: LinkedQrl): boolean {
  return (
    qrl.boundary.kind === BoundaryKind.Implicit &&
    qrl.boundary.role === BoundaryRole.Content &&
    !usesDomSegment(module, qrl, new Set())
  );
}

/** Lifted functions it calls count too: their JSX renders on the hole's behalf. */
function usesDomSegment(module: LinkedModule, qrl: LinkedQrl, visited: Set<QrlId>): boolean {
  for (const id of [...qrl.dependencies.qrls, ...qrl.dependencies.functions]) {
    if (visited.has(id)) {
      continue;
    }
    visited.add(id);
    const used = module.qrls.find((candidate) => candidate.id === id);
    if (used === undefined) {
      continue;
    }
    const isLiftedFunction =
      used.boundary.kind === BoundaryKind.Implicit && used.boundary.role === BoundaryRole.Function;
    if (drawsDom(used) || (isLiftedFunction && usesDomSegment(module, used, visited))) {
      return true;
    }
  }
  return false;
}

/**
 * Render parts and lifted functions join the group of the segments that use them; a cycle settles
 * at a fixed point, since uses only grow.
 */
export function planSegmentGroups(module: LinkedModule): ReadonlyMap<QrlId, SegmentGroup> {
  const usersOf = new Map<QrlId, LinkedQrl[]>();
  // A lifted function handed over as a QRL value loads lazily, whoever holds the reference.
  const passedAsQrl = new Set<QrlId>();
  const kinds = new Map<QrlId, SegmentKind>();
  for (const qrl of module.qrls) {
    kinds.set(qrl.id, segmentKindOf(module, qrl));
  }
  const addUser = (used: QrlId, user: LinkedQrl): void => {
    const users = usersOf.get(used);
    if (users === undefined) {
      usersOf.set(used, [user]);
    } else {
      users.push(user);
    }
  };
  for (const user of module.qrls) {
    for (const used of user.dependencies.qrls) {
      if (kinds.get(used) === SegmentKind.LiftedFunction) {
        passedAsQrl.add(used);
      } else {
        addUser(used, user);
      }
    }
    for (const called of user.dependencies.functions) {
      addUser(called, user);
    }
  }
  const codeUses = new Map<QrlId, CodeUse>();
  const codeUseOfUsers = (qrl: LinkedQrl): CodeUse => {
    let use = CodeUse.None;
    for (const user of usersOf.get(qrl.id) ?? []) {
      use |= codeUses.get(user.id) ?? CodeUse.None;
    }
    return use;
  };
  const codeUseOf = (qrl: LinkedQrl): CodeUse => {
    const hasUsers = usersOf.has(qrl.id);
    switch (kinds.get(qrl.id)!) {
      case SegmentKind.Component:
        return CodeUse.Render;
      case SegmentKind.Interaction:
        return CodeUse.Interaction;
      // Its segment file ships with the handlers, its copy with whoever uses it.
      case SegmentKind.ValueBuilder:
        return CodeUse.Interaction | codeUseOfUsers(qrl);
      case SegmentKind.RenderPart:
        return hasUsers ? codeUseOfUsers(qrl) : CodeUse.Render;
      case SegmentKind.LiftedFunction: {
        const loadsWithHandlers = passedAsQrl.has(qrl.id) || !hasUsers;
        return (loadsWithHandlers ? CodeUse.Interaction : CodeUse.None) | codeUseOfUsers(qrl);
      }
    }
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (const qrl of module.qrls) {
      const use = codeUseOf(qrl);
      if (use !== (codeUses.get(qrl.id) ?? CodeUse.None)) {
        codeUses.set(qrl.id, use);
        changed = true;
      }
    }
  }
  const groups = new Map<QrlId, SegmentGroup>();
  for (const qrl of module.qrls) {
    groups.set(qrl.id, segmentGroupOf(kinds.get(qrl.id)!, codeUses.get(qrl.id) ?? CodeUse.None));
  }
  return groups;
}

function segmentGroupOf(kind: SegmentKind, use: CodeUse): SegmentGroup {
  switch (kind) {
    case SegmentKind.Component:
      return 'render';
    case SegmentKind.Interaction:
    case SegmentKind.ValueBuilder:
      return 'entry';
    case SegmentKind.RenderPart:
    case SegmentKind.LiftedFunction:
      break;
  }
  switch (use) {
    case CodeUse.Render:
      return 'render';
    case CodeUse.Interaction:
      return 'entry';
    case CodeUse.Both:
      return null;
    // Only segments of a cycle nothing else uses read nothing; they keep their own default.
    case CodeUse.None:
      return kind === SegmentKind.RenderPart ? 'render' : 'entry';
  }
}

export function resolveSegmentEntry(
  strategy: EntryStrategy | undefined,
  segment: EntrySegment
): string | null {
  if (strategy === undefined) {
    return null;
  }
  const manual =
    strategy.type === 'inline' || strategy.type === 'hoist' ? undefined : strategy.manual;
  if (manual !== undefined && segment.name in manual) {
    return manual[segment.name];
  }
  switch (strategy.type) {
    case 'single':
      return 'entry_segments';
    case 'inline':
    case 'hoist':
    case 'segment':
      return null;
    case 'smart':
      return segment.group === null ? null : rootEntry(segment, segment.group);
  }
}

const ROUTE_PARAM_FILE_STEM = /^\[\[\.\.\.(.+)\]\]$|^\[(.+)\]$/;

function rootEntry(segment: EntrySegment, group: 'entry' | 'render'): string | null {
  const root = segment.rootContext;
  if (root === null) {
    return null;
  }
  // Main names a root that shares the route parameter's name after the raw file stem.
  const stem = fileStem(segment.origin);
  const routeParam = stem.match(ROUTE_PARAM_FILE_STEM)?.slice(1).find(Boolean);
  return `${segment.origin}_${group}_${routeParam === root ? stem : root}`;
}
