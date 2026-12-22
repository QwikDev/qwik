import {
  $,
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
  useSerializer$,
  useSignal,
  useStore,
  useTask$,
  useVisibleTask$,
  type QRL,
  type ReadonlySignal,
} from '@qwik.dev/core';
import { _fnSignal, _jsxSorted } from '@qwik.dev/core/internal';
import { domRender, ssrRenderToDom, trigger } from '@qwik.dev/core/testing';
import { holdCodeOf } from './held-code';
import { VNodeFlags } from '../client/types';
import { qrl } from '../shared/qrl/qrl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { delay } from '../shared/utils/promises';
import { pathToFileURL } from 'node:url';
import type { PreloaderGlobal } from '../preloader/bridge';
import { SERIALIZABLE_STATE } from '../shared/component.public';
import { TypeIds } from '../shared/serdes/constants';
import { computedsMadeBy, getPageState } from '../shared/serdes/page-state';

const log = () => (globalThis as any).log as unknown[];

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
const late = heldQrl('s_late', () => 8);
const neverLoads = heldQrl('s_neverLoads', () => 1);
const importThatFails = vi.fn((): Promise<Record<string, unknown>> => {
  if (importThatFails.mock.calls.length > 50) {
    return Promise.resolve({ s_fails: () => 1 });
  }
  return Promise.reject(new TypeError('Failed to fetch dynamically imported module: /q-f.js'));
});
const fails = qrl(importThatFails, 's_fails') as any;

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

type HeldRead = [
  what: string,
  hold: (total: ReadonlySignal<number>) => unknown,
  read: (held: any) => unknown,
];

const Item = component$((_props: { total?: unknown }) => <p>item</p>);

const passThrough = { deserialize: (data: any) => data, serialize: (data: any) => data };

