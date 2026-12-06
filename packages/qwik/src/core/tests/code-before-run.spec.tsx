import {
  component$,
  createComputed$,
  Pending,
  Show,
  createComputedQrl,
  createContextId,
  useContext,
  useContextProvider,
  useComputed$,
  useComputedQrl,
  useConstant,
  useSignal,
  useStore,
  type ReadonlySignal,
} from '@qwik.dev/core';
import { ssrRenderToDom, trigger } from '@qwik.dev/core/testing';
import { holdCodeOf } from './held-code';
import { qrl } from '../shared/qrl/qrl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { delay } from '../shared/utils/promises';
import { pathToFileURL } from 'node:url';
import type { PreloaderGlobal } from '../preloader/bridge';
import { SERIALIZABLE_STATE } from '../shared/component.public';

const log = () => (globalThis as any).log as unknown[];

/** A QRL made in the browser whose code arrives on `release`. */
const heldQrl = <T,>(symbol: string, fn: () => T) => {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  return { qrl: qrl(() => released.then(() => ({ [symbol]: fn })), symbol) as any, release };
};

const doubled = heldQrl('s_doubled', () => 8);
const fromProps = heldQrl('s_fromProps', () => 7);
const renderTotal = heldQrl('s_renderTotal', () => 10);
const sharedTotal = heldQrl('s_sharedTotal', () => 20);
const inlineDoubled = heldQrl('s_inlineDoubled', () => 6);
const showTotal = heldQrl('s_showTotal', () => 5);
const fallbackTotal = heldQrl('s_fallbackTotal', () => 4);

let heldCode: ReturnType<typeof holdCodeOf> | null = null;

/** Holds the code of the symbols holding `name` for `ms`. */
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
  delete (globalThis as PreloaderGlobal).qChunkInGraph;
  heldCode?.restore();
  heldCode = null;
  consoleError.mockRestore();
  vi.unstubAllGlobals();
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

    it('runs each of two events once, in order: two quick clicks log 1 then 2', async () => {
      const Counter = component$(() => {
        const count = useSignal(0);
        const double = useComputed$(() => count.value * 2);
        return (
          <button
            onClick$={() => {
              count.value++;
              log().push(count.value);
              void double.value;
            }}
          >
            +
          </button>
        );
      });
      const { document } = await ssrRenderToDom(<Counter />);
      slowCode('useComputed');

      const first = trigger(document.body, 'button', 'click');
      const second = trigger(document.body, 'button', 'click');
      await Promise.all([first, second]);

      expect(log()).toEqual([1, 2]);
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
});

