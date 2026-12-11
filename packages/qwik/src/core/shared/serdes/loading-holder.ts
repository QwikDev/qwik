import { registerSingleton } from '../singletons';

interface LoadingHolder {
  p: Promise<void>;
  c: Promise<unknown>[] | null;
}
export const loadingHolder = /*#__PURE__*/ registerSingleton<LoadingHolder>(
  'loadingHolder',
  () => ({
    p: Promise.resolve(),
    c: null,
  })
);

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
