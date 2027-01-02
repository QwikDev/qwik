import type { VNodeRefId } from '../../client/vnode-utils';
import { Brand, hasBrand } from '../utils/brand';
import { parseRootDeltas, splitQrlText } from '../qrl/capture-deltas';
import type { DeserializeContainer } from '../types';
import { Constants, ownerItemIndex, TypeIds } from './constants';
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

export interface StateCursor {
  $open$(rootId: number): boolean;
  $close$(): void;
  $next$(): ItemKind;
  $skipItem$(): void;
  $id$: number;
  $type$: TypeIds;
  $count$: number;
  $qrlText$: string;
  $host$: VNodeRefId | null;
  $rootString$(rootId: number): string | null;
  $rootHost$(rootId: number): unknown;
}

export type RootScan = {
  $refs$: number[];
  $qrls$: number[];
  $hosts$: unknown[];
};

const skippedItemIndex = (type: TypeIds): number =>
  type === TypeIds.Component ? 0 : ownerItemIndex(type);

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
  const skipped = skippedItemIndex(type);
  const isEffect = type === TypeIds.EffectSubscription || type === TypeIds.EffectSubscriptionNoData;
  let isComponent = false;
  for (let i = count - 1; i >= 0; i--) {
    if (i === skipped) {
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

export const scanRoot = (cursor: StateCursor, rootId: number): RootScan => {
  const scan: RootScan = { $refs$: [], $qrls$: [], $hosts$: [] };
  if (cursor.$open$(rootId)) {
    try {
      walkItem(cursor, scan, cursor.$next$());
    } finally {
      cursor.$close$();
    }
  }
  return scan;
};

export const scanQrlText = (scan: RootScan, text: string): void => {
  const parts = splitQrlText(text);
  if (parts) {
    scan.$qrls$.push(parts.$chunkRootId$, parts.$symbolRootId$);
    scan.$refs$.push(...parseRootDeltas(text, parts.$capturesAt$, parts.$symbolRootId$));
  }
};

export class JsonStateCursor implements StateCursor {
  $id$ = 0;
  $type$ = TypeIds.Plain;
  $count$ = 0;
  $qrlText$ = '';
  $host$: VNodeRefId | null = null;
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
    if (type === TypeIds.VNode || type === TypeIds.RefVNode) {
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
    $loaded$: new Map(),
  });
};

export const beforeRootRestore = (
  container: object,
  source: unknown,
  rootId: number
): number | null => {
  const state = pageStates.get(container);
  if (!state) {
    return null;
  }
  const isJsonState = state.$cursor$ !== source;
  if (isJsonState) {
    if ((state.$cursor$ as JsonStateCursor).$data$ !== source) {
      return null;
    }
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

export const noteRestoredRoot = (
  container: object,
  source: unknown,
  rootId: number,
  value: unknown
): void => afterRootRestore(beforeRootRestore(container, source, rootId), rootId, value);
