import type { VNodeRefId } from '../../client/vnode-utils';
import { Brand, hasBrand } from '../utils/brand';
import type { DeserializeContainer } from '../types';
import { Constants, TypeIds } from './constants';
import { beginRootRestore, endRootRestore, getRootScan, noteRoot, pageStates } from './page-state';

export const enum ItemKind {
  Other,
  Root,
  Qrl,
  Host,
  Array,
  Typed,
  Colon,
}

/**
 * Reads the page's state without restoring it, one item at a time. Each state form only decodes;
 * what to follow is decided by `scanRoot`. Items of an array or a typed value come last first.
 */
export interface StateCursor {
  /** Points at the value of root `rootId`; false when the root can't be read any more. */
  $open$(rootId: number): boolean;
  $close$(): void;
  /** Reads the next item. `Array` and `Typed` leave their `$count$` items next. */
  $next$(): ItemKind;
  /** Moves past the next item and everything in it. */
  $skipItem$(): void;
  /** `Root`: the root id. */
  $id$: number;
  /** `Typed`: the type. */
  $type$: TypeIds;
  /** `Array`, `Typed`: the number of items. */
  $count$: number;
  /** `Qrl`: its text. */
  $qrlText$: string;
  /** `Host`: the vnode ref. */
  $host$: VNodeRefId | null;
  /** The string root `rootId` holds, or null. */
  $rootString$(rootId: number): string | null;
  /** The vnode root `rootId` holds, as a ref or the restored vnode, or null. */
  $rootHost$(rootId: number): unknown;
}

/** What one root reaches in one step. */
export type RootScan = {
  /** Roots it refers to: values, QRL captures, effect consumers that are not components. */
  $refs$: number[];
  /** Its QRLs, as pairs of chunk and symbol root ids. */
  $qrls$: number[];
  /** Components that render when it changes: vnode refs, or restored vnodes. */
  $hosts$: unknown[];
  $isTask$: boolean;
};

/**
 * The payload items not to follow, by type; every other item is followed, so a new item fetches too
 * much rather than missing a computed. Null: follow nothing.
 */
export const SKIPPED_ITEMS = {
  [TypeIds.Plain]: [],
  [TypeIds.RootRef]: [],
  [TypeIds.ForwardRef]: [],
  [TypeIds.Constant]: [],
  [TypeIds.Array]: [],
  [TypeIds.Object]: [],
  [TypeIds.URL]: [],
  [TypeIds.Date]: [],
  [TypeIds.Regex]: [],
  [TypeIds.QRL]: [],
  [TypeIds.VNode]: [],
  [TypeIds.RefVNode]: [],
  [TypeIds.BigInt]: [],
  [TypeIds.URLSearchParams]: [],
  [TypeIds.ForwardRefs]: null,
  [TypeIds.TemporalDuration]: [],
  [TypeIds.TemporalInstant]: [],
  [TypeIds.TemporalPlainDate]: [],
  [TypeIds.TemporalPlainDateTime]: [],
  [TypeIds.TemporalPlainMonthDay]: [],
  [TypeIds.TemporalPlainTime]: [],
  [TypeIds.TemporalPlainYearMonth]: [],
  [TypeIds.TemporalZonedDateTime]: [],
  [TypeIds.Error]: [],
  [TypeIds.Promise]: [],
  [TypeIds.Set]: [],
  [TypeIds.Map]: [],
  [TypeIds.Uint8Array]: [],
  // [qrl, flags, index, host]
  [TypeIds.Task]: [1, 2, 3],
  // A component's QRL is a render function, found through what subscribes to state.
  [TypeIds.Component]: null,
  [TypeIds.Signal]: [],
  // [func, args, flags, host, ...effects]
  [TypeIds.WrappedSignal]: [0, 2, 3],
  // [qrl, effects, value, owner]
  [TypeIds.ComputedSignal]: [3],
  // [qrl, effects, loadingEffects, errorEffects, error, flags, value, concurrency, timeout, owner]
  [TypeIds.AsyncSignal]: [4, 5, 7, 8, 9],
  [TypeIds.SerializerSignal]: [3],
  // [target, flags, effects, ...innerStores]
  [TypeIds.Store]: [1],
  [TypeIds.FormData]: [],
  // [type, key, varProps, constProps, children, toSort]
  [TypeIds.JSXNode]: [0, 1, 5],
  // [owner, varProps, constProps, effects, omitChildren]
  [TypeIds.PropsProxy]: [0, 4],
  [TypeIds.SubscriptionData]: [],
  // [consumer, property, data]: `scanRoot` reads the consumer
  [TypeIds.EffectSubscription]: [2],
  [TypeIds.SubscriptionPatch]: [],
  [TypeIds.SubscriptionDataConstTrue]: [],
  [TypeIds.SubscriptionDataConstFalse]: [],
  [TypeIds.EffectSubscriptionNoData]: [],
} satisfies Record<TypeIds, readonly number[] | null>;

