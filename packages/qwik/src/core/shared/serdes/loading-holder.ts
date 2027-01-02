import { registerSingleton } from '../singletons';
import { qTest } from '../utils/qdev';

export const loadingHolder = /*#__PURE__*/ registerSingleton('loadingHolder', () => ({
  inFlight: 0,
  stateVersion: 0,
  preloads: new WeakMap<object, Promise<unknown>>(),
}));

export const walkCheck: {
  onLook: ((value: object, held: readonly unknown[]) => void) | undefined;
} = { onLook: undefined };

export const noteWrite = (value: unknown): void => {
  if (
    (loadingHolder.inFlight || (qTest && walkCheck.onLook)) &&
    typeof value === 'object' &&
    value !== null
  ) {
    loadingHolder.stateVersion++;
  }
};
