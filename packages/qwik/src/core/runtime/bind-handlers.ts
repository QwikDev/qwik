import { _capturesObj, setCaptures } from '../shared/qrl/qrl-class';
import { deserializeCaptures } from '../shared/serdes/captures';
import { isPromise, maybeThen } from '../shared/utils/promises';
import type { ValueOrPromise } from '../shared/utils/types';
import { Computed } from '../reactive/computed';
import type { Signal } from '../reactive/signal';
import { getOrCreateContainerContext } from './container-context';

/** Runs a core handler with its captures, whether qwikloader dispatched it or a QRL called it. */
export const withScopeFromQL = <T>(
  captureIds: string | undefined,
  element: Element,
  run: () => T
): ValueOrPromise<T> => {
  if (typeof captureIds === 'string') {
    const container = getOrCreateContainerContext(element);
    return deserializeCaptures(container, captureIds).then((captures) => {
      setCaptures(captures);
      return run();
    });
  }
  return run();
};

/** @internal */
export function _val(this: string | undefined, _: unknown, element: HTMLInputElement) {
  return withScopeFromQL(this, element, () => {
    const signal = _capturesObj._![0] as Signal<unknown>;
    signal.value = element.type === 'number' ? element.valueAsNumber : element.value;
  });
}

/** @internal */
export function _chk(this: string | undefined, _: unknown, element: HTMLInputElement) {
  return withScopeFromQL(this, element, () => {
    const signal = _capturesObj._![0] as Signal<unknown>;
    signal.value = element.checked;
  });
}

/** @internal */
export function _res(this: string | undefined, _: unknown, element: Element) {
  return withScopeFromQL(this, element, () => {
    const captures = _capturesObj._;
    if (!captures) {
      return;
    }
    const resuming: Promise<void>[] = [];
    for (let i = 0; i < captures.length; i++) {
      const capture = captures[i];
      if (capture instanceof Computed) {
        const resumed = maybeThen(capture.resume(), () => capture.trigger());
        if (isPromise(resumed)) {
          resuming.push(resumed);
        }
      }
    }
    if (resuming.length > 0) {
      return Promise.all(resuming).then(() => {});
    }
  });
}