describe('state the browser made or changed', () => {
  describe('the search after a render', () => {
    it("loads a restored computed the parent's render now points props at: Row switched from cart to wishlist logs 'wishlist 3' once", async () => {
      const Row = component$((props: { list: { name: string; count: ReadonlySignal<number> } }) => (
        <button
          id="row"
          onClick$={() => {
            log().push('click');
            log().push(`${props.list.name} ${props.list.count.value}`);
          }}
        >
          row
        </button>
      ));
      const App = component$(() => {
        const n = useSignal(1);
        const isWishlist = useSignal(false);
        const cart = useStore({ name: 'cart', count: useComputed$(() => n.value) });
        const wishlist = useStore({ name: 'wishlist', count: useComputed$(() => n.value + 2) });
        return (
          <>
            <button id="switch" onClick$={() => (isWishlist.value = true)}>
              switch
            </button>
            <Row list={isWishlist.value ? wishlist : cart} />
          </>
        );
      });
      const { document } = await ssrRenderToDom(<App />);
      slowCode('useComputed');

      await trigger(document.body, '#switch', 'click');
      await trigger(document.body, '#row', 'click');

      expect(log()).toEqual(['click', 'wishlist 3']);
    });

    it("loads what a first render got from useContext: the handler of Late's child reading the context's total logs once", async () => {
      const Ctx = createContextId<{ total: ReadonlySignal<number> }>('late-total');
      const Reader = component$((props: { total: ReadonlySignal<number> }) => (
        <button
          id="read"
          onClick$={() => {
            log().push('click');
            log().push(props.total.value);
          }}
        >
          read
        </button>
      ));
      const Late = component$(() => {
        const ctx = useContext(Ctx);
        return <Reader total={ctx.total} />;
      });
      const App = component$(() => {
        const n = useSignal(1);
        const isShown = useSignal(false);
        useContextProvider(Ctx, { total: useComputed$(() => n.value * 3) });
        return (
          <>
            <button id="show" onClick$={() => (isShown.value = true)}>
              show
            </button>
            {isShown.value && <Late />}
          </>
        );
      });
      const { document } = await ssrRenderToDom(<App />);
      slowCode('useComputed');

      await trigger(document.body, '#show', 'click');
      await trigger(document.body, '#read', 'click');

      expect(log()).toEqual(['click', 3]);
    });

    it('loads a computed the render made outside a hook: a handler reading data.doubled.value logs once', async () => {
      const Child = component$(() => {
        const data = { doubled: createComputedQrl<number>(doubled.qrl) };
        return (
          <button
            id="child"
            onClick$={() => {
              log().push('click');
              log().push(data.doubled.value);
            }}
          >
            child
          </button>
        );
      });
      const App = component$(() => {
        const isShown = useSignal(false);
        return (
          <>
            <button id="show" onClick$={() => (isShown.value = true)}>
              show
            </button>
            {isShown.value && <Child />}
          </>
        );
      });
      const { document } = await ssrRenderToDom(<App />);

      const showing = trigger(document.body, '#show', 'click');
      await delay(10);
      doubled.release();
      await showing;
      await trigger(document.body, '#child', 'click');

      expect(log()).toEqual(['click', 8]);
    });

    it('loads a computed a render gets from props before it runs: Child reading the total a handler made renders once', async () => {
      const Child = component$((props: { total: ReadonlySignal<number> }) => {
        log().push('render');
        const isBig = props.total.value > 100;
        return <p>{isBig ? 'big' : 'small'}</p>;
      });
      const App = component$(() => {
        const made = useSignal<ReadonlySignal<number> | null>(null);
        return (
          <>
            <button id="make" onClick$={() => (made.value = createComputedQrl(fromProps.qrl))}>
              make
            </button>
            {made.value && <Child total={made.value} />}
          </>
        );
      });
      const { document } = await ssrRenderToDom(<App />);

      const making = trigger(document.body, '#make', 'click');
      await delay(10);
      fromProps.release();
      await making;

      expect(log()).toEqual(['render']);
    });

    it('runs a render reading a computed with no code once: Total renders once, its handler logs once', async () => {
      const Total = component$(() => {
        const value = useComputedQrl<number>(renderTotal.qrl);
        log().push('render');
        if (value.value > 100) {
          return <p>big</p>;
        }
        return (
          <button
            id="total"
            onClick$={() => {
              log().push('click');
              log().push(value.value);
            }}
          >
            total
          </button>
        );
      });
      const App = component$(() => {
        const isShown = useSignal(false);
        return (
          <>
            <button id="show" onClick$={() => (isShown.value = true)}>
              show
            </button>
            {isShown.value && <Total />}
          </>
        );
      });
      const { document, container } = await ssrRenderToDom(<App />);
      container.element.setAttribute('q:base', pathToFileURL(__dirname + '/').href);
      const totalRender = (Total as any)[SERIALIZABLE_STATE][0].getHash();
      (globalThis as PreloaderGlobal).qChunkInGraph = (name) =>
        name === totalRender
          ? { kind: 0, qrlChunks: ['total-render.js'] }
          : name === 'total-render.js'
            ? { kind: 3, qrlChunks: ['render-logic-chunk.ts'] }
            : name === 'render-logic-chunk.ts'
              ? { kind: 2, qrlChunks: [] }
              : null;

      await trigger(document.body, '#show', 'click');
      await trigger(document.body, '#total', 'click');

      expect(log()).toEqual(['render', 'click', 10]);
    });

    it("resolves a render's computed only from code its own container imported: Total reads 20 after another container imported s_sharedTotal", async () => {
      const Total = component$(() => {
        const value = useComputedQrl<number>(sharedTotal.qrl);
        if (value.value > 100) {
          return <p>big</p>;
        }
        return (
          <button id="total" onClick$={() => log().push(value.value)}>
            total
          </button>
        );
      });
      const App = component$(() => {
        const isShown = useSignal(false);
        return (
          <>
            <button id="show" onClick$={() => (isShown.value = true)}>
              show
            </button>
            {isShown.value && <Total />}
          </>
        );
      });
      const Seeder = component$(() => <p>seeded</p>);
      const OtherApp = component$(() => {
        const isShown = useSignal(false);
        return (
          <>
            <button id="seed" onClick$={() => (isShown.value = true)}>
              seed
            </button>
            {isShown.value && <Seeder />}
          </>
        );
      });
      const other = await ssrRenderToDom(<OtherApp />);
      other.container.element.setAttribute('q:base', pathToFileURL(__dirname + '/').href);
      const seederRender = (Seeder as any)[SERIALIZABLE_STATE][0].getHash();
      (globalThis as PreloaderGlobal).qChunkInGraph = (name) =>
        name === seederRender
          ? { kind: 0, qrlChunks: ['seeder-render.js'] }
          : name === 'seeder-render.js'
            ? { kind: 3, qrlChunks: ['other-app-chunk.ts'] }
            : name === 'other-app-chunk.ts'
              ? { kind: 2, qrlChunks: [] }
              : null;
      await trigger(other.document.body, '#seed', 'click');
      const { document } = await ssrRenderToDom(<App />);

      const showing = trigger(document.body, '#show', 'click');
      await delay(10);
      sharedTotal.release();
      await showing;
      await trigger(document.body, '#total', 'click');

      expect(log()).toEqual([20]);
    });
  });
});

