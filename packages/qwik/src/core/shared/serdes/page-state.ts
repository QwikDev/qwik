import { registerSingleton } from '../singletons';
import type { RootScan, StateCursor } from './state-scan';

export type PageState = {
  $cursor$: StateCursor;
  $scans$: Map<number, RootScan>;
  $scanRoot$: (rootId: number) => RootScan;
  $loaded$: Map<number, boolean>;
  $searchedWithoutGraph$?: boolean;
};

export const pageStates = /*#__PURE__*/ registerSingleton(
  'pageStates',
  () => new WeakMap<object, PageState>()
);

export const getPageState = (container: object): PageState | undefined => pageStates.get(container);

export const getRootScan = (state: PageState, rootId: number): RootScan => {
  let scan = state.$scans$.get(rootId);
  if (!scan) {
    state.$scans$.set(rootId, (scan = state.$scanRoot$(rootId)));
  }
  return scan;
};

export const rootOf = /*#__PURE__*/ registerSingleton(
  'rootOf',
  () => new WeakMap<object, number>()
);

const restoring = /*#__PURE__*/ registerSingleton('restoringRoot', () => ({
  $id$: -1,
  $leads$: 0,
}));

const isObjectLike = (value: unknown): value is object =>
  (typeof value === 'object' && value !== null) || typeof value === 'function';

export const noteLeadToCode = (): void => {
  restoring.$leads$++;
};

export const leadsToCodeSoFar = (): number => restoring.$leads$;

export const noteInlineValue = (value: unknown, leadsBefore: number): void => {
  if (
    restoring.$id$ !== -1 &&
    restoring.$leads$ !== leadsBefore &&
    isObjectLike(value) &&
    !rootOf.has(value)
  ) {
    rootOf.set(value, restoring.$id$);
  }
};

export const beginRootRestore = (rootId: number): number => {
  const outer = restoring.$id$;
  restoring.$id$ = rootId;
  return outer;
};

export const endRootRestore = (outer: number): void => {
  restoring.$id$ = outer;
};

export const noteRoot = (value: unknown, rootId: number): void => {
  if (isObjectLike(value)) {
    rootOf.set(value, rootId);
  }
};

export const computedsMadeBy = /*#__PURE__*/ registerSingleton(
  'computedsMadeBy',
  () => new WeakMap<object, unknown[]>()
);
