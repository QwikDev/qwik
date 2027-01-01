import {
  $,
  Fragment as Component,
  Fragment,
  Fragment as Signal,
  Fragment as Awaited,
  Slot,
  component$,
  createSignal,
  isServer,
  useComputed$,
  useSignal,
  useStore,
  useTask$,
  useTaskQrl,
  useVisibleTaskQrl,
  type Signal as SignalType,
  type TaskFn,
} from '@qwik.dev/core';
import {
  domRender,
  getTestPlatform,
  ssrRenderToDom,
  trigger,
  waitForDrain,
} from '@qwik.dev/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorProvider } from '../../testing/rendering.unit-util';
import type { Component as ComponentType } from '../shared/component.public';
import { createQRL } from '../shared/qrl/qrl-class';
import { delay } from '../shared/utils/promises';
import type { ReadonlySignal } from '../reactive-primitives/signal.public';
import type { SignalImpl } from '../reactive-primitives/impl/signal-impl';
import { WrappedSignalImpl } from '../reactive-primitives/impl/wrapped-signal-impl';
import { whenContainerDataReady } from '../client/dom-container';

const debug = false; //true;
Error.stackTraceLimit = 100;

const waiting = {
  finish: null as (() => void) | null,
  wait: () => new Promise<void>((resolve) => (waiting.finish = resolve)),
  load: async () => {
    await waiting.wait();
    return 7;
  },
  log: [] as string[],
  id: null as SignalImpl<number> | null,
};