const READS_BY_TYPE = {
  [TypeIds.Plain]: [],
  [TypeIds.RootRef]: [],
  [TypeIds.ForwardRef]: [],
  [TypeIds.Constant]: [],
  [TypeIds.Array]: [['a computed in an array', (total) => [total], (held) => held[0].value]],
  [TypeIds.Object]: [
    ['a computed in an object', (total) => ({ total }), (held) => held.total.value],
  ],
  [TypeIds.URL]: [],
  [TypeIds.Date]: [],
  [TypeIds.Regex]: [],
  [TypeIds.QRL]: [
    ['a computed a QRL captures', (computed) => $(() => computed.value), (held) => held()],
  ],
  [TypeIds.VNode]: [],
  [TypeIds.RefVNode]: [],
  [TypeIds.BigInt]: [],
  [TypeIds.URLSearchParams]: [],
  [TypeIds.ForwardRefs]: [],
  [TypeIds.TemporalDuration]: [],
  [TypeIds.TemporalInstant]: [],
  [TypeIds.TemporalPlainDate]: [],
  [TypeIds.TemporalPlainDateTime]: [],
  [TypeIds.TemporalPlainMonthDay]: [],
  [TypeIds.TemporalPlainTime]: [],
  [TypeIds.TemporalPlainYearMonth]: [],
  [TypeIds.TemporalZonedDateTime]: [],
  [TypeIds.Error]: [
    [
      'a computed on an error',
      (total) => Object.assign(new Error('failed'), { total }),
      (held) => held.total.value,
    ],
  ],
  [TypeIds.Promise]: [
    [
      'a computed a promise resolves to',
      (total) => Promise.resolve({ total }),
      async (held) => (await held).total.value,
    ],
  ],
  [TypeIds.Set]: [
    ['a computed in a Set', (total) => new Set([total]), (held) => [...held][0].value],
  ],
  [TypeIds.Map]: [
    [
      'a computed in a Map',
      (total) => new Map([['total', total]]),
      (held) => held.get('total').value,
    ],
  ],
  [TypeIds.Uint8Array]: [],
  [TypeIds.Task]: [],
  [TypeIds.Component]: [],
  [TypeIds.Signal]: [
    ['a computed in a signal', (total) => useSignal({ total }), (held) => held.value.total.value],
  ],
  [TypeIds.WrappedSignal]: [
    [
      'a computed through a wrapped signal',
      (total) => _fnSignal((p0: typeof total) => p0.value, [total], 'p0.value'),
      (held) => held.value,
    ],
  ],
  [TypeIds.ComputedSignal]: [
    [
      'a computed another computed made',
      () => {
        const maker = useComputed$(() => {
          const total = createComputed$(() => 2);
          return { made: total };
        });
        void maker.value;
        return maker;
      },
      (held) => held.value.made.value,
    ],
  ],
  [TypeIds.AsyncSignal]: [
    [
      'a computed an async signal made',
      () => {
        const maker = useComputed$(async () => {
          const total = createComputed$(() => 2);
          return { made: total };
        });
        void maker.value;
        return maker;
      },
      (held) => held.value.made.value,
    ],
  ],
  [TypeIds.SerializerSignal]: [
    [
      'a serializer signal',
      () => {
        const total = useSerializer$({ ...passThrough, initial: 2 });
        return total;
      },
      (held) => held.value,
    ],
    [
      'a computed in the data of a serializer signal',
      () => {
        const maker = useSerializer$(() => {
          const total = createComputed$(() => 2);
          return { ...passThrough, initial: { made: total } };
        });
        void maker.value;
        return maker;
      },
      (held) => held.value.made.value,
    ],
  ],
  [TypeIds.Store]: [
    ['a computed in a store', (total) => useStore({ total }), (held) => held.total.value],
    [
      'a computed deep in a store',
      (total) => useStore({ row: { total } }),
      (held) => held.row.total.value,
    ],
  ],
  [TypeIds.FormData]: [],
  [TypeIds.JSXNode]: [
    [
      'a computed in the const props of a JSX node',
      (total) => _jsxSorted(Item, null, { total }, null, 0, null),
      (held) => held.props.total.value,
    ],
    [
      'a computed in the var props of a JSX node',
      (total) => _jsxSorted(Item, { total }, null, null, 0, null),
      (held) => held.props.total.value,
    ],
    [
      'a computed in the children of a JSX node',
      (total) => <p>{total}</p>,
      (held) => held.children.value,
    ],
  ],
  [TypeIds.PropsProxy]: [
    [
      'a computed in const props',
      (total) => _jsxSorted(Item, null, { total }, null, 0, null).props,
      (held) => held.total.value,
    ],
    [
      'a computed in var props',
      (total) => _jsxSorted(Item, { total }, null, null, 0, null).props,
      (held) => held.total.value,
    ],
  ],
  [TypeIds.SubscriptionData]: [],
  [TypeIds.EffectSubscription]: [],
  [TypeIds.SubscriptionPatch]: [],
  [TypeIds.SubscriptionDataConstTrue]: [],
  [TypeIds.SubscriptionDataConstFalse]: [],
  [TypeIds.EffectSubscriptionNoData]: [],
} satisfies Record<TypeIds, HeldRead[]>;

const HELD_READS: HeldRead[] = Object.values(READS_BY_TYPE).flat();

const HeldContext = createContextId<{ held: unknown }>('held-by-type');

const HeldReaders = component$((props: { read: number }) => {
  const context = useContext(HeldContext);
  return (
    <>
      <button
        id="a"
        onClick$={async () => {
          log().push('a');
          log().push(await HELD_READS[props.read][2](context.held));
        }}
      >
        a
      </button>
      <button
        id="b"
        onClick$={async () => {
          log().push('b');
          log().push(await HELD_READS[props.read][2](context.held));
        }}
      >
        b
      </button>
    </>
  );
});

const HeldPage = component$((props: { read: number }) => {
  const count = useSignal(1);
  const total = useComputed$(() => count.value * 2);
  useContextProvider(HeldContext, { held: HELD_READS[props.read][1](total) });
  return <HeldReaders read={props.read} />;
});

