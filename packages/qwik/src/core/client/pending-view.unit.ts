import { createComputed$, untrack } from '@qwik.dev/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { _openView, _preloadReaders } from '../internal';
import { setPreloader } from '../preloader/bridge';
import { ComputedSignalImpl } from '../reactive-primitives/impl/computed-signal-impl';
import { SignalImpl } from '../reactive-primitives/impl/signal-impl';
import { createStore, getOrCreateStore, getStoreHandler } from '../reactive-primitives/impl/store';
import {
  EffectProperty,
  EffectSubscription,
  StoreFlags,
  type Consumer,
} from '../reactive-primitives/types';
import { createQRL } from '../shared/qrl/qrl-class';
import type { Container } from '../shared/types';
import { OnRenderProp } from '../shared/utils/markers';
import type { ComputedFn } from '../use/use-computed';
import { invoke, newInvokeContext, trackSignal } from '../use/use-core';
import { Task, TaskFlags } from '../use/use-task';
import { vnode_newVirtual, vnode_setProp } from './vnode-utils';

const container = { $getObjectById$: () => null } as unknown as Container;
const qrl = (chunk: string) => createQRL<any>(chunk, 's_' + chunk, null, null, null);
const readers = (...consumers: Consumer[]) =>
  new Set(consumers.map((consumer) => new EffectSubscription(consumer, EffectProperty.COMPONENT)));
const component = (chunk: string) => {
  const host = vnode_newVirtual();
  vnode_setProp(host, OnRenderProp, qrl(chunk));
  return host;
};
const task = (chunk: string) => new Task(TaskFlags.TASK, 0, vnode_newVirtual(), qrl(chunk), null);

it('reads each page’s computed error with and without tracking', () => {
  const owner = {} as Container;
  const signal = new ComputedSignalImpl(owner, qrl('state.js'), 0);
  const visibleError = new Error('visible');
  const pendingError = new Error('pending');
  signal.untrackedError = visibleError;
  const message = createComputed$(() => signal.error?.message, { container: owner });
  expect(message.value).toBe('visible');
  const view = _openView(owner, () => {});
  view.run(() => {
    signal.value = 'ready';
    signal.untrackedError = pendingError;
  });
  view.$root$ = vnode_newVirtual();

  const read = () => [signal.error, signal.untrackedError, message.value];
  expect(trackSignal(read, view.$root$, EffectProperty.COMPONENT, owner)).toEqual([
    pendingError,
    pendingError,
    'pending',
  ]);
  expect(trackSignal(read, vnode_newVirtual(), EffectProperty.COMPONENT, owner)).toEqual([
    visibleError,
    visibleError,
    'visible',
  ]);
});

it('recomputes only pending readers when the next page triggers a signal', () => {
  const owner = {} as Container;
  const signal = new SignalImpl(owner, { count: 0 });
  const count = createComputed$(() => signal.value.count, { container: owner });
  expect(count.value).toBe(0);
  const view = _openView(owner, () => {});
  view.run(() => {
    signal.value.count++;
    signal.trigger();
    expect(count.value).toBe(1);
  });
  expect(count.value).toBe(0);
  view.cancel();
  expect(count.value).toBe(0);
  signal.trigger();
  expect(count.value).toBe(1);
});

it('restores the visible computation when a pending read throws', () => {
  const owner = {} as Container;
  const signal = createComputed$(({ info }) => info ?? 'A', { container: owner });
  const view = _openView(owner, () => {});
  expect(signal.value).toBe('A');
  expect(() =>
    view.run(() => {
      signal.invalidate('B');
      expect(signal.value).toBe('B');
      throw new Error('stop');
    })
  ).toThrow('stop');
  expect(signal.value).toBe('A');
  view.show();
  expect(signal.value).toBe('B');
});

it('starts a lazy computation in the pending view once its QRL resolves', async () => {
  const owner = {} as Container;
  const calls: unknown[] = [];
  const compute = createQRL<ComputedFn<number>>(
    null,
    'lazy',
    Promise.resolve(({ info }) => calls.push(info))
  );
  const signal = new ComputedSignalImpl(owner, compute);
  const view = _openView(owner, () => {});
  view.run(() => signal.invalidate('B'));
  await view.run(() => signal.promise());
  expect(calls).toEqual(['B']);
  view.cancel();
});

