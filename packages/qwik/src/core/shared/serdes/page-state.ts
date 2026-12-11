import { registerSingleton } from '../singletons';
import type { RootScan, StateCursor } from './state-scan';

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

export const getRootScan = (state: PageState, rootId: number): RootScan => {
  let scan = state.$scans$.get(rootId);
  if (!scan) {
    state.$scans$.set(rootId, (scan = state.$scanRoot$(rootId)));
  }
  return scan;
};
