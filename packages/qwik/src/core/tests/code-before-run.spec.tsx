import {
  component$,
  createComputed$,
  useComputed$,
  useConstant,
  useSignal,
  useStore,
  useVisibleTask$,
  type ReadonlySignal,
} from '@qwik.dev/core';
import { ssrRenderToDom, trigger } from '@qwik.dev/core/testing';
import { holdCodeOf } from './held-code';
import { VNodeFlags } from '../client/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { delay } from '../shared/utils/promises';

const log = () => (globalThis as any).log as unknown[];

let heldCode: ReturnType<typeof holdCodeOf> | null = null;

const slowCode = (name: string, ms = 20) => {
  heldCode = holdCodeOf((symbol) => symbol.includes(name));
  setTimeout(heldCode.release, ms);
};

const failingCode = (name: string) => {
  heldCode = holdCodeOf(
    (symbol) => symbol.includes(name),
    new TypeError('Failed to fetch dynamically imported module: /q-c.js')
  );
};

const clickAsQwikLoader = (button: Element) => {
  const [, symbol, captures] = button.getAttribute('q-e:click')!.split('#');
  const handler = (globalThis as any).__qrl_back_channel__.get(symbol);
  return handler.apply(captures, [new Event('click'), button]) as Promise<unknown> | undefined;
};

let qErrors: unknown[] = [];
let consoleError: ReturnType<typeof vi.spyOn>;

const listenForQErrors = (document: Document) => {
  document.addEventListener('qerror', (event) => qErrors.push((event as CustomEvent).detail));
  vi.stubGlobal('CustomEvent', document.createEvent('CustomEvent').constructor);
};

