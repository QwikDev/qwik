import { registerSingleton } from '../singletons';
import type { RootScan, StateCursor } from './state-scan';

/** The page's state reader and what it read so far. */
export type PageState = {
  $cursor$: StateCursor;
  $scans$: Map<number, RootScan>;
  $scanRoot$: (rootId: number) => RootScan;
};

export const pageStates = /*#__PURE__*/ registerSingleton(
  'pageStates',
  () => new WeakMap<object, PageState>()
);

export const getPageState = (container: object): PageState | undefined => pageStates.get(container);

/** The scan of root `rootId`, read once per page. */
export const getRootScan = (state: PageState, rootId: number): RootScan => {
  let scan = state.$scans$.get(rootId);
  if (!scan) {
    state.$scans$.set(rootId, (scan = state.$scanRoot$(rootId)));
  }
  return scan;
};

/** The root of the page's state each restored value can be read from. */
export const rootOf = /*#__PURE__*/ registerSingleton(
  'rootOf',
  () => new WeakMap<object, number>()
);

/**
 * The page root being restored, so that the values written inline in it map to it, and how many
 * restored values so far can lead to code.
 */
const restoring = /*#__PURE__*/ registerSingleton('restoringRoot', () => ({
  $id$: -1,
  $leads$: 0,
}));

const isObjectLike = (value: unknown): value is object =>
  (typeof value === 'object' && value !== null) || typeof value === 'function';

/** Counts a restored value that can lead to code: a reference to a root, or a value not plain data. */
export const noteLeadToCode = (): void => {
  restoring.$leads$++;
};

export const leadsToCodeSoFar = (): number => restoring.$leads$;

/**
 * Notes a value restored inside the page root being restored, when it holds a lead to code: plain
 * data can't reach code, so the search treats it like a value the browser made.
 */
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

/** Around a restore of root `rootId` of the page's state; returns what `endRootRestore` takes. */
export const beginRootRestore = (rootId: number): number => {
  const outer = restoring.$id$;
  restoring.$id$ = rootId;
  return outer;
};

export const endRootRestore = (outer: number): void => {
  restoring.$id$ = outer;
};

/** Notes that `value` is root `rootId` of the page's state. */
export const noteRoot = (value: unknown, rootId: number): void => {
  if (isObjectLike(value)) {
    rootOf.set(value, rootId);
  }
};

/** The computeds a component's render made, until the code they need is searched for. */
export const computedsMadeBy = /*#__PURE__*/ registerSingleton(
  'computedsMadeBy',
  () => new WeakMap<object, unknown[]>()
);
