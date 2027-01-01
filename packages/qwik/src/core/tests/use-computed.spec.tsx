import { $ } from '@qwik.dev/core';
import {
  _ComputedSignalInternal as ComputedSignalInternal,
  Fragment as Component,
  Fragment,
  Fragment as Signal,
  Slot,
  _capturesObj,
  _getDomContainer,
  _jsxSorted,
  _wrapProp,
  component$,
  createComputed$,
  createComputedQrl,
  createContextId,
  createSignal,
  noSerialize,
  qrl,
  untrack,
  getLocale,
  useComputed$,
  useSerializer$,
  useComputedQrl,
  useContext,
  useContextProvider,
  useOn,
  useSignal,
  useStore,
  useTask$,
  useVisibleTask$,
} from '@qwik.dev/core/internal';
import { domRender, ssrRenderToDom, trigger, waitForDrain } from '@qwik.dev/core/testing';
import { renderToString } from '@qwik.dev/core/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ComputedSignal,
  ReadonlySignal,
  Signal as SignalType,
} from '../reactive-primitives/signal.public';
import type { Component as ComponentType } from '../shared/component.public';
import type { ComputedSignalImpl } from '../reactive-primitives/impl/computed-signal-impl';
import type { SignalImpl } from '../reactive-primitives/impl/signal-impl';
import { getSubscriber } from '../reactive-primitives/subscriber';
import { EffectProperty, NEEDS_COMPUTATION } from '../reactive-primitives/types';
import { loadingHolder } from '../shared/serdes/inflate';
import * as logUtils from '../shared/utils/log';
import { delay } from '../shared/utils/promises';
import { useConstant } from '../use/use-signal';
import { useCatchStore } from '../use/use-catch-store';
import { holdCodeOf } from './held-code';

const debug = false; //true;
Error.stackTraceLimit = 100;

const waiting = {
  finish: () => {},
  finishTask: () => {},
  load: async () => {
    await new Promise<void>((resolve) => (waiting.finish = resolve));
    return 7;
  },
  runs: 0,
  log: [] as string[],
  id: null as SignalImpl<number> | null,
  user: null as ComputedSignalImpl<number> | null,
};

const InlineTotal = ({ id, data }: { id: SignalType<number>; data: ComputedSignal<number> }) => {
  const total = data.value + id.value;
  return <p>{total}</p>;
};

