import { describe, expect, it, onTestFinished } from 'vitest';
import {
  component$,
  createContextId,
  useAsync$,
  useContext,
  useContextProvider,
  useSerializer$,
  useSignal,
} from '@qwik.dev/core';
import { testRenderer } from '../test-utils';

const debug = false;

const { name, render } = testRenderer;

describe(`${name}: serializer signals`, () => {
  it('should do custom serialization', async () => {
    const Counter = () => {
      const myCount = useSerializer$({
        deserialize: (count = 0) => ({
          count,
        }),
        serialize: (data) => data.count,
        initial: 2,
      });
      const spy = useSignal(myCount.value.count);
      return (
        <button
          onClick$={() => {
            myCount.value.count++;
            spy.value = myCount.value.count;
          }}
        >
          {spy.value}
        </button>
      );
    };

    const { container, cleanup, qwikLoader } = await render(Counter, { debug });
    const button = container.querySelector('button')!;

    expect(button.textContent).toBe('2');
    await qwikLoader?.dispatch(button, 'click');
    expect(button.textContent).toBe('3');

    cleanup();
  });

  it('should update reactively', async () => {
    const Counter = () => {
      const sig = useSignal(1);
      const myCount = useSerializer$(() => ({
        deserialize: () => ({
          count: sig.value * 2,
        }),
        update: (current) => {
          current.count = sig.value * 2;
          return current;
        },
      }));
      return <button onClick$={() => sig.value++}>{myCount.value.count}</button>;
    };

    const { container, cleanup, qwikLoader } = await render(Counter, { debug });
    const button = container.querySelector('button')!;

    expect(button.textContent).toBe('2');
    await qwikLoader?.dispatch(button, 'click');
    expect(button.textContent).toBe('4');
    await qwikLoader?.dispatch(button, 'click');
    expect(button.textContent).toBe('6');

    cleanup();
  });

  it('should support custom serialize function', async () => {
    const Counter = () => {
      const count = useSerializer$({
        deserialize: (data: number = 0) => ({
          count: data,
        }),
        serialize: (obj) => obj.count,
      });
      return (
        <button
          onClick$={() => {
            count.value.count++;
            count.trigger();
          }}
        >
          {count.value.count}
        </button>
      );
    };

    const { container, cleanup, qwikLoader } = await render(Counter, { debug });
    const button = container.querySelector('button')!;

    expect(button.textContent).toBe('0');
    await qwikLoader?.dispatch(button, 'click');
    expect(button.textContent).toBe('1');
    await qwikLoader?.dispatch(button, 'click');
    expect(button.textContent).toBe('2');

    cleanup();
  });

  it('should recalculate value without update function', async () => {
    const Counter = () => {
      const count = useSerializer$({
        deserialize: (data: number = 0) => ({
          count: data,
        }),
        serialize: (obj) => obj.count,
      });
      return (
        <button
          onClick$={() => {
            count.value.count++;
            count.invalidate();
          }}
        >
          {count.value.count}
        </button>
      );
    };

    const { container, cleanup, qwikLoader } = await render(Counter, { debug });
    const button = container.querySelector('button')!;

    expect(button.textContent).toBe('0');
    await qwikLoader?.dispatch(button, 'click');
    expect(button.textContent).toBe('1');
    await qwikLoader?.dispatch(button, 'click');
    expect(button.textContent).toBe('2');

    cleanup();
  });

  it('should deserialize a Promise initial value as Date', async () => {
    const DateDisplay = () => {
      const dateStr = useAsync$(() => Promise.resolve('2025-01-15T12:00:00.000Z'));
      const date = useSerializer$(() => ({
        deserialize: (str: string) => new Date(str),
        serialize: (d) => d.toISOString(),
        initial: dateStr.value,
      }));
      return <span>{date.value.toISOString()}</span>;
    };

    const { container, cleanup, flush } = await render(DateDisplay, { debug });

    await flush();
    expect(container.querySelector('span')!.textContent).toBe('2025-01-15T12:00:00.000Z');

    cleanup();
  });

  it('should keep a provided serializer signal working after a context consumer is removed', async () => {
    const CountContext = createContextId<{ value: { count: number } }>('count');
    const Consumer = component$(() => {
      useContext(CountContext);
      return <p id="consumer">consumer</p>;
    });
    const Provider = component$(() => {
      const sig = useSignal(1);
      const visible = useSignal(true);
      const myCount = useSerializer$(() => ({
        deserialize: () => ({ count: sig.value * 2 }),
        update: (current) => {
          current.count = sig.value * 2;
          return current;
        },
      }));
      useContextProvider(CountContext, myCount);
      return (
        <>
          <button id="increment" onClick$={() => sig.value++}>
            increment
          </button>
          <button id="remove-consumer" onClick$={() => (visible.value = false)}>
            remove
          </button>
          <span id="count">{myCount.value.count}</span>
          {visible.value && <Consumer />}
        </>
      );
    });

    const { container, cleanup, qwikLoader } = await render(Provider, { debug });
    onTestFinished(cleanup);
    await qwikLoader?.dispatch(container.querySelector('#remove-consumer')!, 'click');
    expect(container.querySelector('#consumer')).toBeFalsy();
    await qwikLoader?.dispatch(container.querySelector('#increment')!, 'click');
    expect(container.querySelector('#count')?.textContent).toBe('4');
  });

  it('should not crash when used many times', async () => {
    const App = () => {
      const foo = useSignal(0);
      const custom = useSerializer$(() => ({
        initial: { bar: 'bar' },
        serialize: (c: { foo: number; bar: string }) => ({ foo: c.foo, bar: c.bar }),
        deserialize: (d) => ({ foo: foo.value, bar: d.bar }),
        update: (c) => {
          c.foo = foo.value;
          return c;
        },
      }));

      return (
        <button onClick$={() => foo.value++}>
          {foo.value} - {custom.value.foo} - {custom.value.bar}
        </button>
      );
    };

    const { container, cleanup, qwikLoader } = await render(App, { debug });
    const button = container.querySelector('button')!;

    expect(button.textContent).toBe('0 - 0 - bar');
    await qwikLoader?.dispatch(button, 'click');
    expect(button.textContent).toBe('1 - 1 - bar');
    await qwikLoader?.dispatch(button, 'click');
    expect(button.textContent).toBe('2 - 2 - bar');

    cleanup();
  });
});