describe.each([
  { render: ssrRenderToDom }, //
  { render: domRender }, //
])('$render.name: useTask', ({ render }) => {
  beforeEach(() => Object.assign(waiting, { finish: null, log: [], id: null }));

  it('should execute task', async () => {
    const Counter = component$(() => {
      const count = useSignal('wrong');
      useTask$(() => {
        count.value = 'WORKS';
      });
      return <span>{count.value}</span>;
    });

    const { vNode } = await render(<Counter />, { debug });
    expect(vNode).toMatchVDOM(
      <Component>
        <span>
          <Signal>WORKS</Signal>
        </span>
      </Component>
    );
  });
  it('should execute async task', async () => {
    const log: string[] = [];
    const Counter = component$(() => {
      log.push('Counter');
      const count = useSignal('wrong');
      useTask$(async () => {
        log.push('task');
        await delay(10);
        log.push('resolved');
        count.value = 'WORKS';
      });
      log.push('render');
      return <span>{count.value}</span>;
    });

    const { vNode } = await render(<Counter />, { debug });
    expect(log).toEqual(['Counter', 'task', 'render', 'resolved']);
    expect(vNode).toMatchVDOM(
      <Component>
        <span>
          <Signal>WORKS</Signal>
        </span>
      </Component>
    );
  });
  it('should handle exceptions', async () => {
    const error = new Error('HANDLE ME');
    const ThrowError = component$(() => {
      useTask$(() => {
        throw error;
      });
      return <span>OK</span>;
    });
    try {
      await render(
        <ErrorProvider>
          <ThrowError />
        </ErrorProvider>,
        { debug }
      );
      expect(render).toBe(domRender);
      expect(ErrorProvider.error).toBe(error);
    } catch (e) {
      expect(render).toBe(ssrRenderToDom);
      expect(e).toBe(error);
    }
  });
  it('should handle async exceptions', async () => {
    const error = new Error('HANDLE ME');
    const ThrowError = component$(() => {
      useTask$(async () => {
        await delay(1);
        throw error;
      });
      return <span>OK</span>;
    });
    try {
      await render(
        <ErrorProvider>
          <ThrowError />
        </ErrorProvider>,
        { debug }
      );
      expect(render).toBe(domRender);
      expect(ErrorProvider.error).toBe(error);
    } catch (e) {
      expect(render).toBe(ssrRenderToDom);
      expect(e).toBe(error);
    }
  });
  it('finishes rendering after a nonblocking task throws a rejected promise', async () => {
    const error = new Error('dependency failed');
    const Counter = component$(() => {
      const count = useSignal(0);
      useTask$(
        ({ track }) => {
          if (track(count) === 1) {
            throw Promise.reject(error);
          }
        },
        { deferUpdates: false }
      );
      return <button onClick$={() => count.value++}>{count.value}</button>;
    });

    const { container } = await render(
      <ErrorProvider>
        <Counter />
      </ErrorProvider>
    );
    const button = container.element.querySelector('button')!;
    const handleError = vi.spyOn(container, 'handleError');

    await trigger(container.element, button, 'click');
    expect(handleError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: 'dependency failed' }),
      expect.anything(),
      'hook'
    );
    expect(container.$renderPromise$).toBeNull();
    await trigger(container.element, button, 'click');
    expect(button.textContent).toBe('2');
    handleError.mockRestore();
  });

  it('should not run next task until previous async task is finished', async () => {
    const log: string[] = [];
    const Counter = component$(() => {
      log.push('Counter');
      const count = useSignal('');
      useTask$(async () => {
        log.push('1:task');
        await delay(10);
        log.push('1:resolved');
        count.value += 'A';
      });
      useTask$(async () => {
        log.push('2:task');
        await delay(10);
        log.push('2:resolved');
        count.value += 'B';
      });
      log.push('render');
      return <span>{count.value}</span>;
    });

    const { vNode } = await render(<Counter />, { debug });
    expect(log).toEqual(['Counter', '1:task', 'render', '1:resolved', '2:task', '2:resolved']);
    expect(vNode).toMatchVDOM(
      <Component>
        <span>
          <Signal>AB</Signal>
        </span>
      </Component>
    );
  });
  describe('track', () => {
    it('should rerun on track', async () => {
      const Counter = component$(() => {
        const count = useSignal(10);
        const double = useSignal(0);
        useTask$(({ track }) => {
          double.value = 2 * track(() => count.value);
        });
        return (
          <button
            onClick$={() => {
              count.value++;
            }}
          >
            {double.value}
          </button>
        );
      });

      const { vNode, document } = await render(<Counter />, { debug });
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>20</Signal>
          </button>
        </Component>
      );
      await trigger(document.body, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>22</Signal>
          </button>
        </Component>
      );
      await getTestPlatform().flush();
    });
    it('should rerun on track derived signal', async () => {
      const Counter = component$(() => {
        const countRaw = useStore({ count: 10 });
        const count = new WrappedSignalImpl(
          null,
          (o: any, prop: string) => o[prop],
          [countRaw, 'count'],
          null
        );
        const double = useSignal(0);
        useTask$(({ track }) => {
          double.value = 2 * track(() => count.value);
        });
        return <button onClick$={() => countRaw.count++}>{double.value}</button>;
      });

      const { vNode, document } = await render(<Counter />, { debug });
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>20</Signal>
          </button>
        </Component>
      );
      await trigger(document.body, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>22</Signal>
          </button>
        </Component>
      );
      await getTestPlatform().flush();
    });
    it('should track store property', async () => {
      const Counter = component$(() => {
        const store = useStore({ count: 1, double: 0 });
        useTask$(({ track }) => {
          const count = track(store, 'count');
          store.double = 2 * count;
        });
        return <button onClick$={() => store.count++}>{store.double}</button>;
      });

      const { vNode, document } = await render(<Counter />, { debug });
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>2</Signal>
          </button>
        </Component>
      );
      await trigger(document.body, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>4</Signal>
          </button>
        </Component>
      );
    });
    it('should track store', async () => {
      const Counter = component$(() => {
        const store = useStore({ count: 1, double: 0 });
        useTask$(({ track }) => {
          const storeCounter = track(store);
          store.double = 2 * storeCounter.count;
        });
        return <button onClick$={() => store.count++}>{store.double}</button>;
      });

      const { vNode, document } = await render(<Counter />, { debug });
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>2</Signal>
          </button>
        </Component>
      );
      await trigger(document.body, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>4</Signal>
          </button>
        </Component>
      );
    });

    it('should unsubscribe from removed component', async () => {
      (global as any).logs = [] as string[];

      const ToggleChild = component$((props: { name: string; count: number }) => {
        useTask$(({ track }) => {
          const count = track(() => props.count);
          const logText = `Child of "${props.name}" (${count})`;
          (global as any).logs.push(logText);
        });

        return (
          <div>
            <h1>Toggle {props.name}</h1>
          </div>
        );
      });

      const Toggle = component$(() => {
        const store = useStore({
          count: 0,
          cond: false,
        });
        return (
          <div>
            <button id="increment" type="button" onClick$={() => store.count++}>
              Root increment
            </button>
            <div>
              {!store.cond ? (
                <ToggleChild name="A" count={store.count} />
              ) : (
                <ToggleChild name="B" count={store.count} />
              )}
              <button type="button" id="toggle" onClick$={() => (store.cond = !store.cond)}>
                Toggle
              </button>
            </div>
          </div>
        );
      });

      const { document } = await render(<Toggle />, { debug });

      await trigger(document.body, '#increment', 'click');
      await trigger(document.body, '#toggle', 'click');
      await trigger(document.body, '#increment', 'click');
      await trigger(document.body, '#toggle', 'click');

      expect((global as any).logs).toEqual([
        'Child of "A" (0)', // init
        'Child of "A" (1)', // increment
        'Child of "B" (1)', // toggle
        'Child of "B" (2)', // increment
        'Child of "A" (2)', // toggle
      ]);
    });

    it('should not rerun on track if the value is not a signal', async () => {
      (globalThis as any).counter = 0;
      const OtpBase = component$((props: any) => {
        useTask$(({ track }) => {
          track(() => props.disabled);
          (globalThis as any).counter++;
        });

        return (
          <div>
            <Slot />
          </div>
        );
      });

      const Cmp = component$(() => {
        const isDisabled = useSignal(false);

        const OtpRoot = (props: any) => {
          return <OtpBase {...props}>{props.children}</OtpBase>;
        };
        return (
          <>
            <OtpRoot disabled={isDisabled.value} />

            <button type="button" onClick$={() => (isDisabled.value = !isDisabled.value)}>
              Disable OTP
            </button>
          </>
        );
      });

      const { document } = await render(<Cmp />, { debug });
      await trigger(document.body, 'button', 'click');
      await trigger(document.body, 'button', 'click');
      await trigger(document.body, 'button', 'click');
      await trigger(document.body, 'button', 'click');
      expect((globalThis as any).counter).toBe(5);
      (globalThis as any).counter = undefined;
    });
  });
  describe('queue', () => {
    it('should execute dependant tasks', async () => {
      (globalThis as any).log = [] as string[];
      const Counter = component$(() => {
        const store = useStore({ count: 1, double: 0, quadruple: 0 });
        // Quadruple runs first, but will run again after double is updated
        useTask$(({ track }) => {
          (globalThis as any).log.push('quadruple');
          const trackingValue = track(store, 'double') * 2;
          store.quadruple = trackingValue;
        });
        useTask$(({ track }) => {
          (globalThis as any).log.push('double');
          store.double = track(store, 'count') * 2;
        });
        (globalThis as any).log.push('Counter');
        return (
          <button onClick$={() => store.count++}>
            {store.count + '/' + store.double + '/' + store.quadruple}
          </button>
        );
      });

      const { vNode, document } = await render(<Counter />, { debug });
      if (render === ssrRenderToDom) {
        expect((globalThis as any).log).toEqual(['quadruple', 'double', 'quadruple', 'Counter']);
      } else {
        expect((globalThis as any).log).toEqual(['quadruple', 'double', 'Counter', 'quadruple']);
      }
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>1/2/4</Signal>
          </button>
        </Component>
      );
      (globalThis as any).log.length = 0;
      await trigger(document.body, 'button', 'click');
      // console.log('log', log);
      expect((globalThis as any).log).toEqual(['double', 'quadruple']);
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>2/4/8</Signal>
          </button>
        </Component>
      );
    });

    it('should not run the next task while the previous async task is still running', async () => {
      const Counter = component$(() => {
        const count = useSignal(0);
        const status = useSignal('');

        useTask$(async ({ track }) => {
          const value = track(count);
          status.value = `loading ${value}`;
          waiting.log.push(`${value}: first task starts`);
          // Only reruns wait on the gate so the initial render completes on its own
          if (value > 0) {
            await waiting.wait();
          }
          status.value = `done ${value}`;
          waiting.log.push(`${value}: first task ends`);
        });

        useTask$(({ track }) => {
          waiting.log.push(`second task sees ${track(status)}`);
        });

        return <button onClick$={() => count.value++}>{count.value}</button>;
      });

      const { document } = await render(<Counter />, { debug });

      for (const value of [1, 2]) {
        await trigger(document.body, 'button', 'click', undefined, { waitForIdle: false });
        await vi.waitFor(() => expect(waiting.log).toContain(`${value}: first task starts`));
        expect(waiting.log).not.toContain(`second task sees loading ${value}`);
        waiting.finish!();
        await vi.waitFor(() => expect(waiting.log).toContain(`second task sees done ${value}`));
      }

      expect(waiting.log).toEqual([
        '0: first task starts',
        '0: first task ends',
        'second task sees done 0',
        '1: first task starts',
        '1: first task ends',
        'second task sees done 1',
        '2: first task starts',
        '2: first task ends',
        'second task sees done 2',
      ]);
    });
  });
  describe('cleanup', () => {
    it.each(['useTask$', 'useVisibleTask$'])('reruns a pending %s on change', async (hook) => {
      const visible = hook === 'useVisibleTask$';
      const log: string[] = [];
      let finishTask!: () => void;
      let finishLateTask!: () => void;
      let finishLateCleanup!: () => void;
      const pending = new Promise<void>((resolve) => (finishTask = resolve));
      const lateTask = new Promise<void>((resolve) => (finishLateTask = resolve));
      const lateCleanup = new Promise<void>((resolve) => (finishLateCleanup = resolve));
      (globalThis as any).pendingRun = { log, pending, lateTask, lateCleanup, finishLateTask };
      const Counter = component$(() => {
        const step = useSignal(0);
        const other = useSignal(0);
        const task = $<TaskFn>(async ({ track, cleanup }) => {
          const current = track(step);
          if (current === 0) {
            return;
          }
          const { log, pending, lateTask, lateCleanup } = (globalThis as any).pendingRun;
          log.push(`start:${current}`);
          if (current === 4) {
            await lateTask;
            cleanup(async () => {
              log.push('late cleanup:4:start');
              await lateCleanup;
              log.push('late cleanup:4:end');
            });
            return;
          }
          cleanup(async () => {
            await Promise.resolve();
            log.push(`cleanup:${current}`);
          });
          if (current === 1) {
            await pending;
            log.push('finish:1');
            track(other);
            return () => log.push('late cleanup:1');
          }
          if (current === 3) {
            const controller = new AbortController();
            cleanup(() => controller.abort());
            await new Promise((_, reject) =>
              controller.signal.addEventListener('abort', () => reject(controller.signal.reason))
            );
          }
        });
        const useTrackedTask = visible ? useVisibleTaskQrl : useTaskQrl;
        useTrackedTask(task);
        return (
          <>
            <button
              id="next"
              onClick$={() => {
                step.value++;
                if (step.value === 5) {
                  (globalThis as any).pendingRun.finishLateTask();
                }
              }}
            >
              next
            </button>
            <button id="other" onClick$={() => other.value++}>
              other
            </button>
          </>
        );
      });

      const { document, container } = await render(<Counter />);
      const handleError = vi.spyOn(container, 'handleError');
      try {
        if (visible) {
          await trigger(document.body, '#next', 'qvisible');
        }
        const click = () => trigger(document.body, '#next', 'click', {}, { waitForIdle: false });
        await click();
        await vi.waitFor(() => expect(log).toEqual(['start:1']));
        await click();
        await vi.waitFor(() => expect(log).toEqual(['start:1', 'cleanup:1', 'start:2']));
        finishTask();
        await pending;
        await trigger(document.body, '#other', 'click');
        await click();
        await vi.waitFor(() =>
          expect(log.slice(3)).toEqual(['finish:1', 'late cleanup:1', 'cleanup:2', 'start:3'])
        );
        await click();
        await vi.waitFor(() => expect(log.slice(7)).toEqual(['cleanup:3', 'start:4']));
        await click();
        await vi.waitFor(() =>
          expect(log.slice(7)).toEqual(['cleanup:3', 'start:4', 'late cleanup:4:start'])
        );
        finishLateCleanup();
        await vi.waitFor(() =>
          expect(log.slice(7)).toEqual([
            'cleanup:3',
            'start:4',
            'late cleanup:4:start',
            'late cleanup:4:end',
            'start:5',
          ])
        );
        expect(handleError).not.toHaveBeenCalled();
      } finally {
        handleError.mockRestore();
        finishTask();
        finishLateTask();
        finishLateCleanup();
        await waitForDrain(container);
        delete (globalThis as any).pendingRun;
      }
    });

    it('should execute cleanup task rerun on track', async () => {
      (globalThis as any).log = [] as string[];
      const Counter = component$(() => {
        const count = useSignal(0);
        useTask$(({ track }) => {
          const _count = track(() => count.value);
          (globalThis as any).log.push('task: ' + _count);
          return () => (globalThis as any).log.push('cleanup: ' + _count);
        });
        (globalThis as any).log.push('Counter: ' + count.value);
        return <button onClick$={() => count.value++}>{count.value}</button>;
      });
      const isCSR = render === domRender;

      const { vNode, document } = await render(<Counter />, { debug });
      // console.log('log', log);
      expect((globalThis as any).log).toEqual(
        isCSR ? ['task: 0', 'Counter: 0'] : ['task: 0', 'Counter: 0', 'cleanup: 0']
      );
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>0</Signal>
          </button>
        </Component>
      );
      (globalThis as any).log.length = 0;
      await trigger(document.body, 'button', 'click');
      // console.log('log', log);
      expect((globalThis as any).log).toEqual(
        isCSR ? ['cleanup: 0', 'task: 1', 'Counter: 1'] : ['task: 1', 'Counter: 1']
      );
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>1</Signal>
          </button>
        </Component>
      );
      (globalThis as any).log.length = 0;
      await trigger(document.body, 'button', 'click');
      // console.log('log', log);
      expect((globalThis as any).log).toEqual(['cleanup: 1', 'task: 2', 'Counter: 2']);
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal ssr-required>2</Signal>
          </button>
        </Component>
      );
    });
    it('should execute cleanup task on unmount', async () => {
      (globalThis as any).log = [] as string[];
      const Child = component$(() => {
        useTask$(({ cleanup }) => {
          (globalThis as any).log.push('task:');
          cleanup(() => (globalThis as any).log.push('cleanup:'));
        });
        (globalThis as any).log.push('Child');
        return <span>Child</span>;
      });
      const Parent = component$(() => {
        const show = useSignal(true);
        return (
          <button onClick$={() => (show.value = !show.value)}>
            {show.value ? <Child /> : null}
          </button>
        );
      });
      const isCSR = render === domRender;

      const { vNode, document } = await render(<Parent />, { debug });
      // console.log('log', log);
      expect((globalThis as any).log).toEqual(
        isCSR ? ['task:', 'Child'] : ['task:', 'Child', 'cleanup:']
      );
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Component>
              <span>Child</span>
            </Component>
          </button>
        </Component>
      );
      (globalThis as any).log = [];
      await trigger(document.body, 'button', 'click');
      // console.log('log', log);
      expect((globalThis as any).log).toEqual(isCSR ? ['cleanup:'] : []);
      expect(vNode).toMatchVDOM(
        <Component>
          <button></button>
        </Component>
      );
      (globalThis as any).log = [];
      await trigger(document.body, 'button', 'click');

      expect((globalThis as any).log).toEqual(['task:', 'Child']);
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Component>
              <span>Child</span>
            </Component>
          </button>
        </Component>
      );
      (globalThis as any).log = [];
      await trigger(document.body, 'button', 'click');
      // console.log('log', log);
      expect((globalThis as any).log).toEqual(['cleanup:']);
      expect(vNode).toMatchVDOM(
        <Component>
          <button></button>
        </Component>
      );
      (globalThis as any).log = undefined;
    });
    it('should handle promises and tasks', async () => {
      (global as any).log = [] as string[];
      const MyComp = component$(() => {
        const promise = useSignal<Promise<number>>();
        (global as any).log.push('render');

        // Tasks should run one after the other, awaiting returned promises.
        // Here we "sideload" a promise via the signal
        useTask$(() => {
          promise.value = Promise.resolve(0)
            .then(() => {
              (global as any).log.push('inside.1');
              return delay(10);
            })
            .then(() => {
              (global as any).log.push('1b');
              return 1;
            });
          (global as any).log.push('1a');
        });

        useTask$(async () => {
          (global as any).log.push('2a');
          await delay(10);
          (global as any).log.push('2b');
        });

        useTask$(() => {
          promise.value = promise.value!.then(() => {
            (global as any).log.push('3b');
            return 3;
          });
          (global as any).log.push('3a');
        });

        return <p>Should have a number: "{promise.value}"</p>;
      });
      const { vNode } = await render(<MyComp />, { debug });
      expect((global as any).log).toEqual([
        // 1st render
        'render',
        // task 1 returns sync and sideloads promise
        '1a',
        // task 2 runs sync after that and returns a promise
        '2a',
        // async microtasks run, task 1 queues a delay
        'inside.1',
        '2b',
        // task 3 runs sync and attaches to the promise
        '3a',
        // microtasks run
        '1b',
        '3b',
      ]);
      // The DOM should have the final value of the sideloaded promise
      expect(vNode).toMatchVDOM(
        <Component>
          <p>
            Should have a number: "
            <Signal>
              <Awaited>3</Awaited>
            </Signal>
            "
          </p>
        </Component>
      );
    });
  });

  it('should run cleanup with component rerender', async () => {
    const Child = component$((props: { cleanupCounter: SignalType<number> }) => {
      useTask$(({ cleanup }) => {
        cleanup(() => {
          props.cleanupCounter.value++;
        });
      });
      return <span></span>;
    });

    const Cmp = component$(() => {
      const counter = useSignal<number>(0);
      const cleanupCounter = useSignal<number>(0);
      return (
        <div>
          <button onClick$={() => counter.value++}></button>
          <Child key={counter.value} cleanupCounter={cleanupCounter} />
          {cleanupCounter.value}
        </div>
      );
    });

    const { vNode, container } = await render(<Cmp />, { debug });
    await trigger(container.element, 'button', 'click');
    await trigger(container.element, 'button', 'click');
    await trigger(container.element, 'button', 'click');
    await trigger(container.element, 'button', 'click');
    await trigger(container.element, 'button', 'click');
    await trigger(container.element, 'button', 'click');

    expect(vNode).toMatchVDOM(
      <Component>
        <div>
          <button></button>
          <Component>
            <span></span>
          </Component>
          <Signal ssr-required>{'6'}</Signal>
        </div>
      </Component>
    );
  });

  it('should update signal in async task', async () => {
    const Cmp = component$(() => {
      const basicData = useSignal(1);
      const arrData = useSignal<number[]>([]);
      useTask$(async () => {
        await delay(100);
        arrData.value = [1, 2, 3];
        basicData.value++;
      });
      return (
        <div>
          <span>{basicData.value}</span>
          <div>
            {arrData.value.map((item) => (
              <div>Item: {item}</div>
            ))}
          </div>
        </div>
      );
    });
    const { vNode } = await render(<Cmp />, { debug });

    expect(vNode).toMatchVDOM(
      <Component>
        <div>
          <span>
            <Signal>2</Signal>
          </span>
          <div>
            <div>Item: 1</div>
            <div>Item: 2</div>
            <div>Item: 3</div>
          </div>
        </div>
      </Component>
    );
  });

  describe('blockRender', () => {
    it('should execute task and block render until finish', async () => {
      vi.useFakeTimers();
      (global as any).counter = 0;
      const Counter = component$(() => {
        const count = useSignal(0);
        const text = useSignal('val1');

        useTask$(
          async ({ track }) => {
            const c = track(count);
            // skip initial render
            if ((global as any).counter > 0) {
              text.value = 'val' + (c + 1);
              await delay(100);
            }
            (global as any).counter++;
          },
          {
            deferUpdates: true,
          }
        );
        return (
          <button
            onClick$={() => {
              count.value++;
            }}
          >
            {text.value}
          </button>
        );
      });

      // Start rendering
      const renderPromise = render(<Counter />, { debug });
      // Advance timers to complete rendering
      await vi.advanceTimersToNextTimerAsync();
      const { document } = await renderPromise;

      // Initial render
      await expect(document.body.firstChild).toMatchDOM(<button>val1</button>);

      // FIRST CLICK

      // Trigger task by clicking
      let triggerPromise = trigger(document.body, 'button', 'click');

      // Advance timers but not enough to complete the delay
      await vi.advanceTimersByTimeAsync(99);
      // Should be still old value
      await expect(document.body.firstChild).toMatchDOM(<button>val1</button>);
      // Advance timers to complete the delay
      await vi.advanceTimersByTimeAsync(1);
      // Wait for the trigger to complete
      await vi.advanceTimersToNextTimerAsync();
      await triggerPromise;

      // Should have the new value
      await expect(document.body.firstChild).toMatchDOM(<button>val2</button>);

      // SECOND CLICK

      // Trigger task by clicking
      triggerPromise = trigger(document.body, 'button', 'click');

      // Advance timers but not enough to complete the delay
      await vi.advanceTimersByTimeAsync(99);
      // Should be still old value
      await expect(document.body.firstChild).toMatchDOM(<button>val2</button>);
      // Advance timers to complete the delay
      await vi.advanceTimersByTimeAsync(1);
      // Wait for the trigger to complete
      await vi.advanceTimersToNextTimerAsync();
      await triggerPromise;

      // Should have the new value
      await expect(document.body.firstChild).toMatchDOM(<button>val3</button>);

      vi.useRealTimers();
    });

    it('should execute task and not block render until finish', async () => {
      vi.useFakeTimers();
      (global as any).counter = 0;
      const Counter = component$(() => {
        const count = useSignal(0);
        const text = useSignal('val1');

        useTask$(
          async ({ track }) => {
            const c = track(count);
            // skip initial render
            if ((global as any).counter > 0) {
              text.value = 'val' + (c + 1);
              await delay(100);
            }
            (global as any).counter++;
          },
          {
            deferUpdates: false,
          }
        );
        return (
          <button
            onClick$={() => {
              count.value++;
            }}
          >
            {text.value}
          </button>
        );
      });

      // Start rendering
      const renderPromise = render(<Counter />, { debug });
      // Advance timers to complete rendering
      await vi.advanceTimersToNextTimerAsync();
      const { document } = await renderPromise;

      // Initial render
      await expect(document.body.firstChild).toMatchDOM(<button>val1</button>);

      // FIRST CLICK

      // Trigger task by clicking
      let triggerPromise = trigger(document.body, 'button', 'click');

      // Advance timers but not enough to complete the delay
      await vi.advanceTimersByTimeAsync(99);
      // Should have the new value
      await expect(document.body.firstChild).toMatchDOM(<button>val2</button>);
      // Advance timers to complete the delay
      await vi.advanceTimersByTimeAsync(1);
      // Wait for the trigger to complete
      await triggerPromise;

      // Should have the new value
      await expect(document.body.firstChild).toMatchDOM(<button>val2</button>);

      // SECOND CLICK

      // Trigger task by clicking
      triggerPromise = trigger(document.body, 'button', 'click');

      // Advance timers but not enough to complete the delay
      await vi.advanceTimersByTimeAsync(99);
      // Should have the new value
      await expect(document.body.firstChild).toMatchDOM(<button>val3</button>);
      // Advance timers to complete the delay
      await vi.advanceTimersByTimeAsync(1);
      // Wait for the trigger to complete
      await triggerPromise;

      // Should have the new value
      await expect(document.body.firstChild).toMatchDOM(<button>val3</button>);

      vi.useRealTimers();
    });
  });

  describe('regression', () => {
    it('#5782', async () => {
      const Child = component$(({ sig }: { sig: SignalType<SignalType<number>> }) => {
        const counter = useSignal(0);
        useTask$(({ track }) => {
          track(sig);
          sig.value = counter;
        });
        return <p>{counter.value}</p>;
      });

      const Issue5782 = component$(() => {
        const counterDefault = useSignal(0);
        const sig = useSignal(counterDefault);
        const showChild = useSignal(false);
        return (
          <>
            <button id="decrease" onClick$={() => sig.value.value--}>
              --
            </button>
            {sig.value.value}
            <button id="increase" onClick$={() => sig.value.value++}>
              ++
            </button>
            <button id="toggle" onClick$={() => (showChild.value = !showChild.value)}>
              Toggle
            </button>
            {showChild.value && <Child sig={sig} />}
          </>
        );
      });

      const { vNode, document } = await render(<Issue5782 />, { debug });

      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button id="decrease">--</button>
            <Signal ssr-required>{'0'}</Signal>
            <button id="increase">++</button>
            <button id="toggle">Toggle</button>
            {''}
          </Fragment>
        </Component>
      );

      await trigger(document.body, '#toggle', 'click');

      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button id="decrease">--</button>
            <Signal ssr-required>{'0'}</Signal>
            <button id="increase">++</button>
            <button id="toggle">Toggle</button>
            <Component ssr-required>
              <p>
                <Signal ssr-required>0</Signal>
              </p>
            </Component>
          </Fragment>
        </Component>
      );

      await trigger(document.body, '#increase', 'click');
      await trigger(document.body, '#increase', 'click');

      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button id="decrease">--</button>
            <Signal ssr-required>{'2'}</Signal>
            <button id="increase">++</button>
            <button id="toggle">Toggle</button>
            <Component ssr-required>
              <p>
                <Signal ssr-required>2</Signal>
              </p>
            </Component>
          </Fragment>
        </Component>
      );
      await trigger(document.body, '#decrease', 'click');
      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button id="decrease">--</button>
            <Signal ssr-required>{'1'}</Signal>
            <button id="increase">++</button>
            <button id="toggle">Toggle</button>
            <Component ssr-required>
              <p>
                <Signal ssr-required>1</Signal>
              </p>
            </Component>
          </Fragment>
        </Component>
      );

      await trigger(document.body, '#toggle', 'click');
      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button id="decrease">--</button>
            <Signal ssr-required>{'1'}</Signal>
            <button id="increase">++</button>
            <button id="toggle">Toggle</button>
            {''}
          </Fragment>
        </Component>
      );

      await trigger(document.body, '#toggle', 'click');
      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button id="decrease">--</button>
            <Signal ssr-required>{'0'}</Signal>
            <button id="increase">++</button>
            <button id="toggle">Toggle</button>
            <Component ssr-required>
              <p>
                <Signal ssr-required>0</Signal>
              </p>
            </Component>
          </Fragment>
        </Component>
      );
    });

    it('#4332', async () => {
      const Child = component$((props: { val: string }) => {
        useTask$(({ track }) => {
          track(() => props.val);
        });
        return <>{props.val}</>;
      });

      const Parent = component$(() => {
        const sig = useSignal<{ data: string } | undefined>({ data: 'abcd' });

        return (
          <>
            <button onClick$={() => (sig.value = sig.value ? undefined : { data: 'abcd' })}>
              Toggle
            </button>
            {sig.value && <Child val={sig.value.data} />}
          </>
        );
      });
      const { vNode, document } = await render(<Parent />, { debug });
      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button>Toggle</button>
            <Component ssr-required>
              <Fragment ssr-required>
                <Signal ssr-required>abcd</Signal>
              </Fragment>
            </Component>
          </Fragment>
        </Component>
      );
      await trigger(document.body, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button>Toggle</button>
            {''}
          </Fragment>
        </Component>
      );
      await trigger(document.body, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button>Toggle</button>
            <Component ssr-required>
              <Fragment ssr-required>
                <Signal ssr-required>abcd</Signal>
              </Fragment>
            </Component>
          </Fragment>
        </Component>
      );
    });
  });

  it('should rerender component after task', async () => {
    const Cmp = component$(() => {
      const sort = useSignal<'id' | 'size'>('size');
      const table = useSignal([
        { id: 1, size: 4 },
        { id: 2, size: 3 },
        { id: 3, size: 2 },
        { id: 4, size: 1 },
        { id: 5, size: 7 },
        { id: 6, size: 8 },
        { id: 7, size: 9 },
      ]);

      useTask$(({ track }) => {
        const key = track(sort);
        table.value = table.value.sort((a, b) => a[key] - b[key]).slice();
      });

      return (
        <>
          <span>{table.value.map((row) => row.size).join(' ')}</span>
          <button onClick$={() => (sort.value = sort.value === 'id' ? 'size' : 'id')}>Sort</button>
        </>
      );
    });
    const { vNode, document } = await render(<Cmp />, { debug });
    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Fragment ssr-required>
          <span>1 2 3 4 7 8 9</span>
          <button>Sort</button>
        </Fragment>
      </Component>
    );

    await trigger(document.body, 'button', 'click');
    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Fragment ssr-required>
          <span>4 3 2 1 7 8 9</span>
          <button>Sort</button>
        </Fragment>
      </Component>
    );

    await trigger(document.body, 'button', 'click');
    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Fragment ssr-required>
          <span>1 2 3 4 7 8 9</span>
          <button>Sort</button>
        </Fragment>
      </Component>
    );
  });

  it('should catch an server side error', async () => {
    const error = new Error('HANDLE ME');
    const Cmp = component$(() => {
      useTask$(() => {
        if (isServer) {
          document.body;
        }
      });

      return <div>1</div>;
    });
    try {
      await render(
        <ErrorProvider>
          <Cmp />
        </ErrorProvider>,
        { debug }
      );
    } catch (e: unknown) {
      expect((e as Error).message).toBeTruthy;
    }
    const Cmp1 = component$(() => {
      useTask$(() => {
        throw error;
      });

      return <div>1</div>;
    });
    try {
      await render(
        <ErrorProvider>
          <Cmp1 />
        </ErrorProvider>,
        { debug }
      );
    } catch (error) {
      expect((error as Error).message).toBe('HANDLE ME');
    }
  });
  it('should await async cleanup before rerun', async () => {
    vi.useFakeTimers();
    try {
      (globalThis as any).log = [];
      const isSsr = render === ssrRenderToDom;
      const Counter = component$(() => {
        const count = useSignal(0);
        useTask$(({ track, cleanup }) => {
          const current = track(count);
          (globalThis as any).log.push(`task:${current}`);
          cleanup(async () => {
            (globalThis as any).log.push(`cleanup:${current}:start`);
            await delay(100);
            (globalThis as any).log.push(`cleanup:${current}:end`);
          });
        });
        return <button onClick$={() => count.value++}>{count.value}</button>;
      });

      const { document, container } = await render(<Counter />, { debug });
      if (!isSsr) {
        await whenContainerDataReady(container, () => undefined);
      }
      expect((globalThis as any).log).toEqual(isSsr ? ['task:0', 'cleanup:0:start'] : ['task:0']);
      await vi.advanceTimersByTimeAsync(100);
      expect((globalThis as any).log).toEqual(
        isSsr ? ['task:0', 'cleanup:0:start', 'cleanup:0:end'] : ['task:0']
      );

      const triggerPromise = trigger(document.body, 'button', 'click');
      await vi.advanceTimersByTimeAsync(99);
      expect((globalThis as any).log).toEqual(
        isSsr
          ? ['task:0', 'cleanup:0:start', 'cleanup:0:end', 'task:1']
          : ['task:0', 'cleanup:0:start']
      );

      await vi.advanceTimersByTimeAsync(1);
      await triggerPromise;
      await waitForDrain(container);
      expect((globalThis as any).log).toEqual([
        'task:0',
        'cleanup:0:start',
        'cleanup:0:end',
        'task:1',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('should keep non-blocking updates visible while cleanup is pending', async () => {
    vi.useFakeTimers();
    try {
      (globalThis as any).log = [];
      const isSsr = render === ssrRenderToDom;
      const Counter = component$(() => {
        const count = useSignal(0);
        useTask$(
          ({ track, cleanup }) => {
            const current = track(count);
            (globalThis as any).log.push(`task:${current}`);
            cleanup(async () => {
              (globalThis as any).log.push(`cleanup:${current}:start`);
              await delay(100);
              (globalThis as any).log.push(`cleanup:${current}:end`);
            });
          },
          { deferUpdates: false }
        );
        return <button onClick$={() => count.value++}>{count.value}</button>;
      });

      const { document, container } = await render(<Counter />, { debug });
      if (!isSsr) {
        await whenContainerDataReady(container, () => undefined);
      }
      await vi.advanceTimersByTimeAsync(100);
      expect((globalThis as any).log).toEqual(
        isSsr ? ['task:0', 'cleanup:0:start', 'cleanup:0:end'] : ['task:0']
      );

      const triggerPromise = trigger(document.body, 'button', 'click');
      await vi.advanceTimersByTimeAsync(99);
      await expect(document.body.firstChild).toMatchDOM(<button>1</button>);
      expect((globalThis as any).log).toEqual(
        isSsr
          ? ['task:0', 'cleanup:0:start', 'cleanup:0:end', 'task:1']
          : ['task:0', 'cleanup:0:start']
      );

      await vi.advanceTimersByTimeAsync(1);
      await triggerPromise;
      expect((globalThis as any).log).toEqual([
        'task:0',
        'cleanup:0:start',
        'cleanup:0:end',
        'task:1',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('WHEN a component goes away while its first `useTask$` runs', () => {
    type Order = { status: string; id: number; pending: boolean };

    const leaveDuringFirstTask = async (
      OrderPanel: ComponentType<{ order: Order; discount: ReadonlySignal<number> }>
    ) => {
      const Tab = component$<{ order: Order; discount: ReadonlySignal<number> }>((props) => {
        const open = useSignal(false);
        return (
          <section>
            <button id="open" onClick$={() => (open.value = true)} />
            {open.value && <OrderPanel order={props.order} discount={props.discount} />}
          </section>
        );
      });
      const Page = component$(() => {
        const order = useStore<Order>({ status: 'new', id: 0, pending: true });
        const discount = useComputed$(() => waiting.load());
        const show = useSignal(true);
        return (
          <main>
            <button id="leave" onClick$={() => (show.value = false)} />
            <output>{order.status}</output>
            {show.value && <Tab order={order} discount={discount} />}
          </main>
        );
      });
      const { document, container } = await render(<Page />, { debug });
      await trigger(document.body, '#open', 'click', undefined, { waitForIdle: false });
      await vi.waitFor(() => expect(waiting.finish).not.toBeNull());
      await trigger(document.body, '#leave', 'click', undefined, { waitForIdle: false });
      await vi.waitFor(() => expect(document.querySelector('section')).toBeFalsy());
      return { document, container };
    };
    const status = (document: Document) => document.querySelector('output')!.textContent;

    it('THEN the next ones still run, in order, with what the first one loaded', async () => {
      const { document } = await leaveDuringFirstTask(
        component$(({ order }) => {
          useTask$(async () => {
            order.status = 'saving';
            await waiting.wait();
            order.id = 7;
          });
          useTask$(async () => {
            waiting.log.push(`second: ${order.id}`);
            await Promise.resolve();
            order.status = `saved ${order.id}`;
          });
          useTask$(() => {
            waiting.log.push(`third: ${order.status}`);
          });
          return <p>panel</p>;
        })
      );
      expect(status(document)).toBe('saving');
      waiting.finish!();
      await vi.waitFor(() => expect(status(document)).toBe('saved 7'));
      expect(waiting.log).toEqual(['second: 7', 'third: saved 7']);
    });

    it('THEN the `cleanup()` of the next ones is called once each one ends, and no signal keeps a subscriber', async () => {
      const { container } = await leaveDuringFirstTask(
        component$(() => {
          const id = useSignal(1);
          waiting.id = id as SignalImpl<number>;
          useTask$(() => waiting.wait());
          useTask$(async ({ track, cleanup }) => {
            cleanup(() => void waiting.log.push('second cleanup'));
            await Promise.resolve();
            waiting.log.push(`second: ${track(id)}`);
          });
          useTask$(({ track }) => {
            waiting.log.push(`third: ${track(id)}`);
            return () => void waiting.log.push('third cleanup');
          });
          return <p>panel</p>;
        })
      );
      waiting.finish!();
      await vi.waitFor(() => expect(waiting.log).toContain('third cleanup'));
      expect(waiting.log).toEqual(['second: 1', 'second cleanup', 'third: 1', 'third cleanup']);
      expect(waiting.id!.$effects$?.size ?? 0).toBe(0);
      await waitForDrain(container);
    });

    it('GIVEN the next one fails THEN the one after it still runs', async () => {
      await leaveDuringFirstTask(
        component$(() => {
          useTask$(() => waiting.wait());
          useTask$(() => {
            throw new Error('second failed');
          });
          useTask$(() => void waiting.log.push('third'));
          return <p>panel</p>;
        })
      );
      waiting.finish!();
      await vi.waitFor(() => expect(waiting.log).toEqual(['third']));
    });

    it('GIVEN the next one reads an async `useComputed$` that still loads THEN it ends once the value loads', async () => {
      const { document } = await leaveDuringFirstTask(
        component$(({ order, discount }) => {
          useTask$(() => waiting.wait());
          useTask$(() => {
            order.status = 'paying';
            order.status = `paid ${discount.value}`;
          });
          return <p>panel</p>;
        })
      );
      const finishFirst = waiting.finish!;
      waiting.finish = null;
      finishFirst();
      await vi.waitFor(() => expect(waiting.finish).not.toBeNull());
      expect(status(document)).toBe('paying');
      waiting.finish!();
      await vi.waitFor(() => expect(status(document)).toBe('paid 7'));
    });

    it('GIVEN the first one waits for an async `useComputed$` THEN it ends once the value loads, then the next one runs', async () => {
      const { document } = await leaveDuringFirstTask(
        component$(({ order, discount }) => {
          useTask$(() => {
            order.status = 'paying';
            order.status = `paid ${discount.value}`;
          });
          useTask$(() => void waiting.log.push(`second: ${order.status}`));
          return <p>panel</p>;
        })
      );
      expect(status(document)).toBe('paying');
      waiting.finish!();
      await vi.waitFor(() => expect(status(document)).toBe('paid 7'));
      expect(waiting.log).toEqual(['second: paid 7']);
    });

    it('GIVEN the bundle of the first one is in-flight THEN it runs once the bundle loads', async () => {
      await leaveDuringFirstTask(
        component$(() => {
          useTaskQrl(
            createQRL<TaskFn>(
              null,
              'task',
              null,
              async () => {
                await waiting.wait();
                return { task: () => void waiting.log.push('first') };
              },
              null
            )
          );
          return <p>panel</p>;
        })
      );
      waiting.finish!();
      await vi.waitFor(() => expect(waiting.log).toEqual(['first']));
    });
  });

  it('GIVEN a `useTask$` whose async `cleanup()` still runs WHEN its component goes away THEN the task does not run again, and no signal keeps a subscriber', async () => {
    const Child = component$<{ id: SignalType<number> }>(({ id }) => {
      useTask$(
        ({ track, cleanup }) => {
          track(id);
          waiting.log.push('run');
          cleanup(() => new Promise<void>((resolve) => (waiting.finish = resolve)));
        },
        { deferUpdates: false }
      );
      return <p>child</p>;
    });
    const Page = component$(() => {
      const id = useSignal(1);
      const show = useSignal(true);
      return (
        <main>
          <button
            id="next"
            onClick$={() => {
              waiting.id = id as SignalImpl<number>;
              id.value++;
            }}
          />
          <button id="leave" onClick$={() => (show.value = false)} />
          {show.value && <Child id={id} />}
        </main>
      );
    });
    const { document, container } = await render(<Page />, { debug });
    await trigger(document.body, '#next', 'click', undefined, { waitForIdle: false });
    await vi.waitFor(() => expect(waiting.finish).not.toBeNull());
    await trigger(document.body, '#leave', 'click', undefined, { waitForIdle: false });
    await vi.waitFor(() => expect(document.querySelector('p')).toBeFalsy());
    const runs = [...waiting.log];
    waiting.finish!();
    await delay(10);
    await waitForDrain(container);
    expect(waiting.log).toEqual(runs);
    expect(waiting.id!.$effects$?.size ?? 0).toBe(0);
  });
});

it('leaves no subscriber behind when a component goes away while its task waits before tracking', async () => {
  const step = createSignal(1);
  const id = createSignal(1);
  const wait = ((globalThis as any).taskWait = {
    release: null as (() => void) | null,
    tracked: 0,
  });
  const Child = component$(() => {
    useTask$(
      async ({ track }) => {
        if (track(step) === 1) {
          return;
        }
        await new Promise<void>((resolve) => {
          (globalThis as any).taskWait.release = resolve;
        });
        track(id);
        (globalThis as any).taskWait.tracked++;
      },
      { deferUpdates: false }
    );
    return <p id="result">Child</p>;
  });
  const Parent = component$(() => {
    const show = useSignal(true);
    return (
      <main>
        <button id="remove" onClick$={() => (show.value = false)}>
          Remove
        </button>
        {show.value && <Child />}
      </main>
    );
  });
  const { document, container } = await domRender(<Parent />);
  expect(document.getElementById('result')).not.toBeNull();
  step.value = 2;
  await vi.waitFor(() => expect(wait.release).not.toBeNull());
  await trigger(document.body, '#remove', 'click', undefined, { waitForIdle: false });
  await vi.waitFor(() => expect(document.getElementById('result')).toBeNull());

  wait.release!();
  await vi.waitFor(() => expect(wait.tracked).toBe(1));
  await waitForDrain(container);
  expect((id as SignalImpl<number>).$effects$?.size ?? 0).toBe(0);
  delete (globalThis as any).taskWait;
});