const isEffectSubscription = (type: TypeIds) =>
  type === TypeIds.EffectSubscription || type === TypeIds.EffectSubscriptionNoData;

const walkItem = (cursor: StateCursor, scan: RootScan, kind: ItemKind): void => {
  if (kind === ItemKind.Root) {
    scan.$refs$.push(cursor.$id$);
  } else if (kind === ItemKind.Qrl) {
    scanQrlText(scan, cursor.$qrlText$);
  } else if (kind === ItemKind.Array) {
    for (let i = cursor.$count$; i > 0; i--) {
      walkItem(cursor, scan, cursor.$next$());
    }
  } else if (kind === ItemKind.Typed) {
    walkTyped(cursor, scan, cursor.$type$, cursor.$count$);
  }
};

const walkTyped = (cursor: StateCursor, scan: RootScan, type: TypeIds, count: number): void => {
  const skipped: readonly number[] | null = SKIPPED_ITEMS[type];
  const isEffect = isEffectSubscription(type);
  if (skipped && !skipped.length && !isEffect) {
    for (let i = count; i > 0; i--) {
      walkItem(cursor, scan, cursor.$next$());
    }
    return;
  }
  let isComponent = false;
  for (let i = count - 1; i >= 0; i--) {
    if (!skipped || skipped.includes(i)) {
      cursor.$skipItem$();
      continue;
    }
    const kind = cursor.$next$();
    if (!isEffect || i > 1) {
      walkItem(cursor, scan, kind);
    } else if (i === 1) {
      isComponent = kind === ItemKind.Colon;
      walkItem(cursor, scan, kind);
    } else {
      walkConsumer(cursor, scan, kind, isComponent);
    }
  }
};

/** An effect's consumer: a task or a signal to follow, or a component that renders. */
const walkConsumer = (
  cursor: StateCursor,
  scan: RootScan,
  kind: ItemKind,
  isComponent: boolean
): void => {
  if (kind === ItemKind.Host) {
    if (isComponent) {
      scan.$hosts$.push(cursor.$host$);
    }
    return;
  }
  if (kind === ItemKind.Root) {
    const rootId = cursor.$id$;
    const host = cursor.$rootHost$(rootId);
    if (host == null) {
      scan.$refs$.push(rootId);
    } else if (isComponent) {
      scan.$hosts$.push(host);
    }
    return;
  }
  walkItem(cursor, scan, kind);
};

/** What root `rootId` reaches in one step, read without restoring anything. */
export const scanRoot = (cursor: StateCursor, rootId: number): RootScan => {
  const scan: RootScan = { $refs$: [], $qrls$: [], $hosts$: [], $isTask$: false };
  if (cursor.$open$(rootId)) {
    try {
      const kind = cursor.$next$();
      scan.$isTask$ = kind === ItemKind.Typed && cursor.$type$ === TypeIds.Task;
      walkItem(cursor, scan, kind);
    } finally {
      cursor.$close$();
    }
  }
  return scan;
};

/** `chunkRootId#symbolDelta#captureDeltas`: the chunk and symbol roots, and the captured roots. */
export const scanQrlText = (scan: RootScan, text: string): void => {
  const firstHash = text.indexOf('#');
  if (firstHash === -1) {
    return;
  }
  const secondHash = text.indexOf('#', firstHash + 1);
  const chunkRootId = Number(text.slice(0, firstHash));
  const symbolRootId =
    chunkRootId +
    Number(secondHash === -1 ? text.slice(firstHash + 1) : text.slice(firstHash + 1, secondHash));
  scan.$qrls$.push(chunkRootId, symbolRootId);
  if (secondHash === -1) {
    return;
  }
  let previous = symbolRootId;
  let start = secondHash + 1;
  for (let i = start; i <= text.length; i++) {
    if (i === text.length || text.charCodeAt(i) === 32) {
      if (i > start) {
        previous += Number(text.slice(start, i));
        scan.$refs$.push(previous);
      }
      start = i + 1;
    }
  }
};

const isVNodeType = (type: unknown) => type === TypeIds.VNode || type === TypeIds.RefVNode;