describe.each([
  { render: ssrRenderToDom }, //
  { render: domRender }, //
])('$render.name: useComputed', ({ render }) => {
  const isSsr = render === ssrRenderToDom;

  it('should compute signals synchronously', async () => {
    const Counter = component$(() => {
      const count = useSignal(123);
      const doubleCount = useComputedQrl<number>(
        qrl(
          // pretend to be an async import
          () =>
            Promise.resolve({
              lazy: () => {
                const [count] = _capturesObj._ as any;
                return count.value * 2;
              },
            }),
          'lazy',
          [count]
        )
      );
      return <span>{doubleCount.value}</span>;
    });

    const { vNode } = await render(<Counter />, { debug });
    expect(vNode).toMatchVDOM(
      <>
        <span>
          <Signal>{'246'}</Signal>
        </span>
      </>
    );
  });
  it('should render correctly with falsy value', async () => {
    const Cmp = component$((props: { initial: number }) => {
      const count = useSignal(props.initial);
      const doubleCount = useComputed$(() => count.value * 2);
      return (
        <div>
          Double count: {doubleCount.value}! {count.value}
        </div>
      );
    });
    const { vNode } = await render(<Cmp initial={0} />, { debug });
    expect(vNode).toMatchVDOM(
      <>
        <div>
          Double count: <Signal>{'0'}</Signal>! <Signal>{'0'}</Signal>
        </div>
      </>
    );
  });
  it('should update value based on signal', async () => {
    const DoubleCounter = component$((props: { initial: number }) => {
      const count = useSignal(props.initial);
      const doubleCount = useComputed$(() => count.value * 2);
      return (
        <button onClick$={() => count.value++} id={count.value.toString()}>
          Double count: {doubleCount.value}! {count.value}
        </button>
      );
    });

    const { vNode, container } = await render(<DoubleCounter initial={123} />, { debug });
    expect(vNode).toMatchVDOM(
      <>
        <button id="123">
          Double count: <Signal ssr-required>{'246'}</Signal>! <Signal ssr-required>{'123'}</Signal>
        </button>
      </>
    );
    expect(container.document.querySelector('button[id=123]')).toBeTruthy();
    await trigger(container.element, 'button', 'click');
    expect(vNode).toMatchVDOM(
      <>
        <button id="124">
          Double count: <Signal ssr-required>{'248'}</Signal>! <Signal ssr-required>{'124'}</Signal>
        </button>
      </>
    );
    expect(container.document.querySelector('button[id=124]')).toBeTruthy();
  });

  it('should update value based on another computed', async () => {
    const QuadrupleCounter = component$((props: { initial: number }) => {
      const count = useSignal(props.initial);
      const doubleCount = useComputed$(() => count.value * 2);
      const quadrupleCount = useComputed$(() => doubleCount.value * 2);
      return <button onClick$={() => count.value++}>Double count: {quadrupleCount.value}!</button>;
    });

    const { vNode, container } = await render(<QuadrupleCounter initial={123} />, { debug });
    expect(vNode).toMatchVDOM(
      <>
        <button>
          Double count: <Signal ssr-required>{'492'}</Signal>!
        </button>
      </>
    );
    await trigger(container.element, 'button', 'click');
    // TODO figure out why this requires waitForDrain
    // computed signals should cause the cursor to pause
    await waitForDrain(container);
    expect(vNode).toMatchVDOM(
      <>
        <button>
          Double count: <Signal ssr-required>{'496'}</Signal>!
        </button>
      </>
    );
  });

  it('should not rerun if there are no signal dependencies', async () => {
    (globalThis as any).runCount = 0;
    const DoubleCounter = component$((props: { initial: number }) => {
      const obj = { count: props.initial };
      const doubleCount = useComputed$(() => {
        (globalThis as any).runCount++;
        return obj.count * 2;
      });
      return <button onClick$={() => obj.count++}>Double count: {doubleCount.value}!</button>;
    });

    const { vNode, container } = await render(<DoubleCounter initial={123} />, { debug });
    expect(vNode).toMatchVDOM(
      <>
        <button>
          Double count: <Signal>{'246'}</Signal>!
        </button>
      </>
    );
    expect((globalThis as any).runCount).toBe(1);
    await trigger(container.element, 'button', 'click');
    expect(vNode).toMatchVDOM(
      <>
        <button>
          Double count: <Signal>{'246'}</Signal>!
        </button>
      </>
    );
    expect((globalThis as any).runCount).toBe(1);
  });

  it('should not rerun if value did not change', async () => {
    (globalThis as any).runCount = 0;
    const DoubleCounter = component$(() => {
      const count = useSignal(1);
      const doubleCount = useComputed$(() => {
        (globalThis as any).runCount++;
        return count.value * 2;
      });
      return <button onClick$={() => (count.value = 1)}>Double count: {doubleCount.value}!</button>;
    });

    const { vNode, container } = await render(<DoubleCounter />, { debug });
    expect(vNode).toMatchVDOM(
      <>
        <button>
          Double count: <Signal ssr-required>{'2'}</Signal>!
        </button>
      </>
    );
    expect((globalThis as any).runCount).toBe(1);
    await trigger(container.element, 'button', 'click');
    expect(vNode).toMatchVDOM(
      <>
        <button>
          Double count: <Signal ssr-required>{'2'}</Signal>!
        </button>
      </>
    );
    expect((globalThis as any).runCount).toBe(1);
  });

  it('should allow return signal inside computed', async () => {
    const Counter = component$(() => {
      const foo = useSignal(1);
      const count = useComputed$(() => foo);
      return <button onClick$={() => count.value.value++}>Count: {count.value.value}!</button>;
    });

    const { vNode, container } = await render(<Counter />, { debug });
    expect(vNode).toMatchVDOM(
      <>
        <button>
          Count: <Signal ssr-required>{'1'}</Signal>!
        </button>
      </>
    );
    await trigger(container.element, 'button', 'click');
    expect(vNode).toMatchVDOM(
      <>
        <button>
          Count: <Signal ssr-required>{'2'}</Signal>!
        </button>
      </>
    );
  });

  it('should support async computed functions', async () => {
    const Counter = component$(() => {
      const count = useSignal(1);
      const doubleCount = useComputed$(() => Promise.resolve(count.value * 2));
      return <button onClick$={() => count.value++}>{doubleCount.value}</button>;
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

  it('should track dependencies read after an await via track() in async computed', async () => {
    const Counter = component$(() => {
      const count = useSignal(1);
      const doubleCount = useComputed$(async ({ track }) => {
        await Promise.resolve();
        // the tracking context is lost after the first await: reads must use track()
        return track(count) * 2;
      });
      return <button onClick$={() => count.value++}>{doubleCount.value}</button>;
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

  it('should update an attribute bound to a computed that reads another computed', async () => {
    const Cmp = component$(() => {
      const isToggled = useSignal(false);
      const base = useComputed$(() => 3);
      const derived = useComputed$(() => {
        if (!isToggled.value) {
          return;
        }
        return base.value + 2;
      });
      return (
        <button
          id="btn"
          data-test={derived.value}
          onClick$={() => (isToggled.value = !isToggled.value)}
        >
          Click me! {derived.value}
        </button>
      );
    });
    const { document } = await render(<Cmp />, { debug });
    const button = document.querySelector('#btn')!;
    expect(button.getAttribute('data-test')).toBe(null);
    await trigger(document.body, '#btn', 'click');
    expect(button.textContent).toBe('Click me! 5');
    expect(button.getAttribute('data-test')).toBe('5');
  });

  it('should track when recomputing computed signal', async () => {
    const Cmp = component$(() => {
      const boolean1 = useSignal(true);
      const boolean2 = useSignal(true);
      const computed = useComputed$(() => {
        return boolean1.value || boolean2.value;
      });

      return (
        <div>
          {`${boolean1.value}`}
          {`${boolean2.value}`}
          {`${computed.value}`}
          <button id="toggle-boolean1" onClick$={() => (boolean1.value = !boolean1.value)}></button>
          <button id="toggle-boolean2" onClick$={() => (boolean2.value = !boolean2.value)}></button>
        </div>
      );
    });
    const { vNode, container } = await render(<Cmp />, { debug });
    expect(vNode).toMatchVDOM(
      <Component>
        <div>
          <Signal ssr-required>{'true'}</Signal>
          <Signal ssr-required>{'true'}</Signal>
          <Signal ssr-required>{'true'}</Signal>
          <button id="toggle-boolean1"></button>
          <button id="toggle-boolean2"></button>
        </div>
      </Component>
    );
    await trigger(container.element, 'button[id="toggle-boolean1"]', 'click');
    expect(vNode).toMatchVDOM(
      <Component>
        <div>
          <Signal ssr-required>{'false'}</Signal>
          <Signal ssr-required>{'true'}</Signal>
          <Signal ssr-required>{'true'}</Signal>
          <button id="toggle-boolean1"></button>
          <button id="toggle-boolean2"></button>
        </div>
      </Component>
    );
    await trigger(container.element, 'button[id="toggle-boolean2"]', 'click');
    expect(vNode).toMatchVDOM(
      <Component>
        <div>
          <Signal ssr-required>{'false'}</Signal>
          <Signal ssr-required>{'false'}</Signal>
          <Signal ssr-required>{'false'}</Signal>
          <button id="toggle-boolean1"></button>
          <button id="toggle-boolean2"></button>
        </div>
      </Component>
    );
  });

  describe('async', () => {
    it('updates a child computed that reads an async computed prop', async () => {
      const Child = component$(({ input }: { input: ReadonlySignal<number> }) => {
        const result = useComputed$(() => input.value + 1);
        return <output>{result.value}</output>;
      });
      const Parent = component$(() => {
        const count = useSignal(0);
        const input = useComputed$(() => count.value + 1);
        const result = useComputed$(async ({ track }) => track(input) + 1);
        return (
          <>
            <button onClick$={() => count.value++}>Increment</button>
            <Child input={result} />
          </>
        );
      });

      const { container } = await render(<Parent />, { debug });
      const output = container.document.querySelector('output')!;
      expect(output.textContent).toBe('3');

      await trigger(container.element, 'button', 'click');
      await waitForDrain(container);
      expect(output.textContent).toBe('4');
    });

    it('should auto-track synchronous reads', async () => {
      const Counter = component$(() => {
        const explicitlyTracked = useSignal(1);
        const autoTracked = useSignal(10);
        const sum = useComputed$(({ track }) => {
          return Promise.resolve(track(explicitlyTracked) + autoTracked.value);
        });
        return (
          <div>
            <button id="explicit" onClick$={() => explicitlyTracked.value++}></button>
            <button id="auto" onClick$={() => autoTracked.value++}></button>
            <span>{sum.value}</span>
          </div>
        );
      });

      const { container } = await render(<Counter />, { debug });
      const renderedSum = () => container.document.querySelector('span')!.textContent;
      expect(renderedSum()).toBe('11');

      await trigger(container.element, 'button#auto', 'click');
      await waitForDrain(container);
      expect(renderedSum()).toBe('12');

      await trigger(container.element, 'button#explicit', 'click');
      await waitForDrain(container);
      expect(renderedSum()).toBe('13');
    });

    it('should compute async computed result from async computed result', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const doubleCount = useComputed$(({ track }) => {
          return Promise.resolve(track(count) * 2);
        });
        const quadrupleCount = useComputed$(({ track }) => {
          return Promise.resolve(track(doubleCount) * 2);
        });
        return <button onClick$={() => count.value++}>{quadrupleCount.value}</button>;
      });
      const { vNode, container } = await render(<Counter />, { debug });

      expect(vNode).toMatchVDOM(
        <>
          <button>
            <Signal ssr-required>{'4'}</Signal>
          </button>
        </>
      );

      await trigger(container.element, 'button', 'click');

      // TODO this should not be needed
      await waitForDrain(container);
      await waitForDrain(container);
      await waitForDrain(container);
      expect(vNode).toMatchVDOM(
        <>
          <button>
            <Signal ssr-required>{'8'}</Signal>
          </button>
        </>
      );
    });

    it('should resolve delayed promise in computed result', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const doubleCount = useComputed$(
          ({ track }) =>
            new Promise<number>((resolve) => {
              setTimeout(() => {
                resolve(track(() => count.value * 2));
              });
            })
        );
        return <button onClick$={() => count.value++}>{doubleCount.value}</button>;
      });
      const { vNode, container } = await render(<Counter />, { debug });

      expect(vNode).toMatchVDOM(
        <>
          <button>
            <Signal ssr-required>{'2'}</Signal>
          </button>
        </>
      );
      await trigger(container.element, 'button', 'click');
      // TODO: we should solve this in a better way
      await delay(50);
      expect(vNode).toMatchVDOM(
        <>
          <button>
            <Signal ssr-required>{'4'}</Signal>
          </button>
        </>
      );
    });

    it('should throw error on value if promise is rejected', async () => {
      (globalThis as any).log = [];
      const Catch = component$(() => {
        const store = useCatchStore();
        (globalThis as any).log.push(`rendering error boundary, ${store.error || 'no error'}`);
        return store.error ? <div>{JSON.stringify(store.error)}</div> : <Slot />;
      });
      const Counter = component$(() => {
        (globalThis as any).log.push('rendering counter');
        const doubleCount = useComputed$(() => Promise.reject(new Error('test')));
        return <div>{doubleCount.value}</div>;
      });
      let threw = false;
      try {
        await render(
          <Catch>
            <Counter />,
          </Catch>,
          { debug }
        );
      } catch (e) {
        threw = true;
      }
      if (render === ssrRenderToDom) {
        expect((globalThis as any).log).toEqual([
          'rendering error boundary, no error',
          'rendering counter',
        ]);
        expect(threw).toBe(true);
      } else {
        expect((globalThis as any).log).toEqual([
          'rendering error boundary, no error',
          'rendering counter',
          'rendering error boundary, Error: test',
        ]);
        expect(threw).toBe(false);
      }
    });

    it('should handle undefined as promise result', async () => {
      (globalThis as any).log = [];
      const Counter = component$(() => {
        const count = useSignal(1);
        const doubleCount = useComputed$(() => Promise.resolve(undefined));

        return <button onClick$={() => count.value++}>{doubleCount.value}</button>;
      });
      const { vNode } = await render(<Counter />, { debug });
      expect(vNode).toMatchVDOM(
        <>
          <button>
            <Signal>{''}</Signal>
          </button>
        </>
      );
    });

    it('should render as attribute', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const doubleCount = useComputed$(({ track }) => Promise.resolve(track(count) * 2));
        return <button data-count={doubleCount.value} onClick$={() => count.value++}></button>;
      });
      const { vNode, container } = await render(<Counter />, { debug });
      expect(vNode).toMatchVDOM(
        <>
          <button data-count="2"></button>
        </>
      );
      await trigger(container.element, 'button', 'click');
      await waitForDrain(container);
      expect(vNode).toMatchVDOM(
        <>
          <button data-count="4"></button>
        </>
      );
    });

    it('should render var prop as attribute', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const doubleCount = useComputed$(({ track }) => Promise.resolve(track(count) * 2));
        return _jsxSorted(
          'button',
          {
            'data-count': _wrapProp(doubleCount, 'value'),
            'q-e:click': $(() => count.value++),
          },
          null,
          null,
          0,
          null,
          undefined
        );
      });
      const { vNode, container } = await render(<Counter />, { debug });
      expect(vNode).toMatchVDOM(
        <>
          <button data-count="2"></button>
        </>
      );
      await trigger(container.element, 'button', 'click');
      await waitForDrain(container);
      expect(vNode).toMatchVDOM(
        <>
          <button data-count="4"></button>
        </>
      );
    });
  });

  describe('pending', () => {
    it('should show pending state', async () => {
      (globalThis as any).delay = () =>
        new Promise<void>((res) => ((globalThis as any).delay.resolve = res));
      const Counter = component$(() => {
        const count = useSignal(1);
        const doubleCount = useComputed$(async ({ track }) => {
          const countValue = track(count);
          if (countValue === 2) {
            await (globalThis as any).delay();
          } else {
            await delay(10);
          }
          return countValue * 2;
        }) as ComputedSignalInternal<number>;
        return (
          <button onClick$={() => count.value++}>
            {doubleCount.pending ? 'loading' : doubleCount.value}
          </button>
        );
      });
      const { vNode, container } = await render(<Counter />, { debug });
      if (render === ssrRenderToDom) {
        expect(vNode).toMatchVDOM(
          <>
            <button>
              <Signal ssr-required>{'2'}</Signal>
            </button>
          </>
        );
      } else {
        expect(vNode).toMatchVDOM(
          <>
            <button>
              <Signal ssr-required>{'loading'}</Signal>
            </button>
          </>
        );
        await delay(20);
        expect(vNode).toMatchVDOM(
          <>
            <button>
              <Signal ssr-required>{'2'}</Signal>
            </button>
          </>
        );
      }

      await trigger(container.element, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <>
          <button>
            <Signal ssr-required>{'loading'}</Signal>
          </button>
        </>
      );

      (globalThis as any).delay.resolve();
      await waitForDrain(container);
      await waitForDrain(container);
      expect(vNode).toMatchVDOM(
        <>
          <button>
            <Signal ssr-required>{'4'}</Signal>
          </button>
        </>
      );
    });
    it('should not show initial value after SSR', async () => {
      const Cmp = component$(() => {
        const asyncValue = useComputed$(async () => 42, { initial: 10 });
        return <div>{asyncValue.value}</div>;
      });
      const { vNode } = await render(<Cmp />, { debug });
      expect(vNode).toMatchVDOM(
        <>
          <div>
            <Signal>{'42'}</Signal>
          </div>
        </>
      );
    });
  });

  describe('error', () => {
    it('should show error state', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const doubleCount = useComputed$(async ({ track }) => {
          const countValue = track(count);
          if (countValue > 1) {
            throw new Error('test');
          }
          return countValue * 2;
        }) as ComputedSignalInternal<number>;
        return (
          <button onClick$={() => count.value++}>
            {doubleCount.error ? 'error' : doubleCount.value}
          </button>
        );
      });
      const { vNode, container } = await render(<Counter />, { debug });
      expect(vNode).toMatchVDOM(
        <>
          <button>
            <Signal ssr-required>{'2'}</Signal>
          </button>
        </>
      );

      await trigger(container.element, 'button', 'click');
      await waitForDrain(container);

      // TODO this probably should not be needed
      await waitForDrain(container);

      expect(vNode).toMatchVDOM(
        <>
          <button>
            <Signal ssr-required>{'error'}</Signal>
          </button>
        </>
      );
    });
  });

  describe('promise', () => {
    it('should not rerun if promise is awaited before', async () => {
      (globalThis as any).log = [];
      const Counter = component$(() => {
        const count = useSignal(1);
        const doubleCount = useComputed$(() => Promise.resolve(count.value * 2));

        useTask$(async () => {
          await doubleCount.promise();
          (globalThis as any).log.push('task');
          (globalThis as any).log.push(doubleCount.value);
        });

        return <div></div>;
      });
      await render(<Counter />, { debug });
      expect((globalThis as any).log).toEqual(['task', 2]);

      (globalThis as any).log = undefined;
    });
  });

  describe('clientOnly', () => {
    it('should skip computation on SSR and eagerly compute on client (with subscribers)', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const asyncValue = useComputed$(async ({ track }) => track(count) * 2, {
          clientOnly: true,
          initial: 0,
        }) as ComputedSignalInternal<number>;
        return (
          <div>
            {asyncValue.pending ? (
              <div id="loading">loading...</div>
            ) : (
              <div id="value">{asyncValue.value}</div>
            )}
            <button onClick$={() => count.value++}></button>
          </div>
        );
      });

      const { vNode, container } = await render(<Counter />, { debug });
      if (render === ssrRenderToDom) {
        // On SSR with clientOnly: true, should NOT compute during SSR
        // The signal should stay pending (because computation was skipped)
        expect(vNode).toMatchVDOM(
          <>
            <div>
              <div id="loading">loading...</div>
              <button></button>
            </div>
          </>
        );

        await trigger(container.element, null, 'd:qidle');
        await waitForDrain(container);
        expect(vNode).toMatchVDOM(
          <>
            <div>
              <div id="value">
                <Signal ssr-required>{'2'}</Signal>
              </div>
              <button></button>
            </div>
          </>
        );
      } else {
        // On pure DOM render, clientOnly doesn't prevent computation
        // Should compute immediately and show value
        expect(vNode).toMatchVDOM(
          <>
            <div>
              <div id="value">
                <Signal ssr-required>{'2'}</Signal>
              </div>
              <button></button>
            </div>
          </>
        );
      }
    });

    it('should be pending on resume', async () => {
      const Counter = component$(() => {
        const asyncValue = useComputed$(async () => 6, {
          clientOnly: true,
          initial: 0,
        }) as any as ComputedSignalImpl<number>;
        useVisibleTask$(
          () => {
            (globalThis as any).loading = asyncValue.$untrackedPending$;
            (globalThis as any).value = asyncValue.$untrackedValue$;
          },
          // This fires before the document:onQIdle where clientOnly signals are resumed
          { strategy: 'document-ready' }
        );
        return (
          <div>
            {asyncValue.pending ? `loading... ${asyncValue.$untrackedValue$}` : asyncValue.value}
          </div>
        );
      });

      const { vNode, container } = await render(<Counter />, {
        debug,
      });
      if (render === ssrRenderToDom) {
        expect(vNode).toMatchVDOM(
          <div>
            <Signal ssr-required>{'loading... 0'}</Signal>
          </div>
        );
        await trigger(container.element, null, 'd:qinit');
        // We don't serialize value if the signal is invalid
        expect((globalThis as any).value).toBe(NEEDS_COMPUTATION);
        expect((globalThis as any).loading).toBe(true);
        await trigger(container.element, null, 'd:qidle');
        await waitForDrain(container);
        expect(vNode).toMatchVDOM(
          <div>
            <Signal ssr-required>{'6'}</Signal>
          </div>
        );
      } else {
        expect(vNode).toMatchVDOM(
          <>
            <div>
              <Signal ssr-required>{'6'}</Signal>
            </div>
          </>
        );
      }
    });

    it('should NOT compute clientOnly signals without subscribers', async () => {
      // Track which signals computed
      (globalThis as any).__asyncComputations__ = {
        unused: false,
        used: false,
      };

      const Counter = component$(() => {
        const count = useSignal(1);
        // Not used on purpose
        useComputed$(
          ({ track }) => {
            (globalThis as any).__asyncComputations__.unused = true;
            const current = track(count);
            return Promise.resolve(current * 2);
          },
          { clientOnly: true, initial: 0 }
        );
        const asyncValue = useComputed$(
          ({ track }) => {
            (globalThis as any).__asyncComputations__.used = true;
            const current = track(count);
            return Promise.resolve(current * 3);
          },
          { clientOnly: true, initial: 0 }
        ) as ComputedSignalInternal<number>;
        return (
          <div>
            {asyncValue.pending ? (
              <div id="loading">loading...</div>
            ) : (
              <div id="value">{asyncValue.value}</div>
            )}
            <button onClick$={() => count.value++}></button>
          </div>
        );
      });

      const { vNode } = await render(<Counter />, { debug });

      if (render === ssrRenderToDom) {
        // On SSR, both signals should be skipped
        expect((globalThis as any).__asyncComputations__.unused).toBe(false);
        expect((globalThis as any).__asyncComputations__.used).toBe(false);
        expect(vNode).toMatchVDOM(
          <>
            <div>
              <div id="loading">loading...</div>
              <button></button>
            </div>
          </>
        );
      } else {
        // On client, only the used signal should compute
        await delay(10);
        // Verify unused signal was NOT computed
        expect((globalThis as any).__asyncComputations__.unused).toBe(false);
        // Verify used signal WAS computed
        expect((globalThis as any).__asyncComputations__.used).toBe(true);
        expect(vNode).toMatchVDOM(
          <>
            <div>
              <div id="value">
                <Signal ssr-required>{'3'}</Signal>
              </div>
              <button></button>
            </div>
          </>
        );
      }
    });

    it('should resume clientOnly signals subscribed only via task .pending', async () => {
      (globalThis as any).log = [];
      const Counter = component$(() => {
        const result = useSignal('no');
        const asyncValue = useComputed$(
          async () => {
            (globalThis as any).log.push('compute');
            return 'yes';
          },
          { clientOnly: true }
        ) as ComputedSignalInternal<string>;
        useTask$(({ track }) => {
          track(() => asyncValue.pending);
          if (asyncValue.pending) {
            return;
          }
          result.value = asyncValue.value;
        });
        return <div>{result.value}</div>;
      });

      const { container } = await render(<Counter />, { debug });
      const renderedText = () => container.document.querySelector('div')!.textContent;
      if (render === ssrRenderToDom) {
        expect((globalThis as any).log).toEqual([]);
        expect(renderedText()).toBe('no');
        await trigger(container.element, null, 'd:qidle');
        await waitForDrain(container);
      } else {
        await delay(10);
        await waitForDrain(container);
      }
      expect((globalThis as any).log).toEqual(['compute']);
      expect(renderedText()).toBe('yes');
      (globalThis as any).log = undefined;
    });

    it('should throw when reading .value from clientOnly signal without initial value during SSR', async () => {
      const Counter = component$(() => {
        const asyncValue = useComputed$(async () => 42, {
          clientOnly: true,
          // No initial value provided
        });
        return <div>{asyncValue.value}</div>;
      });

      if (render === ssrRenderToDom) {
        // During SSR, accessing .value on a clientOnly signal without initial value should throw
        let threwError = false;
        let errorMessage = '';
        try {
          await render(<Counter />, { debug });
        } catch (e) {
          threwError = true;
          errorMessage = (e as Error).message;
        }

        expect(threwError).toBe(true);
        expect(errorMessage).toContain('Cannot read .value of a clientOnly async signal');
      } else {
        // During client render, clientOnly signals compute eagerly, so it should work
        // (or at least not throw with the "cannot read" error)
        const { vNode } = await render(<Counter />, { debug });
        // Should render successfully with the computed value
        expect(vNode).toBeDefined();
      }
    });
  });

  describe('cleanup', () => {
    it.each([false, true])(
      'destroys removed computed signals (evaluated: %s)',
      async (evaluated) => {
        (globalThis as any).removedComputeCalls = 0;
        const Child = component$((props: { evaluated: boolean }) => {
          const computed = useComputed$(() => ++(globalThis as any).removedComputeCalls);
          return (
            <button
              id="save-computed"
              onClick$={() => ((globalThis as any).removedComputed = computed)}
            >
              {props.evaluated ? computed.value : 'unused'}
            </button>
          );
        });
        const Parent = component$(() => {
          const visible = useSignal(true);
          return (
            <>
              <button id="remove-computed" onClick$={() => (visible.value = false)}>
                remove
              </button>
              {visible.value && <Child evaluated={evaluated} />}
            </>
          );
        });
        const { container } = await render(<Parent />, { debug });
        await trigger(container.element, '#save-computed', 'click');
        await trigger(container.element, '#remove-computed', 'click');
        const computed = (globalThis as any).removedComputed as ComputedSignalImpl<number>;
        const calls = (globalThis as any).removedComputeCalls;
        computed.invalidate();
        await computed.promise();
        expect((globalThis as any).removedComputeCalls).toBe(calls);
        expect(computed.$disposed$).toBe(true);
      }
    );

    it('keeps a provided computed working after a context consumer is removed', async () => {
      const DoubledContext = createContextId<ComputedSignal<number>>('doubled');
      const GreetingContext = createContextId<ComputedSignal<string>>('greeting');
      const Consumer = component$(() => {
        useContext(DoubledContext);
        useContext(GreetingContext);
        return <p id="consumer">consumer</p>;
      });
      const Provider = component$(() => {
        const count = useSignal(1);
        const visible = useSignal(true);
        const greetingRead = useSignal('');
        const doubled = useComputed$(() => count.value * 2);
        // nobody reads it before the consumer is removed
        const greeting = useComputed$(() => 'hello');
        useContextProvider(DoubledContext, doubled);
        useContextProvider(GreetingContext, greeting);
        return (
          <>
            <button id="increment" onClick$={() => count.value++}>
              increment
            </button>
            <button id="remove-consumer" onClick$={() => (visible.value = false)}>
              remove
            </button>
            <button id="read-greeting" onClick$={() => (greetingRead.value = greeting.value)}>
              read
            </button>
            <span id="doubled">{doubled.value}</span>
            <span id="greeting">{greetingRead.value}</span>
            {visible.value && <Consumer />}
          </>
        );
      });
      const { container } = await render(<Provider />, { debug });
      await trigger(container.element, '#remove-consumer', 'click');
      expect(container.element.querySelector('#consumer')).toBeFalsy();
      await trigger(container.element, '#increment', 'click');
      await trigger(container.element, '#read-greeting', 'click');
      expect(container.element.querySelector('#doubled')?.textContent).toBe('4');
      expect(container.element.querySelector('#greeting')?.textContent).toBe('hello');
    });

    it('disposes a factory-made computed when the component that made it is removed', async () => {
      const Child = component$(() => {
        const computed = useConstant(() => createComputed$(() => 1));
        return (
          <button
            id="save-computed"
            onClick$={() => ((globalThis as any).factoryComputed = computed)}
          >
            {computed.value}
          </button>
        );
      });
      const Parent = component$(() => {
        const visible = useSignal(true);
        return (
          <>
            <button id="remove-computed" onClick$={() => (visible.value = false)}>
              remove
            </button>
            {visible.value && <Child />}
          </>
        );
      });
      const { container } = await render(<Parent />, { debug });
      await trigger(container.element, '#save-computed', 'click');
      await trigger(container.element, '#remove-computed', 'click');
      const computed = (globalThis as any).factoryComputed as ComputedSignalImpl<number>;
      expect(computed.$disposed$).toBe(true);
    });

    it('never disposes a computed created outside a component render', async () => {
      // like a route loader: no component made it, so no component owns it
      const outside = createComputed$(() => 1);
      const Child = component$(() => {
        const computed = useConstant(() => outside);
        return (
          <button
            id="save-computed"
            onClick$={() => ((globalThis as any).outsideComputed = computed)}
          >
            {computed.value}
          </button>
        );
      });
      const Parent = component$(() => {
        const visible = useSignal(true);
        return (
          <>
            <button id="remove-computed" onClick$={() => (visible.value = false)}>
              remove
            </button>
            {visible.value && <Child />}
          </>
        );
      });
      const { container } = await render(<Parent />, { debug });
      await trigger(container.element, '#save-computed', 'click');
      await trigger(container.element, '#remove-computed', 'click');
      const computed = (globalThis as any).outsideComputed as ComputedSignalImpl<number>;
      expect(computed.$disposed$).toBeFalsy();
    });

    it('keeps a factory-made computed working after a context consumer is removed', async () => {
      const SharedContext = createContextId<ComputedSignal<number>>('shared');
      const Consumer = component$(() => {
        useContext(SharedContext);
        return <p id="consumer">consumer</p>;
      });
      const Provider = component$(() => {
        const count = useSignal(1);
        const visible = useSignal(true);
        const shared = useConstant(() => createComputed$(() => count.value * 2));
        useContextProvider(SharedContext, shared);
        return (
          <>
            <button id="increment" onClick$={() => count.value++}>
              increment
            </button>
            <button id="remove-consumer" onClick$={() => (visible.value = false)}>
              remove
            </button>
            <span id="shared">{shared.value}</span>
            {visible.value && <Consumer />}
          </>
        );
      });
      const { container } = await render(<Provider />, { debug });
      await trigger(container.element, '#remove-consumer', 'click');
      expect(container.element.querySelector('#consumer')).toBeFalsy();
      await trigger(container.element, '#increment', 'click');
      expect(container.element.querySelector('#shared')?.textContent).toBe('4');
    });

    it('keeps a computed from props working after a child that stored it is removed', async () => {
      (globalThis as any).sharedComputeCleanups = 0;
      const Child = component$((props: { shared: ComputedSignal<number> }) => {
        const shared = useConstant(() => props.shared);
        return <span id="shared-child">{shared.value}</span>;
      });
      const Parent = component$(() => {
        const count = useSignal(1);
        const visible = useSignal(true);
        const shared = useComputed$(async ({ track, cleanup }) => {
          cleanup(() => {
            (globalThis as any).sharedComputeCleanups++;
          });
          return track(count) * 2;
        });
        return (
          <>
            <button id="increment-shared" onClick$={() => count.value++}>
              increment
            </button>
            <button id="remove-consumer" onClick$={() => (visible.value = false)}>
              remove
            </button>
            <span id="shared-parent">{shared.value}</span>
            {visible.value && <Child shared={shared} />}
          </>
        );
      });
      const { container } = await render(<Parent />, { debug });
      await trigger(container.element, '#increment-shared', 'click');
      expect(container.element.querySelector('#shared-parent')?.textContent).toBe('4');
      const cleanups = (globalThis as any).sharedComputeCleanups;
      await trigger(container.element, '#remove-consumer', 'click');
      expect(container.element.querySelector('#shared-child')).toBeFalsy();
      expect((globalThis as any).sharedComputeCleanups).toBe(cleanups);
      await trigger(container.element, '#increment-shared', 'click');
      expect(container.element.querySelector('#shared-parent')?.textContent).toBe('6');
    });

    it('should run cleanup on destroy', async () => {
      (globalThis as any).log = [];

      const Child = component$(() => {
        const asyncValue = useComputed$(async ({ cleanup }) => {
          cleanup(() => {
            (globalThis as any).log.push('cleanup');
          });
          return 1;
        });
        return <div>{asyncValue.value}</div>;
      });

      const Counter = component$(() => {
        const toggle = useSignal(true);

        return (
          <>
            <button onClick$={() => (toggle.value = !toggle.value)}></button>
            {toggle.value && <Child />}
          </>
        );
      });
      const { container } = await render(<Counter />, { debug });
      // on server its called after render
      // on client it is not called yet
      expect((globalThis as any).log).toEqual(render === ssrRenderToDom ? ['cleanup'] : []);
      await trigger(container.element, 'button', 'click');
      // on server after resuming cleanup is not called yet
      // on client it is called as usual
      // so from this point the log is equal for ssr and client
      expect((globalThis as any).log).toEqual(['cleanup']);
      await trigger(container.element, 'button', 'click'); //show
      await trigger(container.element, 'button', 'click'); //hide
      // on server and client cleanup called again
      expect((globalThis as any).log).toEqual(['cleanup', 'cleanup']);
    });

    it('should run cleanup on re-compute', async () => {
      (globalThis as any).log = [];

      const Counter = component$(() => {
        const count = useSignal(1);
        const asyncValue = useComputed$(({ track, cleanup }) => {
          const current = track(count);
          cleanup(() => {
            (globalThis as any).log.push('cleanup');
          });
          return Promise.resolve(current * 2);
        });
        return <button onClick$={() => count.value++}>{asyncValue.value}</button>;
      });
      const { container } = await render(<Counter />, { debug });
      expect((globalThis as any).log).toEqual(render === ssrRenderToDom ? ['cleanup'] : []);

      await trigger(container.element, 'button', 'click');
      expect((globalThis as any).log).toEqual(['cleanup']);

      await trigger(container.element, 'button', 'click');
      expect((globalThis as any).log).toEqual(['cleanup', 'cleanup']);
    });
  });

  describe('createComputed$', () => {
    it('can be created anywhere', async () => {
      const count = createSignal(1);
      const doubleCount = createComputed$(() => count.value * 2);

      const Counter = component$(() => {
        return <button onClick$={() => count.value++}>{doubleCount.value}</button>;
      });

      const { vNode, container } = await render(<Counter />, { debug });
      expect(vNode).toMatchVDOM(
        <>
          <button>
            <Signal ssr-required>{'2'}</Signal>
          </button>
        </>
      );
      await trigger(container.element, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <>
          <button>
            <Signal ssr-required>{'4'}</Signal>
          </button>
        </>
      );
    });
  });

  describe('regression', () => {
    it('#4979 - should work with inner computed', async () => {
      const InnerComponent = component$((props: { value: number }) => {
        const foo = useComputed$(() => props.value);
        return <div>{JSON.stringify(foo.value)}</div>;
      });

      const OuterComponent = component$(() => {
        const count = useSignal(123);
        return (
          <>
            <button onClick$={() => (count.value += 1)}>Next</button>
            {[count.value].map((o) => (
              <InnerComponent key={o} value={o} />
            ))}
          </>
        );
      });

      const { vNode } = await render(<OuterComponent />, { debug });
      expect(vNode).toMatchVDOM(
        <Fragment ssr-required>
          <Fragment ssr-required>
            <button>Next</button>
            <Fragment ssr-required>
              <div>{'123'}</div>
            </Fragment>
          </Fragment>
        </Fragment>
      );
    });

    it('#3294 - should lazily evaluate the function with useSignal', async () => {
      (globalThis as any).useComputedCount = 0;
      const Issue3294 = component$(() => {
        const firstName = useSignal('Misko');
        const lastName = useSignal('Hevery');
        const execFirstUseComputed = useSignal(true);
        const firstUseComputed = useComputed$(() => {
          (globalThis as any).useComputedCount++;
          return lastName.value + ' ' + firstName.value;
        });
        const secondUseComputed = useComputed$(() => {
          (globalThis as any).useComputedCount++;
          return firstName.value + ' ' + lastName.value;
        });
        return (
          <div>
            {execFirstUseComputed.value ? (
              <span>{firstUseComputed.value}</span>
            ) : (
              <span>{secondUseComputed.value}</span>
            )}
          </div>
        );
      });

      const { vNode } = await render(<Issue3294 />, { debug });
      expect(vNode).toMatchVDOM(
        <>
          <div>
            <span>
              <Signal>Hevery Misko</Signal>
            </span>
          </div>
        </>
      );
      expect((globalThis as any).useComputedCount).toBe(1);
    });

    it('#3294 - should lazily evaluate the function with store', async () => {
      (globalThis as any).useComputedCount = 0;
      const Issue3294 = component$(() => {
        const store = useStore({ firstName: 'Misko', lastName: 'Hevery' });
        const execFirstUseComputed = useSignal(true);
        const firstUseComputed = useComputed$(() => {
          (globalThis as any).useComputedCount++;
          return store.lastName + ' ' + store.firstName;
        });
        const secondUseComputed = useComputed$(() => {
          (globalThis as any).useComputedCount++;
          return store.firstName + ' ' + store.lastName;
        });
        return (
          <div>
            {execFirstUseComputed.value ? (
              <span>{firstUseComputed.value}</span>
            ) : (
              <span>{secondUseComputed.value}</span>
            )}
          </div>
        );
      });

      const { vNode } = await render(<Issue3294 />, { debug });
      expect(vNode).toMatchVDOM(
        <>
          <div>
            <span>
              <Signal>Hevery Misko</Signal>
            </span>
          </div>
        </>
      );
      expect((globalThis as any).useComputedCount).toBe(1);
    });

    it('#4918 - should not trigger track fn if value is not changed', async () => {
      (globalThis as any).logCount = 0;
      const Issue4918 = component$(() => {
        const countRef = useSignal(0);
        const isGreetOneRef = useComputed$(() => {
          return countRef.value > 1;
        });
        useTask$(({ track }) => {
          track(isGreetOneRef);
          (globalThis as any).logCount++;
        });
        return (
          <div>
            <button onClick$={() => (countRef.value = countRef.value + 1)}>incr</button>
          </div>
        );
      });

      const { document } = await render(<Issue4918 />, { debug });
      expect((globalThis as any).logCount).toBe(1);

      await trigger(document.body, 'button', 'click');
      expect((globalThis as any).logCount).toBe(1);
      await trigger(document.body, 'button', 'click');
      expect((globalThis as any).logCount).toBe(2);
      await trigger(document.body, 'button', 'click');
      expect((globalThis as any).logCount).toBe(2);
      await trigger(document.body, 'button', 'click');
      expect((globalThis as any).logCount).toBe(2);
    });
  });

  it('should mark noSerialize as invalid after deserialization', async () => {
    const Counter = component$(() => {
      const count = useSignal(1);
      const runCount = useSignal(0);
      const showCount = useSignal(false);
      const doubleCount = useComputed$(() => {
        untrack(() => runCount.value++);
        return noSerialize({ double: count.value * 2 });
      });
      return (
        <div>
          Double count: {doubleCount.value?.double}
          <button onClick$={() => (showCount.value = !showCount.value)}>
            {showCount.value ? 'hide' : 'show'}
          </button>
          {showCount.value ? <span>{doubleCount.value?.double}</span> : '-'}
          <div>Ran {runCount.value} times.</div>
        </div>
      );
    });

    const { vNode, container } = await render(<Counter />, { debug });
    expect(vNode).toMatchVDOM(
      <Fragment ssr-required>
        <div>
          Double count: <Signal ssr-required>{'2'}</Signal>
          <button>
            <Signal ssr-required>show</Signal>
          </button>
          -
          <div>
            Ran <Signal ssr-required>{'1'}</Signal> times.
          </div>
        </div>
      </Fragment>
    );
    await trigger(container.element, 'button', 'click');
    expect(vNode).toMatchVDOM(
      <>
        <div>
          Double count: <Signal>{'2'}</Signal>
          <button>
            <Signal>hide</Signal>
          </button>
          <span>
            <Signal>{'2'}</Signal>
          </span>
          <div>
            Ran <Signal>{isSsr ? '2' : '1'}</Signal> times.
          </div>
        </div>
      </>,
      true
    );
  });

  it('should clear backRef before computation when reusing effect subscriber', async () => {
    (globalThis as any).doubleCount = null;
    const Counter = component$((props: { count: number }) => {
      const doubleCount = useComputed$(() => {
        return props.count * 2;
      });
      (globalThis as any).doubleCount = doubleCount;
      return (
        <div>
          <span>{doubleCount.value}</span>
        </div>
      );
    });
    const Parent = component$(() => {
      const count = useSignal([{ value: 1 }]);
      return (
        <div>
          <button onClick$={() => (count.value = [{ value: count.value[0].value + 1 }])}>
            Increment
          </button>
          {count.value.map((c, index) => (
            <Counter key={index} count={c.value} />
          ))}
        </div>
      );
    });

    const { container } = await render(<Parent />, { debug });
    const effectSubscriber = getSubscriber((globalThis as any).doubleCount, EffectProperty.VNODE);
    expect(effectSubscriber.backRef).toBeDefined();
    expect(effectSubscriber.backRef?.size).toBe(1);

    await trigger(container.element, 'button', 'click');
    expect(effectSubscriber.backRef).toBeDefined();
    expect(effectSubscriber.backRef?.size).toBe(1);

    await trigger(container.element, 'button', 'click');
    expect(effectSubscriber.backRef).toBeDefined();
    expect(effectSubscriber.backRef?.size).toBe(1);
  });

  // the fake lazy segment below cannot be resumed under SSR
  it.skipIf(render !== domRender)(
    'should update a derived component prop after a lazy computed is first read mid-update',
    async () => {
      const Child = component$((props: { disabled: boolean; loading?: boolean }) => (
        <button id="submit" disabled={Boolean(props.disabled || props.loading)} />
      ));
      const Parent = component$(() => {
        const store = useConstant(() => {
          const error = createSignal(false);
          const isValid = createComputedQrl<boolean>(
            qrl(
              // pretend to be an async import that has not loaded yet
              () =>
                Promise.resolve({
                  lazy: () => {
                    const [error] = _capturesObj._ as any;
                    return !error.value;
                  },
                }),
              'lazy',
              [error]
            )
          );
          return { error, isValid };
        });
        const gate = useSignal(false);
        // isValid is not read until gate is true, so its QRL first resolves during that update
        const disabled = useComputed$(() => !gate.value || !store.isValid.value);
        return (
          <>
            <Child disabled={disabled.value} />
            <button id="invalidate" onClick$={() => (store.error.value = true)} />
            <button id="gate" onClick$={() => (gate.value = true)} />
            <button id="validate" onClick$={() => (store.error.value = false)} />
          </>
        );
      });

      const { document } = await render(<Parent />, { debug });
      const submit = () => document.querySelector('#submit') as HTMLButtonElement;

      await trigger(document.body, '#invalidate', 'click');
      await trigger(document.body, '#gate', 'click');
      expect(submit().disabled).toBe(true);

      await trigger(document.body, '#validate', 'click');
      expect(submit().disabled).toBe(false);
    }
  );

  describe('GIVEN a component that waits for an async `useComputed$`', () => {
    beforeEach(() => Object.assign(waiting, { finish: () => {}, runs: 0, id: null, log: [] }));

    const Value = component$<{ value: number }>((props) => <p>{props.value}</p>);
    type ReaderProps = { id: SignalType<number>; data?: ComputedSignal<number> };
    const readers = {
      'component body': component$<ReaderProps>(({ id, data: shared }) => {
        waiting.runs++;
        const own = useComputed$(() => waiting.load());
        const data = shared ?? own;
        const value = id.value > 1 ? data.value + id.value : 0;
        return <p>{value}</p>;
      }),
      'JSX expression': component$<ReaderProps>(({ id, data: shared }) => {
        const own = useComputed$(() => waiting.load());
        const data = shared ?? own;
        return <p>{id.value > 1 ? data.value + id.value : 0}</p>;
      }),
      'component prop': component$<ReaderProps>(({ id, data: shared }) => {
        const own = useComputed$(() => waiting.load());
        const data = shared ?? own;
        return <Value value={id.value > 1 ? data.value + id.value : 0} />;
      }),
    };
    const Card = component$<{ show: SignalType<boolean> }>(({ show }) => (
      <section>{show.value && <Slot />}</section>
    ));

    const renderPage = async (reader: keyof typeof readers, inSlot = false) => {
      const Reader = readers[reader];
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
            <button id="toggle" onClick$={() => (show.value = !show.value)} />
            {inSlot ? (
              <Card show={show}>
                <Reader id={id} />
              </Card>
            ) : (
              show.value && <Reader id={id} />
            )}
          </main>
        );
      });
      const { document, container } = await render(<Page />, { debug });
      return {
        text: () => document.querySelector('main')!.textContent,
        click: async (selector: string) => {
          await trigger(document.body, selector, 'click', undefined, { waitForIdle: false });
          await delay(10);
        },
        finish: async () => {
          waiting.finish();
          await delay(10);
          await waitForDrain(container);
        },
      };
    };

    const openThenLeave = async (Child: ComponentType<ReaderProps>, sharesValue = false) => {
      const Tab = component$<ReaderProps>(({ id, data }) => {
        const open = useSignal(false);
        return (
          <section>
            <button id="open" onClick$={() => (open.value = true)} />
            {open.value && <Child id={id} data={data} />}
          </section>
        );
      });
      const Page = component$(() => {
        const id = useSignal(2);
        const show = useSignal(true);
        const data = useComputed$(() => waiting.load());
        return (
          <main>
            <button
              id="leave"
              onClick$={() => {
                waiting.id = id as SignalImpl<number>;
                show.value = false;
              }}
            />
            {show.value && <Tab id={id} data={sharesValue ? data : undefined} />}
          </main>
        );
      });
      const { document, container } = await render(<Page />, { debug });
      await trigger(document.body, '#open', 'click', undefined, { waitForIdle: false });
      await delay(10);
      await trigger(document.body, '#leave', 'click', undefined, { waitForIdle: false });
      await delay(10);
      expect(document.querySelector('section')).toBeFalsy();
      waiting.finish();
      await delay(10);
      await waitForDrain(container);
    };

    describe.each(Object.keys(readers) as (keyof typeof readers)[])(
      'WHEN its %s waits',
      (reader) => {
        it('WHEN the component goes away THEN no signal keeps a subscriber', async () => {
          const { click, finish, text } = await renderPage(reader);
          await click('#next');
          await click('#toggle');
          expect(text()).toBe('');
          await finish();
          expect(waiting.id!.$effects$?.size ?? 0).toBe(0);
        });

        it('WHEN the wait ends, then the component goes away THEN no signal keeps a subscriber', async () => {
          const { click, finish, text } = await renderPage(reader);
          await click('#next');
          await finish();
          expect(text()).toBe('9');
          await click('#toggle');
          expect(text()).toBe('');
          expect(waiting.id!.$effects$?.size ?? 0).toBe(0);
        });

        it.each(['component', 'page'] as const)(
          'GIVEN the component waits as soon as it appears, for a value of the %s WHEN the user leaves THEN no signal keeps a subscriber',
          async (owner) => {
            await openThenLeave(readers[reader], owner === 'page');
            expect(waiting.id!.$effects$?.size ?? 0).toBe(0);
          }
        );

        it('GIVEN the component is in a `<Slot>` WHEN the `<Slot>` is hidden, then shown after the wait THEN the value renders, and still updates', async () => {
          const { click, finish, text } = await renderPage(reader, true);
          await click('#next');
          await click('#toggle');
          expect(text()).toBe('');
          await finish();
          await click('#toggle');
          expect(text()).toBe('9');
          await click('#next');
          expect(text()).toBe('10');
        });
      }
    );

    it('WHEN the user leaves while its attribute waits THEN no signal keeps a subscriber', async () => {
      await openThenLeave(
        component$<ReaderProps>(({ id, data }) => <p title={(id.value + data!.value) as any} />),
        true
      );
      expect(waiting.id!.$effects$?.size ?? 0).toBe(0);
    });

    it('GIVEN an inline component that waits WHEN the user leaves THEN no signal keeps a subscriber', async () => {
      await openThenLeave(
        component$<ReaderProps>(({ id, data }) => <InlineTotal id={id} data={data!} />),
        true
      );
      expect(waiting.id!.$effects$?.size ?? 0).toBe(0);
    });

    it('GIVEN the component waits between two `useTask$` WHEN the user leaves THEN the second one still runs, and no signal keeps a subscriber', async () => {
      await openThenLeave(
        component$<ReaderProps>(({ id, data }) => {
          useTask$(() => void waiting.log.push('saving'));
          const value = data!.value + id.value;
          useTask$(({ track }) => void waiting.log.push(`saved ${value}, ${track(id)}`));
          return <p>{value}</p>;
        }),
        true
      );
      expect(waiting.log).toEqual(['saving', 'saved 9, 2']);
      expect(waiting.id!.$effects$?.size ?? 0).toBe(0);
    });

    it('GIVEN the component waits twice between two `useTask$` WHEN the user leaves during the first wait THEN no signal keeps a subscriber during the second one, and the second `useTask$` still runs', async () => {
      await openThenLeave(
        component$<ReaderProps>(({ id, data }) => {
          useTask$(() => void waiting.log.push('saving'));
          const value = data!.value + id.value;
          const next = useComputed$(() => waiting.load());
          const total = value + next.value;
          useTask$(() => void waiting.log.push(`saved ${total}`));
          return <p>{total}</p>;
        }),
        true
      );
      expect(waiting.log).toEqual(['saving']);
      expect(waiting.id!.$effects$?.size ?? 0).toBe(0);
      waiting.finish();
      await vi.waitFor(() => expect(waiting.log).toEqual(['saving', 'saved 16']));
      expect(waiting.id!.$effects$?.size ?? 0).toBe(0);
    });

    it('GIVEN a JSX expression that reads a `useComputed$` with `eagerCleanup`, then waits for another value WHEN the only other reader goes away during the wait THEN the `cleanup()` does not run', async () => {
      const Product = component$<{ price: ComputedSignal<number> }>(({ price }) => {
        const data = useComputed$(() => waiting.load());
        return <p>{price.value * data.value}</p>;
      });
      const Page = component$(() => {
        const showsProduct = useSignal(false);
        const price = useComputed$(
          async ({ cleanup }) => {
            cleanup(() => {
              waiting.log.push('cleanup');
            });
            return 5;
          },
          { eagerCleanup: true }
        );
        return (
          <main>
            <button onClick$={() => (showsProduct.value = true)} />
            {showsProduct.value ? <Product price={price} /> : <i>{price.value}</i>}
          </main>
        );
      });
      const { document, container } = await render(<Page />, { debug });
      waiting.log = [];
      await trigger(document.body, 'button', 'click', undefined, { waitForIdle: false });
      await delay(10);
      expect(document.querySelector('p')).toBeFalsy();
      waiting.finish();
      await delay(10);
      await waitForDrain(container);
      expect(document.querySelector('p')!.textContent).toBe('35');
      expect(waiting.log).toEqual([]);
    });

    it('GIVEN a JSX expression that reads a `useComputed$` with `eagerCleanup`, then waits for two values in turn WHEN the first one arrives THEN the `cleanup()` does not run', async () => {
      const Product = component$<{ price: ComputedSignal<number> }>(({ price }) => {
        const first = useComputed$(() => waiting.load());
        const second = useComputed$(async () => {
          await new Promise<void>((resolve) => (waiting.finishTask = resolve));
          return 2;
        });
        return <p>{price.value * first.value * second.value}</p>;
      });
      const Page = component$(() => {
        const showsProduct = useSignal(false);
        const price = useComputed$(
          async ({ cleanup }) => {
            cleanup(() => {
              waiting.log.push('cleanup');
            });
            return 5;
          },
          { eagerCleanup: true }
        );
        return (
          <main>
            <button onClick$={() => (showsProduct.value = true)} />
            {showsProduct.value ? <Product price={price} /> : <i>{price.value}</i>}
          </main>
        );
      });
      const { document, container } = await render(<Page />, { debug });
      waiting.log = [];
      await trigger(document.body, 'button', 'click', undefined, { waitForIdle: false });
      await delay(10);
      waiting.finish();
      await delay(10);
      expect(document.querySelector('p')).toBeFalsy();
      expect(waiting.log).toEqual([]);
      waiting.finishTask();
      await delay(10);
      await waitForDrain(container);
      expect(document.querySelector('p')!.textContent).toBe('70');
      expect(waiting.log).toEqual([]);
    });

    it('GIVEN a `useVisibleTask$` and a `useOn()` listener WHEN the user leaves while the component waits THEN no warning says that it has no element', async () => {
      const warn = vi.spyOn(logUtils, 'logWarn').mockImplementation(() => {});
      await openThenLeave(
        component$(() => {
          useOn(
            'click',
            $(() => {})
          );
          useVisibleTask$(() => {});
          const data = useComputed$(() => waiting.load());
          const value = data.value;
          return <p>{value}</p>;
        })
      );
      const warnings = [...warn.mock.calls];
      warn.mockRestore();
      expect(warnings).toEqual([]);
    });

    it('WHEN the component goes away while it waits THEN it does not run again', async () => {
      const { click, finish } = await renderPage('component body');
      await click('#next');
      await click('#toggle');
      const { runs } = waiting;
      await finish();
      expect(waiting.runs).toBe(runs);
    });

    it('GIVEN a signal that the component reads only before the wait WHEN that signal changes after it THEN the component does not run again', async () => {
      const Reader = component$<{ id: SignalType<number>; before: SignalType<number> }>(
        ({ id, before }) => {
          const data = useComputed$(() => waiting.load());
          waiting.runs++;
          if (id.value === 1) {
            return <p>0</p>;
          }
          const extra = waiting.log.includes('loaded') ? 0 : before.value;
          const value = data.value + extra;
          return <p>{value}</p>;
        }
      );
      const Page = component$(() => {
        const id = useSignal(1);
        const before = useSignal(1);
        return (
          <main>
            <button id="next" onClick$={() => id.value++} />
            <button id="before" onClick$={() => before.value++} />
            <Reader id={id} before={before} />
          </main>
        );
      });
      const { document, container } = await render(<Page />, { debug });
      await trigger(document.body, '#next', 'click', undefined, { waitForIdle: false });
      await delay(10);
      waiting.log.push('loaded');
      waiting.finish();
      await delay(10);
      await waitForDrain(container);
      expect(document.querySelector('p')!.textContent).toBe('7');
      const { runs } = waiting;
      await trigger(document.body, '#before', 'click');
      expect(waiting.runs).toBe(runs);
    });

    describe('WHEN its parent changes a prop that it has not read yet, while it waits', () => {
      const Sibling = component$<{ label: string }>((props) => <b>{props.label}</b>);
      const changePropDuringWait = async (
        Child: ComponentType<{ id: SignalType<number>; label: string }>,
        { hasSibling = false } = {}
      ) => {
        const Parent = component$(() => {
          const id = useSignal(1);
          const label = useSignal('old');
          const current = label.value;
          return (
            <main>
              <button id="next" onClick$={() => id.value++} />
              <button id="label" onClick$={() => (label.value = 'new')} />
              {hasSibling && <Sibling label={current} />}
              <Child id={id} label={current} />
            </main>
          );
        });
        const { document, container } = await render(<Parent />, { debug });
        await trigger(document.body, 'p', 'qvisible');
        await trigger(document.body, '#next', 'click', undefined, { waitForIdle: false });
        await delay(10);
        await trigger(document.body, '#label', 'click', undefined, { waitForIdle: false });
        await delay(10);
        waiting.finish();
        await delay(10);
        return { document, container };
      };

      it('THEN the value and the new prop render', async () => {
        const { document, container } = await changePropDuringWait(
          component$(({ id, label }) => {
            const data = useComputed$(() => waiting.load());
            const text = id.value > 1 ? `${data.value} ${label}` : 'nothing';
            return <p>{text}</p>;
          })
        );
        await waitForDrain(container);
        expect(document.querySelector('p')!.textContent).toBe('7 new');
      });

      it('GIVEN a sibling with the same prop, and only a `useTask$` that tracks it WHEN the wait ends THEN the value renders', async () => {
        const { document, container } = await changePropDuringWait(
          component$((props) => {
            useTask$(({ track }) => {
              waiting.log.push(track(() => props.label));
            });
            const data = useComputed$(() => waiting.load());
            const text = props.id.value > 1 ? `${data.value}` : 'nothing';
            return <p>{text}</p>;
          }),
          { hasSibling: true }
        );
        expect(document.querySelector('p')!.textContent).toBe('7');
        expect(document.querySelector('b')!.textContent).toBe('new');
        expect(waiting.log).toEqual(['old', 'new']);
        await waitForDrain(container);
      });

      it('GIVEN content with `onQVisible$` that shows after the wait THEN qwikloader is told to look for it', async () => {
        const { document, container } = await changePropDuringWait(
          component$(({ id, label }) => {
            const data = useComputed$(() => waiting.load());
            if (id.value === 1) {
              return <p>nothing</p>;
            }
            const text = `${data.value} ${label}`;
            return <section onQVisible$={() => {}}>{text}</section>;
          })
        );
        await waitForDrain(container);
        expect(document.querySelector('section')!.textContent).toBe('7 new');
        expect((document.defaultView as any)._qwikEv).toContain('e:qvisible');
      });

      it('GIVEN a `useVisibleTask$` that is due THEN it runs once', async () => {
        const { container } = await changePropDuringWait(
          component$(({ id, label }) => {
            useVisibleTask$(({ track }) => {
              waiting.log.push(`visible ${track(id)}`);
            });
            const data = useComputed$(() => waiting.load());
            const text = id.value > 1 ? `${data.value} ${label}` : 'nothing';
            return <p>{text}</p>;
          })
        );
        await waitForDrain(container);
        expect(waiting.log).toEqual(['visible 1', 'visible 2']);
      });

      it('GIVEN a `useTask$` with `deferUpdates: false` that still runs THEN the render ends after it', async () => {
        const { container } = await changePropDuringWait(
          component$(({ id, label }) => {
            useTask$(
              async ({ track }) => {
                if (track(id) > 1) {
                  await new Promise<void>((resolve) => (waiting.finishTask = resolve));
                  waiting.log.push('task');
                }
              },
              { deferUpdates: false }
            );
            const data = useComputed$(() => waiting.load());
            const text = id.value > 1 ? `${data.value} ${label}` : 'nothing';
            return <p>{text}</p>;
          })
        );
        const rendered = waitForDrain(container).then(() => waiting.log.push('rendered'));
        await delay(10);
        waiting.finishTask();
        await rendered;
        expect(waiting.log).toEqual(['task', 'rendered']);
      });
    });
  });

  describe('GIVEN a component that reads only the `error` of an async `useComputed$`', () => {
    it('WHEN a signal behind another `useComputed$` makes it fail THEN the error renders', async () => {
      const Page = component$(() => {
        const id = useSignal(1);
        const isMissing = useComputed$(() => id.value > 1);
        const user = useComputed$(async () => {
          if (isMissing.value) {
            throw new Error('missing');
          }
        });
        return (
          <main>
            <button onClick$={() => id.value++} />
            <p>{user.error?.message}</p>
          </main>
        );
      });
      const { document, container } = await render(<Page />, { debug });
      expect(document.querySelector('p')!.textContent).toBe('');
      await trigger(document.body, 'button', 'click');
      await waitForDrain(container);
      expect(document.querySelector('p')!.textContent).toBe('missing');
    });

    it('WHEN the component goes away THEN the `useComputed$` keeps no subscriber', async () => {
      const Status = component$<{ user: ComputedSignal<number> }>(({ user }) => {
        const status = user.error ? 'failed' : 'loaded';
        return <p>{status}</p>;
      });
      const Page = component$(() => {
        const show = useSignal(true);
        const user = useComputed$(async () => 7);
        return (
          <main>
            <button
              onClick$={() => {
                waiting.user = user as ComputedSignalImpl<number>;
                show.value = false;
              }}
            />
            {show.value && <Status user={user} />}
          </main>
        );
      });
      const { document } = await render(<Page />, { debug });
      expect(document.querySelector('p')!.textContent).toBe('loaded');
      await trigger(document.body, 'button', 'click');
      expect(document.querySelector('main')!.textContent).toBe('');
      expect(waiting.user!.$errorEffects$?.size ?? 0).toBe(0);
    });
  });
});

