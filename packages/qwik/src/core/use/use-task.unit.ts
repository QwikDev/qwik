import { afterEach, beforeEach, describe, expect, expectTypeOf, it, test, vi } from 'vitest';
import { VNodeFlags } from '../client/types';
import type { ReadonlySignal } from '../reactive-primitives/signal.public';
import { component$ } from '../shared/component.public';
import { getPlatform, setPlatform } from '../shared/platform/platform';
import { createQRL, type QRLInternal } from '../shared/qrl/qrl-class';
import type { Container, HostElement } from '../shared/types';
import { VirtualVNode } from '../shared/vnode/virtual-vnode';
import { useResource$ } from './use-resource-dollar';
import { useSignal } from './use-signal';
import { useStore } from './use-store.public';
import { Task, TaskFlags, runTask } from './use-task';
import { useTask$ } from './use-task-dollar';
import { useVisibleTask$ } from './use-visible-task-dollar';

describe('types', () => {
  test('track', () => () => {
    component$(() => {
      const sig = useSignal(1);
      const readonlySig: ReadonlySignal<number> = sig;
      const store = useStore({ count: 1 });
      const valueStore = useStore({ value: 1 });
      useResource$(({ track }) => {
        expectTypeOf(track(store)).toEqualTypeOf(store);
        expectTypeOf(track(sig)).toEqualTypeOf<number>();
        expectTypeOf(track(() => sig.value)).toEqualTypeOf<number>();
        expectTypeOf(track(() => store.count)).toEqualTypeOf<number>();
      });
      useTask$(({ track }) => {
        expectTypeOf(track(store)).toEqualTypeOf(store);
        expectTypeOf(track(valueStore)).toEqualTypeOf(valueStore);
        expectTypeOf(track(sig)).toEqualTypeOf<number>();
        expectTypeOf(track(readonlySig)).toEqualTypeOf<number>();
        expectTypeOf(track(() => sig.value)).toEqualTypeOf<number>();
        expectTypeOf(track(() => store.count)).toEqualTypeOf<number>();
      });
      return null;
    });
  });

  test('cleanup supports async callbacks', () => () => {
    component$(() => {
      useTask$(async ({ cleanup }) => {
        cleanup(async () => {});
        return async () => {};
      });
      useVisibleTask$(async ({ cleanup }) => {
        cleanup(async () => {});
        return async () => {};
      });
      return null;
    });
  });
});

const createMockContainer = () => {
  return {
    $locale$: 'en',
    handleError: vi.fn(),
  } as unknown as Container;
};

const createTask = (fn: (...args: any[]) => any) => {
  const host = {} as HostElement;
  const task = new Task(
    TaskFlags.DIRTY | TaskFlags.TASK,
    0,
    host,
    {
      getFn: vi.fn(() => fn),
      resolved: fn,
    } as unknown as QRLInternal<unknown>,
    null
  );
  return { host, task };
};

describe('runTask', () => {
  it.each([false, true])('only retries the current run (interrupted: %s)', async (interrupted) => {
    let resume!: () => void;
    const dependency = new Promise<void>((resolve) => (resume = resolve));
    const taskFn = vi.fn().mockImplementationOnce(() => {
      throw dependency;
    });
    const { host, task } = createTask(taskFn);
    const container = createMockContainer();
    const first = runTask(task, container, host);
    if (interrupted) {
      task.$interruptRun$!();
      await first;
      await runTask(task, container, host);
    }
    resume();
    await dependency;
    await first;
    expect(taskFn).toHaveBeenCalledTimes(2);
  });

  it('reports a rejected thrown promise once and allows a later rerun', async () => {
    const error = new Error('dependency failed');
    const container = createMockContainer();
    const taskFn = vi.fn().mockImplementationOnce(() => {
      throw Promise.reject(error);
    });
    const { host, task } = createTask(taskFn);

    await expect(runTask(task, container, host)).resolves.toBeUndefined();

    expect(container.handleError).toHaveBeenCalledExactlyOnceWith(error, host, 'hook');
    expect(taskFn).toHaveBeenCalledTimes(1);
    expect(task.$flags$ & TaskFlags.DIRTY).toBe(0);
    expect(task.$taskPromise$).toBeNull();

    task.$flags$ |= TaskFlags.DIRTY;
    await runTask(task, container, host);
    expect(taskFn).toHaveBeenCalledTimes(2);
    expect(container.handleError).toHaveBeenCalledTimes(1);
  });

  it('awaits async cleanup registered with cleanup() before rerun', async () => {
    const log: string[] = [];
    const container = createMockContainer();
    let run = 0;
    const { host, task } = createTask(({ cleanup }: any) => {
      run++;
      log.push(`task:${run}`);
      cleanup(async () => {
        log.push(`cleanup:${run}:start`);
        await Promise.resolve();
        log.push(`cleanup:${run}:end`);
      });
    });

    runTask(task, container, host);
    task.$flags$ |= TaskFlags.DIRTY;
    const rerun = runTask(task, container, host);

    expect(log).toEqual(['task:1', 'cleanup:1:start']);
    await rerun;
    expect(log).toEqual(['task:1', 'cleanup:1:start', 'cleanup:1:end', 'task:2']);
  });

  it('awaits async cleanup returned from the task body before rerun', async () => {
    const log: string[] = [];
    const container = createMockContainer();
    let run = 0;
    const { host, task } = createTask(() => {
      run++;
      log.push(`task:${run}`);
      return async () => {
        log.push(`cleanup:${run}:start`);
        await Promise.resolve();
        log.push(`cleanup:${run}:end`);
      };
    });

    runTask(task, container, host);
    task.$flags$ |= TaskFlags.DIRTY;
    const rerun = runTask(task, container, host);

    expect(log).toEqual(['task:1', 'cleanup:1:start']);
    await rerun;
    expect(log).toEqual(['task:1', 'cleanup:1:start', 'cleanup:1:end', 'task:2']);
  });

  it('reports cleanup errors and still reruns the task', async () => {
    const error = new Error('cleanup failed');
    const container = createMockContainer();
    let run = 0;
    const { host, task } = createTask(({ cleanup }: any) => {
      run++;
      cleanup(async () => {
        if (run === 1) {
          throw error;
        }
      });
    });

    runTask(task, container, host);
    task.$flags$ |= TaskFlags.DIRTY;
    await runTask(task, container, host);

    expect(container.handleError).toHaveBeenCalledWith(error, host, 'hook');
    expect(run).toBe(2);
    expect(task.$destroyPromise$).toBe(undefined);
    expect(task.$taskPromise$).toBe(null);
  });

  it('reuses the same in-flight rerun when cleanup is pending', async () => {
    const container = createMockContainer();
    let run = 0;
    let cleanupCalls = 0;
    let resolveCleanup!: () => void;
    const cleanupDone = new Promise<void>((resolve) => {
      resolveCleanup = resolve;
    });
    const { host, task } = createTask(({ cleanup }: any) => {
      run++;
      cleanup(async () => {
        cleanupCalls++;
        await cleanupDone;
      });
    });

    runTask(task, container, host);
    task.$flags$ |= TaskFlags.DIRTY;
    const rerun1 = runTask(task, container, host);
    task.$flags$ |= TaskFlags.DIRTY;
    const rerun2 = runTask(task, container, host);

    expect(rerun1).toBe(rerun2);
    expect(cleanupCalls).toBe(1);

    resolveCleanup();
    await rerun1;

    expect(run).toBe(2);
    expect(cleanupCalls).toBe(1);
  });
});

