import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QError } from './error';

/** Loads `error.ts` with `qTest` off, as an app would. */
const loadError = async () => {
  vi.resetModules();
  (globalThis as any).qTest = false;
  try {
    return await import('./error');
  } finally {
    (globalThis as any).qTest = true;
  }
};

describe('qError on the server in dev mode', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('logs the error without rethrowing it from a timer: a missing context gives one Q8 log and no later throw', async () => {
    const { qError } = await loadError();

    const error = qError(QError.notFoundContext, ['theme']);

    expect(error.message).toContain(`Code(Q${QError.notFoundContext})`);
    expect(console.error).toHaveBeenCalledOnce();
    expect(() => vi.runAllTimers()).not.toThrow();
  });
});
