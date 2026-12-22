import { isPromise } from '../utils/promises';
import type { QRL } from './qrl.public';
import type { QRLInternal } from './qrl-class';

const symbolLoadedBy = /*#__PURE__*/ new WeakMap<object, string>();

export const noteMissingCode = (loading: unknown, read: QRL): void => {
  if (isPromise(loading)) {
    symbolLoadedBy.set(loading, (read as QRLInternal).$symbol$);
  }
};

export const logDoubleRun = (thrown: unknown, runner: QRL): void => {
  const read = symbolLoadedBy.get(thrown as object);
  if (read) {
    console.error(
      `${(runner as QRLInternal).$symbol$} ran twice: it read ${read} before that code was loaded, ` +
        `so its side effects may have happened twice. Unless it made that computed itself, ` +
        `please report this at https://github.com/QwikDev/qwik/issues`
    );
  }
};
