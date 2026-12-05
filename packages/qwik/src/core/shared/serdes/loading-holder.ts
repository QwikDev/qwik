import { registerSingleton } from '../singletons';

interface LoadingHolder {
  p: Promise<void>;
  /** Loads in flight. */
  n: number;
}
export const loadingHolder = /*#__PURE__*/ registerSingleton<LoadingHolder>(
  'loadingHolder',
  () => ({
    p: Promise.resolve(),
    n: 0,
  })
);

/** Settles once no computed code load is in flight; undefined when none is. */
export const settleComputedLoads = (): Promise<void> | undefined =>
  loadingHolder.n ? loadingHolder.p.then(settleComputedLoads) : undefined;