describe.each(['value', 'invalidate', 'clear'])(
  'when B calls %s during a shared computation',
  (op) => {
    it.each(['cancel', 'settle', 'show', 'show without reading again'])(
      'keeps A isolated until B is shown (%s)',
      async (outcome) => {
        const owner = {} as Container;
        let resolve!: () => void;
        const response = new Promise<void>((done) => (resolve = done));
        const calls: unknown[] = [];
        const signal = createComputed$(
          async ({ info }) => {
            calls.push(info);
            await response;
            return info ?? 'A';
          },
          { container: owner }
        );
        const view = _openView(owner, () => {});
        const pending = view.run(() => signal.promise());
        const visible = signal.promise();
        view.run(() => {
          if (op === 'value') {
            signal.value = 'B';
          } else if (op === 'invalidate') {
            signal.invalidate('B');
          } else {
            signal.clear();
          }
        });
        const updated =
          outcome === 'show without reading again' ? undefined : view.run(() => signal.promise());
        const shown = outcome.startsWith('show');
        if (shown) {
          view.show();
        } else if (outcome === 'cancel') {
          view.cancel();
        }
        resolve();
        await Promise.all([visible, pending, updated]);
        await signal.promise();
        expect(signal.value).toBe(shown && op !== 'clear' ? 'B' : 'A');
        if (outcome === 'settle') {
          expect(view.run(() => signal.value)).toBe(op === 'clear' ? 'A' : 'B');
          view.cancel();
        }
        if (op === 'value') {
          expect(calls).toHaveLength(1);
        }
      }
    );
  }
);

it('keeps a computed shared until B changes the field it reads', () => {
  const owner = { $storeProxyMap$: new WeakMap() } as Container;
  const store = getOrCreateStore({ url: '/a', count: 1 }, StoreFlags.NONE, owner);
  const result = createComputed$(() => ({ count: store.count }), { container: owner });
  const first = result.value;
  const view = _openView(owner, () => {});
  view.split(store, { url: '/b' });
  view.$root$ = vnode_newVirtual();
  const ctx = newInvokeContext(undefined, view.$root$);
  ctx.$container$ = owner;
  const read = () => result.value;
  expect(invoke(ctx, read)).toBe(first);
  invoke(ctx, () => (store.count = 2));
  expect(invoke(ctx, read)).toEqual({ count: 2 });
  expect(result.value).toBe(first);
});

it('tracks both branches of a shared computed until the new page wins', () => {
  const owner = { $storeProxyMap$: new WeakMap() } as Container;
  const route = getOrCreateStore({ page: 'A' }, StoreFlags.NONE, owner);
  const a = new SignalImpl(owner, 1);
  const b = new SignalImpl(owner, 2);
  const calls: number[] = [];
  const result = createComputed$(
    () => {
      const value = route.page === 'A' ? a.value : b.value;
      calls.push(value);
      return value;
    },
    { container: owner }
  );
  expect(result.value).toBe(1);
  const view = _openView(owner, () => {});
  view.split(route, { page: 'B' });
  view.$root$ = vnode_newVirtual();
  const ctx = newInvokeContext(undefined, view.$root$);
  ctx.$container$ = owner;
  const readB = () => invoke(ctx, () => result.value);
  expect(readB()).toBe(2);
  a.value = 3;
  expect(result.value).toBe(3);
  expect(readB()).toBe(2);
  b.value = 4;
  expect(readB()).toBe(4);
  expect(result.value).toBe(3);
  view.$root$ = null;
  view.show();
  expect(result.value).toBe(4);
  expect(a.$effects$?.size).toBe(0);
  expect(b.$effects$?.size).toBe(1);
  expect(calls).toEqual([1, 2, 3, 4]);
});

it.each(['cancel', 'show'] as const)(
  'untrack reads each page’s store before and after %s',
  (end) => {
    const owner = { $storeProxyMap$: new WeakMap() } as Container;
    const raw: Record<string, string> = { url: '/a', old: 'A', shared: 'initial' };
    const store = getOrCreateStore(raw, StoreFlags.NONE, owner);
    const view = _openView(owner, () => {});
    view.split(store, { url: '/b' });
    view.run(() => {
      delete store.old;
      store.extra = 'B';
    });
    store.shared = 'updated';

    const visible = { url: '/a', old: 'A', shared: 'updated' };
    const pending = { url: '/b', extra: 'B', shared: 'updated' };
    expect(view.run(() => untrack(store))).toStrictEqual(pending);
    expect(untrack(store)).toBe(raw);
    expect(raw).toStrictEqual(visible);

    view[end]();
    expect(untrack(store)).toBe(raw);
    expect(raw).toStrictEqual(end === 'show' ? pending : visible);
  }
);

