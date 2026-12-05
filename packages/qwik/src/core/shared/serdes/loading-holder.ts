import { registerSingleton } from '../singletons';

interface LoadingHolder {
  p: Promise<void>;
  /** The computed loads restores start, while `collectComputedLoads` runs. */
  c: Promise<unknown>[] | null;
}
export const loadingHolder = /*#__PURE__*/ registerSingleton<LoadingHolder>(
  'loadingHolder',
  () => ({
    p: Promise.resolve(),
    c: null,
  })
);

/** Runs `fn` and returns the computed code loads the restores it did started. */
export const collectComputedLoads = (fn: () => void): Promise<unknown>[] => {
  const outer = loadingHolder.c;
  const loads: Promise<unknown>[] = (loadingHolder.c = []);
  try {
    fn();
  } finally {
    loadingHolder.c = outer;
    outer?.push(...loads);
  }
  return loads;
};