const Inline = () => {
  const data = { doubled: createComputedQrl<number>(inlineDoubled.qrl) };
  return (
    <button
      id="inline"
      onClick$={() => {
        log().push('click');
        log().push(data.doubled.value);
      }}
    >
      inline
    </button>
  );
};

describe('inline components, Show and Pending', () => {
  it('loads a computed an inline component made: a handler reading data.doubled.value logs once', async () => {
    const InlineApp = component$(() => {
      const isShown = useSignal(false);
      return (
        <>
          <button id="show" onClick$={() => (isShown.value = true)}>
            show
          </button>
          {isShown.value && <Inline />}
        </>
      );
    });
    const { document } = await ssrRenderToDom(<InlineApp />);

    const showing = trigger(document.body, '#show', 'click');
    await delay(10);
    inlineDoubled.release();
    await showing;
    await trigger(document.body, '#inline', 'click');

    expect(log()).toEqual(['click', 6]);
  });

  it('loads what a Show condition reads before it runs: when$ reading a restored computed logs once per change', async () => {
    const ShowApp = component$(() => {
      const n = useSignal(1);
      const sum = useComputed$(() => n.value * 7);
      return (
        <>
          <button id="inc" onClick$={() => n.value++}>
            +
          </button>
          <div>
            <Show
              when$={() => {
                (globalThis as any).log.push('when');
                return sum.value > 0;
              }}
              then$={() => <p>positive</p>}
            />
          </div>
        </>
      );
    });
    const { document } = await ssrRenderToDom(<ShowApp />);
    (globalThis as any).log = [];
    slowCode('useComputed');

    await trigger(document.body, '#inc', 'click');
    await delay(40);

    expect(log()).toEqual(['when']);
  });

  it('loads what a Show condition reads in a Show the browser mounted: when$ reading a computed its parent made logs once', async () => {
    const ShowPanel = component$(() => {
      const data = { total: createComputedQrl<number>(showTotal.qrl) };
      return (
        <Show
          when$={() => {
            (globalThis as any).log.push('when');
            return data.total.value > 0;
          }}
          then$={() => <p id="positive">positive</p>}
        />
      );
    });
    const MountedShowApp = component$(() => {
      const isShown = useSignal(false);
      return (
        <>
          <button id="show" onClick$={() => (isShown.value = true)}>
            show
          </button>
          {isShown.value && <ShowPanel />}
        </>
      );
    });
    const { document } = await ssrRenderToDom(<MountedShowApp />);

    const showing = trigger(document.body, '#show', 'click');
    await delay(10);
    showTotal.release();
    await showing;
    await delay(10);

    expect(log()).toEqual(['when']);
    expect(document.querySelector('#positive')).toBeTruthy();
  });

  it('loads what a Pending fallback reads before it runs: fallback$ reading a computed its parent made logs once', async () => {
    const PendingPanel = component$(() => {
      const data = { total: createComputedQrl<number>(fallbackTotal.qrl) };
      return (
        <Pending
          fallback$={() => {
            (globalThis as any).log.push('fallback');
            return <span>{data.total.value}</span>;
          }}
        >
          <p id="content">content</p>
        </Pending>
      );
    });
    const PendingApp = component$(() => {
      const isShown = useSignal(false);
      return (
        <>
          <button id="show" onClick$={() => (isShown.value = true)}>
            show
          </button>
          {isShown.value && <PendingPanel />}
        </>
      );
    });
    const { document } = await ssrRenderToDom(<PendingApp />);

    const showing = trigger(document.body, '#show', 'click');
    await delay(10);
    fallbackTotal.release();
    await showing;
    await delay(10);

    expect(log()).toEqual(['fallback']);
    expect(document.querySelector('#content')).toBeTruthy();
  });
});
