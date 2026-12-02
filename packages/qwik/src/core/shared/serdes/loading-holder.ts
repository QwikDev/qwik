import { registerSingleton } from '../singletons';

export const loadingHolder = /*#__PURE__*/ registerSingleton('loadingHolder', () => ({
  inFlight: 0,
  stateVersion: 0,
  preloads: new WeakMap<object, Promise<unknown>>(),
}));

export const noteWrite = (value: unknown): void => {
  if (loadingHolder.inFlight && typeof value === 'object' && value !== null) {
    loadingHolder.stateVersion++;
  }
};
