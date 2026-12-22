import { createDocument } from '@qwik.dev/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDomContainer, type DomContainer } from '../../client/dom-container';
import { implicit$FirstArg } from '../../shared/qrl/implicit_dollar';
import { createQRL, type QRLInternal } from '../../shared/qrl/qrl-class';
import type { QRL } from '../../shared/qrl/qrl.public';
import type { Container, HostElement } from '../../shared/types';
import { ELEMENT_SEQ } from '../../shared/utils/markers';
import { delay, retryOnPromise } from '../../shared/utils/promises';
import { invoke, newInvokeContext } from '../../use/use-core';
import { Task, TaskFlags } from '../../use/use-task';
import { vnode_newVirtual, vnode_setProp } from '../../client/vnode-utils';
import { AsyncSignalFlags, ComputedSignalFlags, EffectProperty } from '../types';
import { createComputed$, createComputedQrl, createSignal } from '../signal.public';
import { getSubscriber } from '../subscriber';
import type { ComputedSignalImpl } from './computed-signal-impl';

describe('async computed', () => {
  const log: any[] = [];
  let container: Container = null!;
  let task: Task | null = null;
  beforeEach(() => {
    log.length = 0;
    const document = createDocument({ html: '<html><body q:container="paused"></body></html>' });
    container = getDomContainer(document.body);
    task = null;
  });

  afterEach(async () => {
    await container.$renderPromise$;
    container = null!;
  });

  it('should keep sync computeds synchronous without async state', async () => {
    await withContainer(async () => {
      const dep = createSignal(2);
      const signal = createComputed$(() => dep.value * 2) as ComputedSignalImpl<number>;

      expect(signal.value).toBe(4);
      expect(signal.$flags$ & AsyncSignalFlags.ASYNC_MODE).toBe(0);
      expect(signal.$current$?.$promise$).toBeFalsy();
      expect(signal.pending).toBe(false);
      expect(signal.error).toBeUndefined();

      dep.value = 3;
      expect(signal.value).toBe(6);
    });
  });

  it('should compute async values, throwing the promise on first read', async () => {
    await withContainer(async () => {
      const signal = createComputed$(async () => {
        await delay(1);
        return 42;
      }) as unknown as ComputedSignalImpl<number>;

      let thrown: unknown;
      try {
        signal.value;
      } catch (e) {
        thrown = e;
      }
      expect(thrown).toBeInstanceOf(Promise);

      const value = await retryOnPromise(() => signal.value);
      expect(value).toBe(42);
      expect(signal.$flags$ & AsyncSignalFlags.ASYNC_MODE).not.toBe(0);
      expect(signal.pending).toBe(false);
    });
  });

  it('should expose deprecated `.loading` / `.untrackedLoading` mirroring pending', async () => {
    await withContainer(async () => {
      const signal = createComputed$(async () => {
        await delay(1);
        return 42;
      }) as unknown as ComputedSignalImpl<number>;

      await retryOnPromise(() => signal.value);
      // Deprecated aliases read the same state as pending, so old code (e.g. route loaders) keeps working.
      expect(signal.loading).toBe(signal.pending);
      expect(signal.loading).toBe(false);

      // The deprecated setter writes through to the pending state.
      signal.untrackedLoading = true;
      expect(signal.$untrackedPending$).toBe(true);
    });
  });

  it('should auto-track dependencies read before an await', async () => {
    await withContainer(async () => {
      const dep = createSignal(1);
      const signal = createComputed$(async () => {
        const base = dep.value;
        await delay(1);
        return base * 10;
      }) as unknown as ComputedSignalImpl<number>;

      await retryOnPromise(() => {
        effect$(() => log.push(signal.value));
      });
      await signal.promise();
      expect(signal.untrackedValue).toBe(10);

      dep.value = 2;
      await delay(5);
      await signal.promise();
      expect(signal.untrackedValue).toBe(20);
    });
  });

  it('should track dependencies read after an await via ctx.track', async () => {
    await withContainer(async () => {
      const dep = createSignal(1);
      const signal = createComputed$(async (ctx) => {
        await delay(1);
        // the invoke context is lost after the first await: reads must use track()
        return ctx.track(dep) * 10;
      }) as unknown as ComputedSignalImpl<number>;

      await retryOnPromise(() => {
        effect$(() => log.push(signal.value));
      });
      await signal.promise();
      expect(signal.untrackedValue).toBe(10);

      dep.value = 2;
      await delay(5);
      await signal.promise();
      expect(signal.untrackedValue).toBe(20);
    });
  });

  it('keeps a sync computed consistent across an async source in a diamond', async () => {
    await withContainer(async () => {
      const a = createSignal(1);
      const b = createComputed$(async () => {
        const base = a.value;
        await delay(1);
        return base * 2;
      });
      const c = createComputed$(() => a.value * 3);
      const d = createComputed$(() => b.value + c.value);

      await retryOnPromise(() => {
        effect$(() => log.push(d.value));
      });
      expect(log).toEqual([5]);

      a.value = 2;
      // the sync branch is applied right away while b still publishes its old value
      expect(d.value).toBe(8);
      expect(b.pending).toBe(true);
      await container.$renderPromise$;
      expect(log).toEqual([5, 8]);
      await b.promise();
      expect(b.pending).toBe(false);
      expect(d.value).toBe(10);
    });
  });

  it('restarts an async computed below sync computeds, once per tick', async () => {
    await withContainer(async () => {
      const a = createSignal(1);
      const b = createComputed$(() => a.value * 2);
      const c = createComputed$(() => a.value * 3);
      const jobs = { count: 0 };
      const d = createComputed$(async () => {
        jobs.count++;
        const sum = b.value + c.value;
        await delay(1);
        return sum;
      });

      await retryOnPromise(() => {
        effect$(() => log.push(d.value));
      });
      expect(log).toEqual([5]);
      expect(jobs.count).toBe(1);

      a.value = 2;
      a.value = 3;
      // nothing reads d: the graph itself must restart the job
      await delay(20);
      await container.$renderPromise$;
      expect(jobs.count).toBe(2);
      expect(log).toEqual([5, 15]);
    });
  });

  it('does not restart an async computed when its sync sources recompute unchanged', async () => {
    await withContainer(async () => {
      const a = createSignal(1);
      const isBig = createComputed$(() => a.value > 5);
      const jobs = { count: 0 };
      const d = createComputed$(async () => {
        jobs.count++;
        const big = isBig.value;
        await delay(1);
        return big ? 'big' : 'small';
      });

      await retryOnPromise(() => {
        effect$(() => log.push(d.value));
      });
      expect(log).toEqual(['small']);

      a.value = 2;
      await delay(20);
      expect(jobs.count).toBe(1);

      a.value = 6;
      await delay(20);
      await container.$renderPromise$;
      expect(jobs.count).toBe(2);
      expect(log).toEqual(['small', 'big']);
    });
  });

  it('preloads unresolved async computed code at low priority while checking sources', () => {
    withContainer(() => {
      const load = vi.fn(async () => ({ compute: async () => 42 }));
      const qrl = createQRL('async-computed.js', 'compute', null, load);
      const signal = createComputedQrl(qrl) as ComputedSignalImpl<number>;
      signal.$flags$ = AsyncSignalFlags.ASYNC_MODE | ComputedSignalFlags.CHECK;

      signal.$pull$();

      const document = (container as DomContainer).element.ownerDocument;
      const link = document.head.querySelector<HTMLLinkElement>('link[rel="modulepreload"]');
      expect(link?.href).toBe(new URL('async-computed.js', document.baseURI).href);
      expect(link?.fetchPriority).toBe('low');
      expect(load).not.toHaveBeenCalled();
    });
  });

  it('should expose pending state and notify pending subscribers', async () => {
    await withContainer(async () => {
      const ref: { resolve?: (v: number) => void } = {};
      const signal = createComputed$(
        () => new Promise<number>((resolve) => (ref.resolve = resolve))
      ) as unknown as ComputedSignalImpl<number>;

      effect$(() => log.push(signal.pending));
      expect(log).toEqual([true]);

      ref.resolve!(7);
      await signal.promise();
      await container.$renderPromise$;
      expect(signal.untrackedPending).toBe(false);
      expect(signal.untrackedValue).toBe(7);
    });
  });

  it('should capture errors and rethrow them on read', async () => {
    await withContainer(async () => {
      const signal = createComputed$(async () => {
        await delay(1);
        throw new Error('compute failed');
      }) as unknown as ComputedSignalImpl<number>;

      await retryOnPromise(() => signal.pending);
      await signal.promise();

      expect(signal.error).toBeInstanceOf(Error);
      expect(signal.error?.message).toBe('compute failed');
      expect(() => signal.untrackedValue).toThrow('compute failed');
    });
  });

  it('should capture sync throws in .error and rethrow them on read', async () => {
    await withContainer(async () => {
      const dep = createSignal(0);
      const signal = createComputed$(() => {
        if (dep.value === 0) {
          throw new Error('sync oops');
        }
        return dep.value;
      }) as ComputedSignalImpl<number>;

      // reading .error triggers the computation
      const error = await retryOnPromise(() => signal.error);
      expect(error?.message).toBe('sync oops');
      expect(() => signal.untrackedValue).toThrow('sync oops');
      expect(signal.pending).toBe(false);
      expect(signal.$flags$ & AsyncSignalFlags.ASYNC_MODE).toBe(0);

      // recomputing clears the error
      dep.value = 1;
      expect(signal.value).toBe(1);
      expect(signal.error).toBeUndefined();
    });
  });

  it('should keep a retried async value when an error subscriber reads .value on settle', async () => {
    await withContainer(async () => {
      const dep = createSignal(0);
      const signal = createComputed$(async () => {
        const shouldFail = dep.value === 0;
        await delay(1);
        if (shouldFail) {
          throw new Error('first attempt failed');
        }
        return 'ok';
      }) as unknown as ComputedSignalImpl<string>;

      await retryOnPromise(() => signal.pending);
      await signal.promise();
      expect(signal.error?.message).toBe('first attempt failed');

      // A child computed reads `error ? 'failed' : value`, like a component
      // rendering `resource.error ? [] : resource.value`, and an effect
      // observes the child so clearing the error pulls it synchronously
      // during settle.
      const seen: string[] = [];
      const child = createComputed$(() => {
        seen.push('compute');
        return signal.error ? 'failed' : signal.value;
      }) as ComputedSignalImpl<string>;
      effect$(() => {
        seen.push(child.value);
      });
      expect(seen).toEqual(['compute', 'failed']);

      // Retry: when the computation settles, the value must be written
      // before the error is cleared, or the child re-enters .value while it
      // is still NEEDS_COMPUTATION and has to compute a second time.
      dep.value = 1;
      await signal.promise();

      expect(signal.error).toBeUndefined();
      expect(signal.value).toBe('ok');
      expect(child.value).toBe('ok');
      expect(seen).toEqual(['compute', 'failed', 'compute', 'ok']);
    });
  });

  it('should keep a value-only child through success, rejection and a successful retry', async () => {
    await withContainer(async () => {
      const dep = createSignal(0);
      const signal = createComputed$(async () => {
        const mode = dep.value;
        await delay(1);
        if (mode === 1) {
          throw new Error('attempt failed');
        }
        return mode === 0 ? 'first' : 'second';
      }) as unknown as ComputedSignalImpl<string>;

      await retryOnPromise(() => signal.pending);
      await signal.promise();

      // The child reads only `.value`, like a component rendering the
      // computed directly; an effect observes it so it is pulled
      // synchronously when the source settles.
      const seen: string[] = [];
      const child = createComputed$(() => signal.value) as ComputedSignalImpl<string>;
      effect$(() => {
        seen.push(child.value);
      });
      expect(seen).toEqual(['first']);

      dep.value = 1;
      await signal.promise();
      expect(signal.error?.message).toBe('attempt failed');

      dep.value = 2;
      await signal.promise();

      expect(signal.error).toBeUndefined();
      expect(signal.value).toBe('second');
      // Writing the value before clearing the error would still notify
      // the child while the stale error is stored, and its `.value` read
      // would throw that error. The child must recover.
      expect(child.value).toBe('second');
    });
  });

  it.each(['oops', null, undefined, 0, false, ''])(
    'normalizes a non-Error sync failure: %j',
    async (reason) => {
      await withContainer(async () => {
        const ref = { reason };
        const signal = createComputed$(() => {
          throw ref.reason;
        }) as ComputedSignalImpl<never>;

        const error = await retryOnPromise(() => signal.error);
        expect(error).toBeInstanceOf(Error);
        expect(error!.cause).toBe(reason);
        expect(() => signal.untrackedValue).toThrow(error);
      });
    }
  );

  it('should provide the ComputeCtx argument to sync computeds', async () => {
    await withContainer(async () => {
      const dep = createSignal(1);
      const seen: { previous: unknown; info: unknown }[] = [];
      const signal = createComputed$((ctx) => {
        seen.push({ previous: ctx.previous, info: ctx.info });
        return dep.value * 10;
      }) as ComputedSignalImpl<number>;

      expect(signal.value).toBe(10);
      expect(seen).toEqual([{ previous: undefined, info: undefined }]);

      signal.invalidate('refresh');
      expect(signal.untrackedValue).toBe(10);
      expect(seen[1]).toEqual({ previous: 10, info: 'refresh' });

      // info is consumed by the computation it triggered
      signal.invalidate();
      expect(seen[2]).toEqual({ previous: 10, info: undefined });
    });
  });

  it('should provide previous and info to async computeds', async () => {
    await withContainer(async () => {
      const seen: { previous: unknown; info: unknown }[] = [];
      const signal = createComputed$(async (ctx) => {
        seen.push({ previous: ctx.previous, info: ctx.info });
        await delay(1);
        return (typeof ctx.previous === 'number' ? ctx.previous : 0) + 1;
      }) as unknown as ComputedSignalImpl<number>;

      await retryOnPromise(() => signal.value);
      expect(seen[0]).toEqual({ previous: undefined, info: undefined });
      expect(signal.untrackedValue).toBe(1);

      signal.invalidate('again');
      await signal.promise();
      expect(seen[1]).toEqual({ previous: 1, info: 'again' });
      expect(signal.untrackedValue).toBe(2);
    });
  });

  it('should run cleanups of the previous sync compute before recomputing', async () => {
    await withContainer(async () => {
      const dep = createSignal(1);
      const log: string[] = [];
      const signal = createComputed$((ctx) => {
        const value = dep.value;
        ctx.cleanup(() => {
          log.push(`cleanup ${value}`);
        });
        log.push(`compute ${value}`);
        return value;
      }) as ComputedSignalImpl<number>;

      expect(signal.value).toBe(1);
      dep.value = 2;
      expect(signal.value).toBe(2);
      expect(log).toEqual(['compute 1', 'cleanup 1', 'compute 2']);
    });
  });

  it('should accept AsyncSignal options like initial and timeout', async () => {
    await withContainer(async () => {
      const signal = createComputed$(
        async () => {
          await delay(1);
          return 42;
        },
        { initial: 5, timeout: 1000 }
      ) as unknown as ComputedSignalImpl<number>;

      // initial value prevents the throw on first read
      expect(signal.value).toBe(5);
      expect(signal.$timeoutMs$).toBe(1000);
      await signal.promise();
      expect(signal.untrackedValue).toBe(42);
    });
  });

  it('should resolve promise() once the value is computed', async () => {
    await withContainer(async () => {
      const signal = createComputed$(async () => {
        await delay(1);
        return 'done';
      }) as unknown as ComputedSignalImpl<string>;

      await signal.promise();
      expect(signal.untrackedValue).toBe('done');
    });
  });

  it('waits for lazy compute code before resolving promise()', async () => {
    await withContainer(async () => {
      const signal = createComputed$(async () => 'loaded') as ComputedSignalImpl<string>;
      const qrl = signal.$computeQrl$;
      const compute = qrl.resolved!;
      qrl.resolved = undefined;
      vi.spyOn(qrl, 'resolve').mockImplementation(async () => {
        qrl.resolved = compute;
        return compute;
      });

      await expect(signal.promise()).resolves.toBeUndefined();
      expect(signal.untrackedValue).toBe('loaded');
    });
  });

  it.each([0, 2])('disposes the first job with concurrency %s', async (concurrency) => {
    await withContainer(async () => {
      const ref = { aborted: false, cleanups: 0, finish: undefined as undefined | (() => void) };
      const signal = createComputed$(
        async ({ abortSignal, cleanup }) => {
          abortSignal.addEventListener('abort', () => {
            ref.aborted = true;
          });
          cleanup(() => {
            ref.cleanups++;
          });
          await new Promise<void>((resolve) => {
            ref.finish = resolve;
          });
          return 99;
        },
        { concurrency, initial: 7 }
      ) as ComputedSignalImpl<number>;

      const pending = signal.promise();
      signal.$dispose();
      signal.$dispose();
      ref.finish!();
      await pending;
      expect(ref.aborted).toBe(true);
      expect(ref.cleanups).toBe(1);
      expect(signal.untrackedValue).toBe(7);
    });
  });

  it('cleans up a synchronous computed with concurrency enabled', async () => {
    await withContainer(async () => {
      const ref = { cleanups: 0 };
      const signal = createComputed$(
        ({ cleanup }) => {
          cleanup(() => {
            ref.cleanups++;
          });
          return 7;
        },
        { concurrency: 2 }
      ) as ComputedSignalImpl<number>;

      expect(signal.value).toBe(7);
      signal.$dispose();
      signal.$dispose();
      expect(ref.cleanups).toBe(1);
    });
  });

  ////////////////////////////////////////

  function withContainer<T>(fn: () => T): T {
    const ctx = newInvokeContext();
    ctx.$container$ = container;
    return invoke(ctx, fn);
  }

  function effectQrl(fnQrl: QRL<() => void>) {
    const qrl = fnQrl as QRLInternal<() => void>;
    const element: HostElement = vnode_newVirtual();
    task = task || new Task(TaskFlags.TASK, 0, element, fnQrl as QRLInternal, null);
    vnode_setProp(element, ELEMENT_SEQ, [task]);
    if (!qrl.resolved) {
      throw qrl.resolve();
    } else {
      const ctx = newInvokeContext();
      ctx.$container$ = container;
      ctx.$effectSubscriber$ = getSubscriber(task, EffectProperty.COMPONENT);
      return invoke(ctx, qrl.getFn(ctx));
    }
  }

  const effect$ = /*#__PURE__*/ implicit$FirstArg(effectQrl);
});