const OWNED_SIGNALS: Record<string, () => { readonly value: unknown }> = {
  'a computed': () => useComputed$(() => 1),
  'an async signal': () => useComputed$(async () => 1),
  'a serializer signal': () => useSerializer$({ ...passThrough, initial: 1 }),
};

const unseen = () => (globalThis as any).unseen as { readonly value: number };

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

    it("reads nothing for a list item that is a string: a second click on the row of item '42' reads nothing from the page's state", async () => {
      const Tags = component$(() => {
        const tags = ['42'];
        return (
          <ul>
            {tags.map((tag) => (
              <li key={tag}>
                <button id={'tag' + tag} onClick$={() => log().push(tag)}>
                  {tag}
                </button>
              </li>
            ))}
          </ul>
        );
      });
      const { document, container } = await ssrRenderToDom(<Tags />);
      await trigger(document.body, '#tag42', 'click');
      const cursor = getPageState(container)!.$cursor$;
      const readText = vi.spyOn(cursor, '$rootString$');
      const openRoot = vi.spyOn(cursor, '$open$');

      await trigger(document.body, '#tag42', 'click');

      expect(log()).toEqual(['42', '42']);
      expect(readText).not.toHaveBeenCalled();
      expect(openRoot).not.toHaveBeenCalled();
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

    it('starts handlers in click order when their own chunks arrive out of order: clicks on a then b log a 2 b 2', async () => {
      const ButtonA = component$((props: { double: ReadonlySignal<number> }) => (
        <button
          id="a"
          onClick$={() => {
            log().push('a');
            log().push(props.double.value);
          }}
        >
          a
        </button>
      ));
      const ButtonB = component$((props: { double: ReadonlySignal<number> }) => (
        <button
          id="b"
          onClick$={() => {
            log().push('b');
            log().push(props.double.value);
          }}
        >
          b
        </button>
      ));
      const Keypad = component$(() => {
        const count = useSignal(1);
        const double = useComputed$(() => count.value * 2);
        return (
          <>
            <ButtonA double={double} />
            <ButtonB double={double} />
          </>
        );
      });
      const { document } = await ssrRenderToDom(<Keypad />);
      heldCode = holdCodeOf((symbol) => symbol.includes('useComputed'));
      const heldButtonA = holdCodeOf((symbol) => symbol.includes('ButtonA_component_button'));

      const a = clickAsQwikLoader(document.querySelector('#a')!);
      const b = clickAsQwikLoader(document.querySelector('#b')!);
      await delay(10);
      heldCode.release();
      await delay(10);
      heldButtonA.release();
      await Promise.all([a, b]);
      heldButtonA.restore();

      expect(log()).toEqual(['a', 2, 'b', 2]);
    });

    it("starts a click that reaches another handler's loading code after that handler: b, calling a's save, clicked after a while save loads, logs save b save", async () => {
      const SaveAgain = component$((props: { save: QRL<() => void> }) => (
        <button
          id="b"
          onClick$={async () => {
            log().push('b');
            await props.save();
          }}
        >
          save again
        </button>
      ));
      const SavePair = component$(() => {
        const count = useSignal(0);
        const save = $(() => {
          count.value++;
          log().push('save');
        });
        return (
          <>
            <button id="a" onClick$={save}>
              save
            </button>
            <SaveAgain save={save} />
          </>
        );
      });
      const { document } = await ssrRenderToDom(<SavePair />);
      heldCode = holdCodeOf((symbol) => symbol.includes('SavePair_component_save'));

      const a = clickAsQwikLoader(document.querySelector('#a')!);
      const b = clickAsQwikLoader(document.querySelector('#b')!);
      await delay(10);
      heldCode.release();
      await Promise.all([a, b]);

      expect(log()).toEqual(['save', 'b', 'save']);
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

    it("searches state whose code is loaded no more: a second click that runs a task in each of 20 rows reads nothing from the page's state", async () => {
      const Row = component$((props: { shared: { picked: number } }) => {
        useTask$(({ track }) => {
          track(() => props.shared.picked);
        });
        return <li>row</li>;
      });
      const List = component$(() => {
        const shared = useStore({ picked: 0 });
        return (
          <>
            <button onClick$={() => shared.picked++}>next</button>
            <ul>
              {Array.from({ length: 20 }, (_, id) => (
                <Row key={id} shared={shared} />
              ))}
            </ul>
          </>
        );
      });
      const { document, container } = await ssrRenderToDom(<List />);
      await trigger(document.body, 'button', 'click');
      const cursor = getPageState(container)!.$cursor$;
      const readText = vi.spyOn(cursor, '$rootString$');
      const openRoot = vi.spyOn(cursor, '$open$');

      await trigger(document.body, 'button', 'click');

      expect(readText).not.toHaveBeenCalled();
      expect(openRoot).not.toHaveBeenCalled();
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

    it("waits only for the computeds the click itself restores: a click on Counter runs at once while Theme's computed still loads", async () => {
      const Theme = component$(() => {
        const isDark = useSignal(false);
        const theme = useComputed$(() => (isDark.value ? 'dark' : 'light'));
        return (
          <button id="theme" onClick$={() => log().push(theme.value)}>
            theme
          </button>
        );
      });
      const Counter = component$(() => {
        const count = useSignal(1);
        const first = useComputed$(() => count.value * 2);
        const second = useComputed$(() => first.value * 2);
        return (
          <button
            id="count"
            onClick$={() => {
              log().push('click');
              log().push(second.value);
            }}
          >
            count
          </button>
        );
      });
      const { document } = await ssrRenderToDom(
        <>
          <Theme />
          <Counter />
        </>
      );
      heldCode = holdCodeOf((symbol) => symbol.includes('theme_useComputed'));
      vi.useFakeTimers();

      const themeClicking = clickAsQwikLoader(document.querySelector('#theme')!);
      await vi.advanceTimersByTimeAsync(10);
      void clickAsQwikLoader(document.querySelector('#count')!);
      await vi.advanceTimersByTimeAsync(1000);
      const logWhileThemeLoads = log().slice();
      heldCode.release();
      await vi.advanceTimersByTimeAsync(0);
      await themeClicking;

      expect(logWhileThemeLoads).toEqual(['click', 4]);
    });

    it.each(HELD_READS.map(([what], read) => [what, read] as const))(
      'runs a click that reads %s once: clicks on a then b, made while its code loads, log once each',
      async (_what, read) => {
        const { document } = await ssrRenderToDom(<HeldPage read={read} />);
        heldCode = holdCodeOf((symbol) => symbol.includes('total'));

        const clicks = [
          trigger(document.body, '#a', 'click'),
          trigger(document.body, '#b', 'click'),
        ];
        await delay(5);
        heldCode.release();
        await Promise.all(clicks);

        expect(log().sort()).toEqual([2, 2, 'a', 'b']);
      }
    );

    it.each(Object.keys(OWNED_SIGNALS))(
      'waits for nothing else the component holds: a click reading only %s logs at once while other, a computed of the same component, still loads',
      async (kind) => {
        const Page = component$((props: { kind: string }) => {
          const count = useSignal(1);
          const other = useComputed$(() => count.value * 2);
          const owned = OWNED_SIGNALS[props.kind]();
          void owned.value;
          const isMany = count.value > 1;
          return (
            <>
              <button
                id="read"
                onClick$={() => {
                  log().push('click');
                  log().push(owned.value);
                }}
              >
                {isMany ? 'many' : 'one'}
              </button>
              <button id="other" onClick$={() => log().push(other.value)}>
                other
              </button>
            </>
          );
        });
        const { document } = await ssrRenderToDom(<Page kind={kind} />);
        heldCode = holdCodeOf((symbol) => symbol.includes('other'));

        const clicking = trigger(document.body, '#read', 'click');
        await delay(5);
        const logWhileOtherLoads = log().slice();
        heldCode.release();
        await clicking;

        expect(logWhileOtherLoads).toEqual(['click', 1]);
      }
    );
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

    it('gives up on a click whose own code never arrives: after 10 s, 1 qerror and the handler never runs', async () => {
      const Lamp = component$(() => {
        const isOn = useSignal(false);
        return (
          <button
            onClick$={() => {
              log().push('click');
              isOn.value = !isOn.value;
            }}
          >
            toggle
          </button>
        );
      });
      const { document } = await ssrRenderToDom(<Lamp />);
      listenForQErrors(document);
      heldCode = holdCodeOf((symbol) => symbol.includes('Lamp_component_button'));
      vi.useFakeTimers();

      void clickAsQwikLoader(document.querySelector('button')!);
      await vi.advanceTimersByTimeAsync(10_000);
      heldCode.release();
      await vi.advanceTimersByTimeAsync(0);

      expect(qErrors).toHaveLength(1);
      expect(log()).toEqual([]);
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

    it('updates the page when the wait before a DOM update stalls: Counter shows many after 10 s, with 1 qerror, while a computed it holds never loads', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const unread = useComputed$(() => 5);
        const isMany = count.value > 1;
        return (
          <>
            <button id="add" onClick$={() => count.value++}>
              add
            </button>
            <button id="read" onClick$={() => log().push(unread.value)}>
              read
            </button>
            <p id="count">{isMany ? 'many' : 'one'}</p>
          </>
        );
      });
      const { document } = await ssrRenderToDom(<Counter />);
      listenForQErrors(document);
      heldCode = holdCodeOf((symbol) => symbol.includes('useComputed'));
      vi.useFakeTimers();

      await clickAsQwikLoader(document.querySelector('#add')!);
      await vi.advanceTimersByTimeAsync(10_000);

      expect(document.querySelector('#count')!.textContent).toBe('many');
      expect(qErrors).toHaveLength(1);
    });

    describe('code a DOM update gave up on', () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const unread = useComputed$(() => 5);
        const shown = `count ${count.value}`;
        return (
          <>
            <button id="add" onClick$={() => count.value++}>
              add
            </button>
            <button
              id="read"
              onClick$={() => {
                log().push('click');
                log().push(unread.value);
              }}
            >
              read
            </button>
            <p id="count">{shown}</p>
          </>
        );
      });

      it('holds no later DOM update back: Counter shows its second and third update at once, with 1 qerror in all, while a computed it holds never loads', async () => {
        const { document } = await ssrRenderToDom(<Counter />);
        listenForQErrors(document);
        heldCode = holdCodeOf((symbol) => symbol.includes('useComputed'));
        vi.useFakeTimers();
        const add = document.querySelector('#add')!;
        const shown = () => document.querySelector('#count')!.textContent;

        await clickAsQwikLoader(add);
        await vi.advanceTimersByTimeAsync(10_000);
        const shownOnceStalled = shown();
        await clickAsQwikLoader(add);
        await vi.advanceTimersByTimeAsync(0);
        const shownAfterASecondClick = shown();
        await clickAsQwikLoader(add);
        await vi.advanceTimersByTimeAsync(0);

        expect([shownOnceStalled, shownAfterASecondClick, shown()]).toEqual([
          'count 2',
          'count 3',
          'count 4',
        ]);
        expect(qErrors).toHaveLength(1);
      });

      it("still holds a handler back: a click on read made after Counter's stalled update logs click 5 once, when the code arrives", async () => {
        const { document } = await ssrRenderToDom(<Counter />);
        listenForQErrors(document);
        heldCode = holdCodeOf((symbol) => symbol.includes('useComputed'));
        vi.useFakeTimers();

        await clickAsQwikLoader(document.querySelector('#add')!);
        await vi.advanceTimersByTimeAsync(10_000);
        const reading = clickAsQwikLoader(document.querySelector('#read')!);
        await vi.advanceTimersByTimeAsync(1000);
        const logBeforeTheCode = log().slice();
        heldCode.release();
        await vi.advanceTimersByTimeAsync(0);
        await reading;

        expect(logBeforeTheCode).toEqual([]);
        expect(log()).toEqual(['click', 5]);
      });
    });

    it('finishes a stalled DOM update once its code arrives: Counter shows many and 8 when the code lands after 12 s, and Other updates meanwhile', async () => {
      const Other = component$(() => {
        const clicks = useSignal(0);
        const isOn = clicks.value > 0;
        return (
          <>
            <button id="other" onClick$={() => clicks.value++}>
              other
            </button>
            <i id="other-shown">{isOn ? 'on' : 'off'}</i>
          </>
        );
      });
      const Counter = component$(() => {
        const count = useSignal(1);
        const isMany = count.value > 1;
        const made = isMany ? createComputedQrl<number>(late.qrl) : null;
        return (
          <>
            <button id="add" onClick$={() => count.value++}>
              add
            </button>
            <p id="count">{isMany ? 'many' : 'one'}</p>
            <p id="made">{made}</p>
          </>
        );
      });
      const App = component$(() => (
        <>
          <Counter />
          <Other />
        </>
      ));
      const { document } = await ssrRenderToDom(<App />);
      listenForQErrors(document);
      vi.useFakeTimers();
      const shown = () => ({
        count: document.querySelector('#count')!.textContent,
        made: document.querySelector('#made')!.textContent,
      });

      void clickAsQwikLoader(document.querySelector('#add')!);
      await vi.advanceTimersByTimeAsync(10_500);
      const shownOnceStalled = shown();
      void clickAsQwikLoader(document.querySelector('#other')!);
      await vi.advanceTimersByTimeAsync(1000);
      const otherWhileWaiting = document.querySelector('#other-shown')!.textContent;
      late.release();
      await vi.advanceTimersByTimeAsync(500);

      expect(qErrors).toHaveLength(1);
      expect(shownOnceStalled).toEqual({ count: 'one', made: '' });
      expect(otherWhileWaiting).toBe('on');
      expect(shown()).toEqual({ count: 'many', made: '8' });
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

      let hasShown = false;
      const showing = trigger(document.body, '#show', 'click').then(() => (hasShown = true));
      await delay(10);
      const hasShownWithoutTheCode = hasShown;
      doubled.release();
      await showing;
      await trigger(document.body, '#child', 'click');

      expect(hasShownWithoutTheCode).toBe(false);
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

    describe('logic its props hold that does not load', () => {
      const Child = component$((props: { total: ReadonlySignal<number> }) => {
        log().push('render');
        return (
          <button id="read" onClick$={() => log().push(props.total.value)}>
            read
          </button>
        );
      });

      it('holds a render back for 10 s, then lets it run: Child, given a computed that never loads, renders once with 1 qerror', async () => {
        const App = component$(() => {
          const made = useSignal<ReadonlySignal<number> | null>(null);
          return (
            <>
              <button id="make" onClick$={() => (made.value = createComputedQrl(neverLoads.qrl))}>
                make
              </button>
              {made.value && <Child total={made.value} />}
            </>
          );
        });
        const { document } = await ssrRenderToDom(<App />);
        listenForQErrors(document);
        vi.useFakeTimers();

        await clickAsQwikLoader(document.querySelector('#make')!);
        await vi.advanceTimersByTimeAsync(9000);
        const logBeforeTheStall = log().slice();
        await vi.advanceTimersByTimeAsync(21_000);

        expect(logBeforeTheStall).toEqual([]);
        expect(log()).toEqual(['render']);
        expect(qErrors).toHaveLength(1);
      });

      it('asks once before a render for a chunk that fails, not in a loop: Child, given a computed whose chunk fails, renders after 2 imports in all', async () => {
        importThatFails.mockClear();
        const App = component$(() => {
          const made = useSignal<ReadonlySignal<number> | null>(null);
          return (
            <>
              <button id="make" onClick$={() => (made.value = createComputedQrl(fails))}>
                make
              </button>
              {made.value && <Child total={made.value} />}
            </>
          );
        });
        const { document } = await ssrRenderToDom(<App />);
        listenForQErrors(document);

        await trigger(document.body, '#make', 'click');
        await delay(50);

        expect(log()).toEqual(['render']);
        expect(importThatFails).toHaveBeenCalledTimes(2);
      });
    });

    it("updates a component without waiting for the components subscribed to what it holds: Row shows on while Panel's render function still loads", async () => {
      vi.stubGlobal('qChunkInGraph', (name: string) =>
        name === 'mock-chunk' ? { kind: 1, qrlChunks: [] } : null
      );
      const Panel = component$((props: { local: { label: string } }) => {
        const isLong = props.local.label.length > 3;
        return <i>{isLong ? 'long' : 'short'}</i>;
      });
      const Row = component$(() => {
        const sel = useSignal(0);
        const local = useStore({ label: 'row' });
        const isOn = sel.value > 0;
        return (
          <>
            <button onClick$={() => sel.value++}>select</button>
            <b>{isOn ? 'on' : 'off'}</b>
            <Panel local={local} />
          </>
        );
      });
      const { document } = await ssrRenderToDom(<Row />);
      heldCode = holdCodeOf((symbol) => symbol.includes('Panel_component'));

      await clickAsQwikLoader(document.querySelector('button')!);
      await delay(10);

      expect(document.querySelector('b')!.textContent).toBe('on');
    });

    it("keeps no list of the computeds an inline component made: Inline's host has none after it renders", async () => {
      const Inline = () => {
        const one = createComputed$(() => 1);
        return <p>{one.value}</p>;
      };

      const { vNode } = await domRender(<Inline />);

      expect(computedsMadeBy.has(vNode!)).toBe(false);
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

describe('the error logged in development when a run starts twice', () => {
  beforeEach(() => {
    const code = heldQrl('s_unseen', () => 10);
    vi.stubGlobal('unseen', createComputedQrl(code.qrl));
    setTimeout(code.release, 20);
  });

  it('names a handler and the computed it read: a click on save reading a computed only window holds logs that save ran twice', async () => {
    const App = component$(() => {
      const isSaved = useSignal(false);
      const save = $(() => {
        log().push('save');
        log().push(unseen().value);
        isSaved.value = true;
      });
      return <button onClick$={save}>save</button>;
    });
    const { document } = await ssrRenderToDom(<App />);

    await trigger(document.body, 'button', 'click');

    expect(log()).toEqual(['save', 'save', 10]);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0][0]).toMatch(/save\S* ran twice: it read s_unseen/);
  });

  it('names a task and the computed it read: a task on query reading a computed only window holds logs that the task ran twice', async () => {
    const App = component$(() => {
      const query = useSignal('');
      useTask$(({ track }) => {
        if (track(query)) {
          log().push('task');
          log().push(unseen().value);
        }
      });
      return <button onClick$={() => (query.value = 'shoes')}>search</button>;
    });
    const { document } = await ssrRenderToDom(<App />);

    await trigger(document.body, 'button', 'click');
    await delay(30);

    expect(log()).toEqual(['task', 'task', 10]);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0][0]).toMatch(/useTask\S* ran twice: it read s_unseen/);
  });

  it('says nothing about a promise the app throws: a handler that throws its own promise runs twice and logs no error', async () => {
    const App = component$(() => {
      const session = useSignal('');
      return (
        <button
          onClick$={() => {
            log().push('save');
            if (!session.value) {
              throw delay(5).then(() => (session.value = 'open'));
            }
          }}
        >
          save
        </button>
      );
    });
    const { document } = await ssrRenderToDom(<App />);

    await trigger(document.body, 'button', 'click');
    await delay(10);

    expect(log()).toEqual(['save', 'save']);
    expect(consoleError).not.toHaveBeenCalled();
  });
});