describe('mutating an array while the next page has its own copy', () => {
  const setup = () => {
    const owner = { $storeProxyMap$: new WeakMap() } as Container;
    const items = getOrCreateStore([3, 1], StoreFlags.RECURSIVE, owner);
    const view = _openView(owner, () => {});
    const copy = view.split(items, []);
    copy.push(2);
    return { items, copy, view };
  };

  it('returns the pending array from untrack only on the next page', () => {
    const { items, copy, view } = setup();
    expect(view.run(() => untrack(items))).toBe(copy);
    expect(untrack(items)).toEqual([3, 1]);
    view.show();
    expect(untrack(items)).toEqual([3, 1, 2]);
  });

  it('keeps array methods stable and uses the receiver at call time', () => {
    const { items, copy, view } = setup();
    const push = items.push;
    expect(items.push).toBe(push);
    const other = [4];
    push.call(other, 5);
    expect(other).toEqual([4, 5]);
    view.cancel();
    push.call(items, 6);
    expect(items).toEqual([3, 1, 6]);
    expect(copy).toEqual([3, 1, 2]);
  });

  it('leaves functions stored as array elements alone', () => {
    const owner = { $storeProxyMap$: new WeakMap() } as Container;
    const methods = getOrCreateStore([Array.prototype.push], StoreFlags.NONE, owner);
    _openView(owner, () => {}).split(methods, []);
    expect(methods[0]).toBe(Array.prototype.push);
  });

  it('preserves the array constructor and custom methods', () => {
    const { items } = setup();
    const push = () => 42;
    items.push = push;
    expect(items.push).toBe(push);
    expect(items.constructor).toBe(Array);
    expect(items.map).toBe(Array.prototype.map);
  });

  it('still forwards index writes after a comparator throws', () => {
    const { items, copy } = setup();
    expect(() =>
      items.sort(() => {
        throw new Error('comparison failed');
      })
    ).toThrow('comparison failed');
    items[0] = 4;
    expect(copy).toEqual([4, 1, 2]);
  });

  it.each(
    Object.entries({
      pop: (a: number[]) => a.pop(),
      shift: (a: number[]) => a.shift(),
      unshift: (a: number[]) => a.unshift(4, 5),
      splice: (a: number[]) => a.splice(-1, 1, 4, 5),
      sort: (a: number[]) => a.sort((a, b) => a - b),
      reverse: (a: number[]) => a.reverse(),
      fill: (a: number[]) => a.fill(4, -1),
      copyWithin: (a: number[]) => a.copyWithin(0, -1),
    })
  )('applies %s to each page’s own array', (_, mutate) => {
    const { items, copy, view } = setup();
    const a = [3, 1];
    const b = [3, 1, 2];
    const result = mutate(a);
    mutate(b);
    const actual = mutate(items);
    if (result === a) {
      expect(actual).toBe(items);
    } else {
      expect(actual).toEqual(result);
    }
    expect(items).toEqual(a);
    expect(copy).toEqual(b);
    view.show();
    expect(items).toEqual(b);
  });
});

it('keeps writes to an unregistered store shared during navigation', () => {
  const owner = { $storeProxyMap$: new WeakMap() } as Container;
  const store = createStore<{ count: number; old?: boolean }>(
    owner,
    { count: 0, old: true },
    StoreFlags.NONE
  );
  const view = _openView(owner, () => {});
  view.$root$ = vnode_newVirtual();
  trackSignal(
    () => {
      store.count = 1;
      delete store.old;
    },
    view.$root$,
    EffectProperty.COMPONENT,
    owner
  );
  expect(store).toEqual({ count: 1 });
});

describe('_preloadReaders', () => {
  let requested: [chunk: unknown, priority: unknown][];
  beforeEach(() => {
    requested = [];
    setPreloader((chunk, priority) => requested.push([chunk, priority]));
  });
  afterEach(() => setPreloader(undefined));

  it('requests the code of the components and tasks that read a store', () => {
    const location = createStore(container, { url: '/a', params: {} }, StoreFlags.NONE);
    getStoreHandler(location)!.$effects$ = new Map([
      ['url', readers(component('menu.js'), task('title.js'))],
      ['params', readers(component('crumbs.js'))],
    ]);
    _preloadReaders(location);
    expect(requested).toEqual([
      ['menu.js', 1],
      ['title.js', 1],
      ['crumbs.js', 1],
    ]);
  });

  it('requests the code behind a computed: loader -> computed -> component', () => {
    const loader = new SignalImpl(container, 'data1');
    const computed = new ComputedSignalImpl(container, qrl('computed.js'));
    computed.$effects$ = readers(component('heading.js'));
    loader.$effects$ = readers(computed);
    _preloadReaders(loader);
    expect(requested).toEqual([
      ['computed.js', 1],
      ['heading.js', 1],
    ]);
  });

  it('preloads a shared computed and its readers once across store fields', () => {
    const location = createStore(container, { url: '/a', params: {} }, StoreFlags.NONE);
    const url = new ComputedSignalImpl(container, qrl('url.js'));
    const params = new ComputedSignalImpl(container, qrl('params.js'));
    const shared = new ComputedSignalImpl(container, qrl('shared.js'));
    shared.$effects$ = readers(component('heading.js'));
    url.$effects$ = readers(shared);
    params.$effects$ = readers(shared);
    getStoreHandler(location)!.$effects$ = new Map([
      ['url', readers(url)],
      ['params', readers(params)],
    ]);

    _preloadReaders(location);
    expect(requested).toEqual([
      ['url.js', 1],
      ['shared.js', 1],
      ['heading.js', 1],
      ['params.js', 1],
    ]);
  });

  it('requests nothing for a reader without code: an element whose text changes', () => {
    const location = createStore(container, { url: '/a' }, StoreFlags.NONE);
    getStoreHandler(location)!.$effects$ = new Map([['url', readers(vnode_newVirtual())]]);
    _preloadReaders(location);
    _preloadReaders(new SignalImpl(container, 'nobody reads this'));
    expect(requested).toEqual([]);
  });
});
