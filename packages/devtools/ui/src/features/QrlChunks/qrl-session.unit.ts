import { DEVTOOLS_MESSAGES, type DevQrlSnapshot } from '@qwik.dev/devtools/kit';
import { describe, expect, test, vi } from 'vitest';
import { watchQrlSegments } from './qrl-session';

describe('QRL Chunks development session', () => {
  test('keeps the newer response, reconnects and drops listeners on exit', async () => {
    const handlers = new Map<string, () => void>();
    const hot = {
      on: (name: string, handler: () => void) => handlers.set(name, handler),
      off: (name: string) => handlers.delete(name),
      send: vi.fn(),
    };
    const first = Promise.withResolvers<DevQrlSnapshot>();
    const read = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ revision: 2, rows: [] })
      .mockResolvedValueOnce({ revision: 0, rows: [] });
    const update = vi.fn();
    const stop = watchQrlSegments(hot, read, update);
    expect(handlers.get(DEVTOOLS_MESSAGES.events.qrlSegments)!()).toBeUndefined();
    await Promise.resolve();
    first.resolve({ revision: 1, rows: [] });
    await first.promise;
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenLastCalledWith({ revision: 2, rows: [] });
    handlers.get('vite:ws:disconnect')!();
    expect(update).toHaveBeenLastCalledWith(undefined);
    expect(handlers.get('vite:ws:connect')!()).toBeUndefined();
    await Promise.resolve();
    expect(update).toHaveBeenLastCalledWith({ revision: 0, rows: [] });
    stop();
    expect(handlers.size).toBe(0);
  });
});
