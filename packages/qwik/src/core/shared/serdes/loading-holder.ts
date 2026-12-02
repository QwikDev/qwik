import { registerSingleton } from '../singletons';

export const loadingHolder = /*#__PURE__*/ registerSingleton('loadingHolder', () => ({
  inFlight: 0,
  preloads: new WeakMap<object, Promise<unknown>>(),
}));