/** Reads JSON state: `[type, value, type, value, …]`, each payload in the same form. */
export class JsonStateCursor implements StateCursor {
  $id$ = 0;
  $type$ = TypeIds.Plain;
  $count$ = 0;
  $qrlText$ = '';
  $host$: VNodeRefId | null = null;
  /** Open arrays, the index of their next item, and the index they stop at. */
  private $arrays$: unknown[][] = [];
  private $nextItem$: number[] = [];
  private $lastItem$: number[] = [];

  constructor(
    public $data$: unknown[],
    private $container$: DeserializeContainer
  ) {}

  $open$(rootId: number): boolean {
    if (this.$data$[rootId * 2] === TypeIds.Plain) {
      return false;
    }
    this.$push$(this.$data$, rootId, rootId);
    return true;
  }

  $close$(): void {
    this.$arrays$.length = this.$nextItem$.length = this.$lastItem$.length = 0;
  }

  private $push$(array: unknown[], next: number, last: number): void {
    this.$arrays$.push(array);
    this.$nextItem$.push(next);
    this.$lastItem$.push(last);
  }

  /** The array holding the next item; moves past that item. */
  private $take$(): [unknown[], number] {
    let top = this.$arrays$.length - 1;
    while (this.$nextItem$[top] < this.$lastItem$[top]) {
      this.$arrays$.pop();
      this.$nextItem$.pop();
      this.$lastItem$.pop();
      top--;
    }
    return [this.$arrays$[top], this.$nextItem$[top]--];
  }

  $skipItem$(): void {
    this.$take$();
  }

  $next$(): ItemKind {
    const [array, item] = this.$take$();
    const type = array[item * 2] as TypeIds;
    const value = array[item * 2 + 1];
    switch (type) {
      case TypeIds.RootRef:
        this.$id$ = parseInt(value as string, 10);
        return ItemKind.Root;
      case TypeIds.ForwardRef: {
        const rootId = Number(this.$container$.$forwardRefs$?.[value as number]);
        if (rootId >= 0) {
          this.$id$ = rootId;
          return ItemKind.Root;
        }
        return ItemKind.Other;
      }
      case TypeIds.QRL:
        if (typeof value === 'string') {
          this.$qrlText$ = value;
          return ItemKind.Qrl;
        }
        return ItemKind.Other;
      case TypeIds.VNode:
      case TypeIds.RefVNode:
        this.$host$ = value as VNodeRefId;
        return ItemKind.Host;
      case TypeIds.Constant:
        return value === Constants.Colon ? ItemKind.Colon : ItemKind.Other;
      case TypeIds.Plain:
        return value === ':' ? ItemKind.Colon : ItemKind.Other;
    }
    if (!Array.isArray(value)) {
      return ItemKind.Other;
    }
    const count = value.length / 2;
    this.$push$(value, count - 1, 0);
    this.$count$ = count;
    if (type === TypeIds.Array) {
      return ItemKind.Array;
    }
    this.$type$ = type;
    return ItemKind.Typed;
  }

  $rootString$(rootId: number): string | null {
    const value = this.$data$[rootId * 2 + 1];
    return this.$data$[rootId * 2] === TypeIds.Plain && typeof value === 'string' ? value : null;
  }

  $rootHost$(rootId: number): unknown {
    const type = this.$data$[rootId * 2];
    const value = this.$data$[rootId * 2 + 1];
    if (isVNodeType(type)) {
      return value;
    }
    return type === TypeIds.Plain && hasBrand(value, Brand.VNode) ? value : null;
  }
}

export const setPageStateCursor = (container: object, cursor: StateCursor): void => {
  pageStates.set(container, {
    $cursor$: cursor,
    $scans$: new Map(),
    $scanRoot$: (rootId) => scanRoot(cursor, rootId),
  });
};

/**
 * Called by each state form before it restores root `rootId`, and before a JSON entry is
 * overwritten. `source` is what the proxy reads (the JSON array or the binary reader), so that a
 * `_deserialize` payload, read by a proxy of its own, is not taken for the page's state. Returns
 * what `afterRootRestore` takes.
 */
export const beforeRootRestore = (
  container: object,
  source: unknown,
  rootId: number
): number | null => {
  const state = pageStates.get(container);
  if (
    !state ||
    (state.$cursor$ !== source && (state.$cursor$ as JsonStateCursor).$data$ !== source)
  ) {
    return null;
  }
  if (state.$cursor$ !== source) {
    getRootScan(state, rootId);
  }
  return beginRootRestore(rootId);
};

export const afterRootRestore = (outer: number | null, rootId: number, value: unknown): void => {
  if (outer !== null) {
    noteRoot(value, rootId);
    endRootRestore(outer);
  }
};
