import type { QRL } from '@qwik.dev/core';
import { _createQRL as createQRL } from '@qwik.dev/core/internal';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { preventNav, preventUnload } from './navigation-state';
import type { PreventNavigateCallback } from './types';

/** A callback qrl whose code loads only when the test calls `load()`. */
const lazyCallback = (callback: PreventNavigateCallback) => {
  let resolveModule = () => {};
  const module = new Promise<Record<string, PreventNavigateCallback>>((resolve) => {
    resolveModule = () => resolve({ callback });
  });
  const callback$ = createQRL<PreventNavigateCallback>(null, 'callback', null, () => module);
  const load = async () => {
    resolveModule();
    await callback$.resolve();
  };
  return { callback$, load };
};

const register = (...callbacks: QRL<PreventNavigateCallback>[]) => {
  preventNav.$cbs$ = new Set(callbacks);
};

/** Sends `beforeunload` and returns whether the browser would show its leave prompt. */
const leavePage = () => {
  // Node has no BeforeUnloadEvent; the handler only uses what Event has.
  const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
  preventUnload(event);
  return event.defaultPrevented;
};

describe('leaving the page with a usePreventNavigate$ callback', () => {
  afterEach(() => {
    preventNav.$cbs$ = undefined;
  });

  test('does not prompt while the callback code is loading: a callback returning false gives no prompt', () => {
    const { callback$ } = lazyCallback(() => false);
    register(callback$);

    expect(leavePage()).toBe(false);
  });

  test('does not call a callback whose code was loading: the callback does not run once its code arrives', async () => {
    const callback = vi.fn(() => false);
    const { callback$, load } = lazyCallback(callback);
    register(callback$);

    leavePage();
    await load();
    await new Promise((resolve) => setTimeout(resolve));

    expect(callback).not.toHaveBeenCalled();
  });

  test('prompts once the callback code has loaded: a callback returning true gives the prompt', async () => {
    const { callback$, load } = lazyCallback(() => true);
    register(callback$);
    await load();

    expect(leavePage()).toBe(true);
  });

  test('asks the loaded callbacks while another is loading: a loaded callback returning true gives the prompt', async () => {
    const loading = lazyCallback(() => false);
    const loaded = lazyCallback(() => true);
    register(loading.callback$, loaded.callback$);
    await loaded.load();

    expect(leavePage()).toBe(true);
  });
});