describe('runTask waiting for code in the browser', () => {
  const platform = getPlatform();

  beforeEach(() => {
    setPlatform({ ...platform, isServer: false });
  });

  afterEach(() => {
    setPlatform(platform);
    vi.useRealTimers();
  });

  const createTaskWaitingFor = (symbol: string, taskFn: () => void) => {
    let arrive!: () => void;
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    const code = createQRL(null, symbol, null, () => arrived.then(() => ({ [symbol]: () => {} })));
    const host = new VirtualVNode(null, VNodeFlags.Virtual, null, null, null, null, null, null);
    const task = new Task(
      TaskFlags.DIRTY | TaskFlags.TASK,
      0,
      host,
      {
        getFn: vi.fn(() => taskFn),
        resolved: taskFn,
        $symbol$: `${symbol}_task`,
        $captures$: [code],
      } as unknown as QRLInternal<unknown>,
      null
    );
    return { host, task, arrive };
  };

  describe("WHEN the task's host is removed while the task waits for code", () => {
    it('THEN its first run still happens once the code arrives', async () => {
      const taskFn = vi.fn();
      const { host, task, arrive } = createTaskWaitingFor('s_removed', taskFn);

      const waiting = runTask(task, createMockContainer(), host);
      host.flags |= VNodeFlags.Deleted;
      arrive();
      await waiting;

      expect(taskFn).toHaveBeenCalledTimes(1);
    });

    it('GIVEN a task that already ran THEN it does not run again', async () => {
      const taskFn = vi.fn();
      const { host, task, arrive } = createTaskWaitingFor('s_removed_rerun', taskFn);
      task.$flags$ |= TaskFlags.EXECUTED;

      const waiting = runTask(task, createMockContainer(), host);
      host.flags |= VNodeFlags.Deleted;
      arrive();
      await waiting;

      expect(taskFn).not.toHaveBeenCalled();
    });
  });

  it('runs a task again after its wait stalled: the code arrives after 10 s, the next run calls the task once', async () => {
    vi.useFakeTimers();
    const taskFn = vi.fn();
    const container = createMockContainer();
    const { host, task, arrive } = createTaskWaitingFor('s_stalled', taskFn);

    const stalled = runTask(task, container, host);
    await vi.advanceTimersByTimeAsync(10_000);
    await stalled;
    arrive();
    await vi.advanceTimersByTimeAsync(0);
    await runTask(task, container, host);

    expect(container.handleError).toHaveBeenCalledTimes(1);
    expect(taskFn).toHaveBeenCalledTimes(1);
  });

  it('reports nothing when the wait of a removed host stalls: the host is deleted, 10 s pass, no error is handled', async () => {
    vi.useFakeTimers();
    const container = createMockContainer();
    const { host, task } = createTaskWaitingFor('s_removed_stalled', vi.fn());

    const stalled = runTask(task, container, host);
    host.flags |= VNodeFlags.Deleted;
    await vi.advanceTimersByTimeAsync(10_000);
    await stalled;

    expect(container.handleError).not.toHaveBeenCalled();
  });
});