describe('an async computed while a computed it reads is being preloaded', () => {
  it('runs its function once: results reading query logs fetch once', async () => {
    (globalThis as any).log = [];
    const Search = component$(() => {
      const filter = useSignal('a');
      const query = useComputed$(() => 'q=' + filter.value);
      const results = useComputed$(
        async () => {
          (globalThis as any).log.push('fetch');
          return query.value.length;
        },
        { clientOnly: true, initial: 0 }
      );
      return <div id="results">{results.value}</div>;
    });
    const { container, document } = await ssrRenderToDom(<Search />, { debug });
    const queryCode = holdCodeOf((symbol) => symbol.includes('_query_useComputed_'));
    try {
      void trigger(container.element, null, 'd:qidle');
      await delay(20);
      queryCode.release();
      await vi.waitFor(() => expect(document.getElementById('results')!.textContent).toBe('3'));
      expect((globalThis as any).log).toEqual(['fetch']);
    } finally {
      queryCode.restore();
      (globalThis as any).log = undefined;
    }
  });
});

describe('a handler whose props a parent render points at a computed being preloaded', () => {
  it('waits for that computed and runs once: Row switched from cart to wishlist logs wishlist.count once', async () => {
    (globalThis as any).log = [];
    (globalThis as any).rowRenders = 0;
    type Item = { label: string; count: { value: number } };
    const Row = component$((props: { item: Item }) => {
      (globalThis as any).rowRenders++;
      return (
        <button
          id="row"
          onClick$={() => {
            (globalThis as any).log.push('click');
            (globalThis as any).log.push(props.item.count.value);
          }}
        >
          {props.item.label}
        </button>
      );
    });
    const Lists = component$(() => {
      const mode = useSignal('cart');
      const size = useSignal(1);
      const cartCount = useComputed$(() => size.value * 10, { serializationStrategy: 'never' });
      const wishlistCount = useComputed$(() => size.value * 100, {
        serializationStrategy: 'never',
      });
      const cart = useStore({ label: 'cart', count: cartCount });
      const wishlist = useStore({ label: 'wishlist', count: wishlistCount });
      const item = mode.value === 'cart' ? cart : wishlist;
      return (
        <>
          <Row item={item} />
          <button id="switch" onClick$={() => (mode.value = 'wishlist')}>
            Switch
          </button>
        </>
      );
    });
    const { document } = await ssrRenderToDom(<Lists />, { debug });
    const wishlistCountCode = holdCodeOf((symbol) =>
      symbol.includes('_wishlistCount_useComputed_')
    );
    try {
      const container = _getDomContainer(document.body) as any;
      for (let id = 0; id < container.$stateData$.length; id++) {
        container.$getObjectById$(id);
      }
      await delay(20);
      await trigger(document.body, '#row', 'click');
      expect((globalThis as any).log).toEqual(['click', 10]);
      expect(loadingHolder.inFlight).toBe(1);
      const rowRendersBeforeTheSwitch = (globalThis as any).rowRenders;

      await trigger(document.body, '#switch', 'click');
      expect(document.querySelector('#row')!.textContent).toBe('wishlist');
      expect((globalThis as any).rowRenders).toBe(rowRendersBeforeTheSwitch);

      const clickOnTheWishlistRow = trigger(document.body, '#row', 'click');
      await delay(20);
      expect((globalThis as any).log).toEqual(['click', 10]);
      wishlistCountCode.release();
      await clickOnTheWishlistRow;
      await delay(20);
      expect((globalThis as any).log).toEqual(['click', 10, 'click', 100]);
    } finally {
      wishlistCountCode.restore();
      (globalThis as any).log = undefined;
      (globalThis as any).rowRenders = undefined;
    }
  });

  it('waits for a computed reached through a constant prop: <Row item={cart} /> replaced by <Row item={wishlist} /> under the same key logs wishlist.count once', async () => {
    (globalThis as any).log = [];
    type Item = { label: string; count: { value: number } };
    const Row = component$((props: { item: Item }) => (
      <button
        id="row"
        onClick$={() => {
          (globalThis as any).log.push('click');
          (globalThis as any).log.push(props.item.count.value);
        }}
      >
        {props.item.label}
      </button>
    ));
    const Lists = component$(() => {
      const mode = useSignal('cart');
      const size = useSignal(1);
      const cartCount = useComputed$(() => size.value * 10, { serializationStrategy: 'never' });
      const wishlistCount = useComputed$(() => size.value * 100, {
        serializationStrategy: 'never',
      });
      const cart = useStore({ label: 'cart', count: cartCount });
      const wishlist = useStore({ label: 'wishlist', count: wishlistCount });
      return (
        <>
          {mode.value === 'cart' ? (
            <Row key="row" item={cart} />
          ) : (
            <Row key="row" item={wishlist} />
          )}
          <button id="switch" onClick$={() => (mode.value = 'wishlist')}>
            Switch
          </button>
        </>
      );
    });
    const { document } = await ssrRenderToDom(<Lists />, { debug });
    const wishlistCountCode = holdCodeOf((symbol) =>
      symbol.includes('_wishlistCount_useComputed_')
    );
    try {
      const container = _getDomContainer(document.body) as any;
      for (let id = 0; id < container.$stateData$.length; id++) {
        container.$getObjectById$(id);
      }
      await delay(20);
      await trigger(document.body, '#row', 'click');
      expect((globalThis as any).log).toEqual(['click', 10]);
      expect(loadingHolder.inFlight).toBe(1);

      await trigger(document.body, '#switch', 'click');
      expect(document.querySelector('#row')!.textContent).toBe('wishlist');

      const clickOnTheWishlistRow = trigger(document.body, '#row', 'click');
      await delay(20);
      expect((globalThis as any).log).toEqual(['click', 10]);
      wishlistCountCode.release();
      await clickOnTheWishlistRow;
      await delay(20);
      expect((globalThis as any).log).toEqual(['click', 10, 'click', 100]);
    } finally {
      wishlistCountCode.restore();
      (globalThis as any).log = undefined;
    }
  });
});

describe('getLocale() during SSR', () => {
  const renderText = async (Cmp: ComponentType) => {
    const { html } = await renderToString(<Cmp />, {
      containerTagName: 'div',
      qwikLoader: 'never',
      locale: 'fr',
    });
    return html.replace(/<!--[^>]*-->|<[^>]+>/g, '');
  };

  it('returns the request locale in useComputed$', async () => {
    const Cmp = component$(() => {
      const locale = useComputed$(() => getLocale('none'));
      return <p>computed: {locale.value}</p>;
    });
    expect(await renderText(Cmp)).toContain('computed: fr');
  });

  it('returns the request locale in useSerializer$', async () => {
    const Cmp = component$(() => {
      const locale = useSerializer$(() => ({ deserialize: () => getLocale('none') }));
      return <p>serializer: {locale.value}</p>;
    });
    expect(await renderText(Cmp)).toContain('serializer: fr');
  });

  it('returns the request locale in a track function', async () => {
    const Cmp = component$(() => {
      const locale = useSignal('');
      useTask$(({ track }) => {
        locale.value = track(() => getLocale('none'));
      });
      return <p>track: {locale.value}</p>;
    });
    expect(await renderText(Cmp)).toContain('track: fr');
  });
});