beforeEach(() => {
  (globalThis as any).log = [];
  qErrors = [];
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  heldCode?.restore();
  heldCode = null;
  consoleError.mockRestore();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('server-written state', () => {
  describe('the wait before a handler', () => {
    it("waits for a computed the event's props restore: props.store.deep.total.value logs once", async () => {
      const Child = component$((props: { store: { deep: { total: ReadonlySignal<number> } } }) => (
        <button
          onClick$={() => {
            log().push('click');
            log().push(props.store.deep.total.value);
          }}
        >
          read
        </button>
      ));
      const App = component$(() => {
        const count = useSignal(3);
        const total = useComputed$(() => count.value * 2);
        const store = useStore({ deep: { total } });
        return <Child store={store} />;
      });
      const { document } = await ssrRenderToDom(<App />);
      slowCode('useComputed');

      await trigger(document.body, 'button', 'click');

      expect(log()).toEqual(['click', 6]);
    });

    it("waits for a computed the event's list item restores: a handler on row 2 reading row.total.value logs once", async () => {
      const List = component$(() => {
        const rows = useConstant(() =>
          [1, 2, 3].map((n) => ({ n, total: createComputed$(() => n * 10) }))
        );
        return (
          <ul>
            {rows.map((row) => (
              <li key={row.n}>
                <button
                  id={'row' + row.n}
                  onClick$={() => {
                    log().push('click');
                    log().push(row.total.value);
                  }}
                >
                  {row.n}
                </button>
              </li>
            ))}
          </ul>
        );
      });
      const { document } = await ssrRenderToDom(<List />);
      slowCode('createComputed');

      await trigger(document.body, '#row2', 'click');

      expect(log()).toEqual(['click', 20]);
    });

    it('runs two handlers that read one computed in click order: clicks on a then b, made while the computed loads, log a 2 b 2', async () => {
      const Pair = component$(() => {
        const count = useSignal(1);
        const double = useComputed$(() => count.value * 2);
        return (
          <>
            <button
              id="a"
              onClick$={() => {
                log().push('a');
                log().push(double.value);
              }}
            >
              a
            </button>
            <button
              id="b"
              onClick$={() => {
                log().push('b');
                log().push(double.value);
              }}
            >
              b
            </button>
          </>
        );
      });
      const { document } = await ssrRenderToDom(<Pair />);
      heldCode = holdCodeOf((symbol) => symbol.includes('useComputed'));

      const a = clickAsQwikLoader(document.querySelector('#a')!);
      const b = clickAsQwikLoader(document.querySelector('#b')!);
      await delay(10);
      heldCode.release();
      await Promise.all([a, b]);

      expect(log()).toEqual(['a', 2, 'b', 2]);
    });

    it('runs a click made while another waits for the same code once: two clicks on Counter while double loads log click 4 click 6', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const double = useComputed$(() => count.value * 2);
        return (
          <button
            onClick$={() => {
              log().push('click');
              count.value++;
              log().push(double.value);
            }}
          >
            +
          </button>
        );
      });
      const { document } = await ssrRenderToDom(<Counter />);
      heldCode = holdCodeOf((symbol) => symbol.includes('useComputed'));
      const button = document.querySelector('button')!;

      const first = clickAsQwikLoader(button);
      const second = clickAsQwikLoader(button);
      await delay(10);
      heldCode.release();
      await Promise.all([first, second]);

      expect(log()).toEqual(['click', 4, 'click', 6]);
    });

    it('runs a task that starts while a click waits for the same code once: the task reading double logs once', async () => {
      const Panel = component$(() => {
        const count = useSignal(1);
        const double = useComputed$(() => count.value * 2);
        useVisibleTask$(() => {
          log().push('task');
          log().push(double.value);
        });
        return (
          <div id="panel">
            <button
              onClick$={() => {
                log().push('click');
                log().push(double.value);
              }}
            >
              read
            </button>
          </div>
        );
      });
      const { document } = await ssrRenderToDom(<Panel />);
      heldCode = holdCodeOf((symbol) => symbol.includes('useComputed'));

      const clicking = clickAsQwikLoader(document.querySelector('button')!);
      const taskRunning = trigger(document.body, '#panel', 'qvisible');
      await delay(10);
      heldCode.release();
      await Promise.all([clicking, taskRunning]);

      expect(log()).toEqual(['click', 2, 'task', 2]);
    });

    it("runs in the click's own task when its logic is loaded: a second click logs before any await", async () => {
      const Counter = component$(() => {
        const count = useSignal(0);
        const double = useComputed$(() => count.value * 2);
        return (
          <button
            onClick$={() => {
              log().push('click');
              void double.value;
            }}
          >
            +
          </button>
        );
      });
      const { document } = await ssrRenderToDom(<Counter />);
      slowCode('useComputed');
      await trigger(document.body, 'button', 'click');

      const second = trigger(document.body, 'button', 'click');
      log().push('dispatched');
      await second;

      expect(log()).toEqual(['click', 'click', 'dispatched']);
    });
  });

  describe('failed loads', () => {
    it('reports a failed chunk the handler reads once: 1 qerror and 1 logged error', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const double = useComputed$(() => count.value * 2);
        return (
          <button
            onClick$={() => {
              count.value++;
              log().push(double.value);
            }}
          >
            +
          </button>
        );
      });
      const { document } = await ssrRenderToDom(<Counter />);
      listenForQErrors(document);
      failingCode('useComputed');

      await trigger(document.body, 'button', 'click');
      await delay(10);

      expect(log()).toEqual([]);
      expect(qErrors).toHaveLength(1);
      expect(consoleError).toHaveBeenCalledTimes(1);
    });

    it("runs the handler when logic it doesn't read fails to load: the handler logs, no qerror", async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const unused = useComputed$(() => count.value * 2);
        const store = useStore({ unused });
        return (
          <button
            onClick$={() => {
              log().push('ran');
              if (log().length > 5) {
                log().push(store.unused.value);
              }
            }}
          >
            +
          </button>
        );
      });
      const { document } = await ssrRenderToDom(<Counter />);
      listenForQErrors(document);
      failingCode('useComputed');

      await trigger(document.body, 'button', 'click');
      await delay(10);

      expect(log()).toEqual(['ran']);
      expect(qErrors).toEqual([]);
    });
  });

  describe('stalled loads', () => {
    it('reports no stalled wait for a click whose element was removed: the button is deleted while its computed loads, 10 s pass, no qerror fires', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const double = useComputed$(() => count.value * 2);
        return <button onClick$={() => log().push(double.value)}>+</button>;
      });
      const { document, container } = await ssrRenderToDom(<Counter />);
      listenForQErrors(document);
      heldCode = holdCodeOf((symbol) => symbol.includes('useComputed'));
      vi.useFakeTimers();
      const button = document.querySelector('button')!;

      const clicking = clickAsQwikLoader(button);
      container.vNodeLocate(button).flags |= VNodeFlags.Deleted;
      await vi.advanceTimersByTimeAsync(10_000);
      await clicking;

      expect(log()).toEqual([]);
      expect(qErrors).toEqual([]);
    });

    it('waits again for code an earlier click gave up on: a click made after the 10 s stall runs once, when the code arrives', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const double = useComputed$(() => count.value * 2);
        return (
          <button
            onClick$={() => {
              log().push('click');
              log().push(double.value);
            }}
          >
            read
          </button>
        );
      });
      const { document } = await ssrRenderToDom(<Counter />);
      listenForQErrors(document);
      heldCode = holdCodeOf((symbol) => symbol.includes('useComputed'));
      vi.useFakeTimers();
      const button = document.querySelector('button')!;

      void clickAsQwikLoader(button);
      await vi.advanceTimersByTimeAsync(10_000);
      const second = clickAsQwikLoader(button);
      await vi.advanceTimersByTimeAsync(1000);
      const logBeforeTheCode = log().slice();
      heldCode.release();
      await vi.advanceTimersByTimeAsync(0);
      await second;

      expect(qErrors).toHaveLength(1);
      expect(logBeforeTheCode).toEqual([]);
      expect(log()).toEqual(['click', 2]);
    });
  });
});
