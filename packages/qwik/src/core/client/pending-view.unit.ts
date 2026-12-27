import { createComputed$, untrack } from '@qwik.dev/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { _loadReaders, _openView } from '../internal';
import { ComputedSignalImpl } from '../reactive-primitives/impl/computed-signal-impl';
import { SignalImpl } from '../reactive-primitives/impl/signal-impl';
import {
  createStore,
  forceStoreEffects,
  getOrCreateStore,
  getStoreHandler,
  unwrapStore,
} from '../reactive-primitives/impl/store';
import {
  EffectProperty,
  EffectSubscription,
  StoreFlags,
  type Consumer,
} from '../reactive-primitives/types';
import { createQRL } from '../shared/qrl/qrl-class';
import type { QRL } from '../shared/qrl/qrl.public';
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
const component = (render: QRL<any>) => {
  const host = vnode_newVirtual();
  vnode_setProp(host, OnRenderProp, render);
  return host;
};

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

describe('the fields of a store once the next page is shown', () => {
  const openWithCopy = (state: Record<string, unknown>, onClose = () => {}) => {
    const owner = { $storeProxyMap$: new WeakMap() } as Container;
    const store = getOrCreateStore(state, StoreFlags.NONE, owner);
    const view = _openView(owner, onClose);
    view.split(store, { url: '/b' });
    return { store, view };
  };

  it('uses the value of the next page even if both pages started with it', () => {
    const { store, view } = openWithCopy({ url: '/b', visits: 1 });
    store.url = '/a';
    view.show();
    expect(store).toEqual({ url: '/b', visits: 1 });
  });

  it('keeps a write made while the next page is shown', () => {
    const { store, view } = openWithCopy({ url: '/a', visits: 1 }, () => (store.visits = 2));
    view.show();
    expect(store).toEqual({ url: '/b', visits: 2 });
  });

  it('deletes a key named like a built-in one', () => {
    const { store, view } = openWithCopy({ url: '/a', constructor: 'Lada' });
    view.run(() => delete (store as { constructor?: unknown }).constructor);
    view.show();
    expect(Object.keys(store)).toEqual(['url']);
  });

  it('keeps a key removed with forceStoreEffects removed', () => {
    const { store, view } = openWithCopy({ url: '/a', visits: 1 });
    delete unwrapStore(store).visits;
    forceStoreEffects(store, 'visits');
    view.show();
    expect(Object.keys(store)).toEqual(['url']);
  });

  it('keeps and shares a change made with forceStoreEffects', () => {
    const { store, view } = openWithCopy({ url: '/a', visits: 1 });
    unwrapStore(store).visits = 2;
    forceStoreEffects(store, 'visits');
    expect(view.run(() => store.visits)).toBe(2);
    view.show();
    expect(store).toEqual({ url: '/b', visits: 2 });
  });
});

describe('_loadReaders', () => {
  let requested: string[];
  const lazyQrl = (chunk: string, load: () => Promise<any> = async () => ({ run: () => {} })) =>
    createQRL<any>(
      chunk,
      'run',
      null,
      () => {
        requested.push(chunk);
        return load();
      },
      null
    );
  const lazyComponent = (chunk: string) => component(lazyQrl(chunk));
  const lazyTask = (chunk: string) =>
    new Task(TaskFlags.TASK, 0, vnode_newVirtual(), lazyQrl(chunk), null);
  beforeEach(() => {
    requested = [];
  });

  it('loads the code of the components and tasks that read a store', async () => {
    const location = createStore(container, { url: '/a', params: {} }, StoreFlags.NONE);
    const menu = lazyQrl('menu.js');
    getStoreHandler(location)!.$effects$ = new Map([
      ['url', readers(component(menu), lazyTask('title.js'))],
      ['params', readers(lazyComponent('crumbs.js'))],
    ]);
    await _loadReaders(location);
    expect(requested).toEqual(['menu.js', 'title.js', 'crumbs.js']);
    expect(menu.resolved).toBeDefined();
    await _loadReaders(location);
    expect(requested).toHaveLength(3);
  });

  it('loads the code behind a computed: loader -> computed -> component', async () => {
    const loader = new SignalImpl(container, 'data1');
    const computed = new ComputedSignalImpl(container, lazyQrl('computed.js'));
    computed.$effects$ = readers(lazyComponent('heading.js'));
    loader.$effects$ = readers(computed);
    await _loadReaders(loader);
    expect(requested).toEqual(['computed.js', 'heading.js']);
  });

  it('loads a computed and its readers once when several sources share it', async () => {
    const location = createStore(container, { url: '/a', params: {} }, StoreFlags.NONE);
    const loader = new SignalImpl(container, 'data1');
    const url = new ComputedSignalImpl(container, lazyQrl('url.js'));
    const params = new ComputedSignalImpl(container, lazyQrl('params.js'));
    const shared = new ComputedSignalImpl(container, lazyQrl('shared.js'));
    shared.$effects$ = readers(lazyComponent('heading.js'));
    url.$effects$ = readers(shared);
    params.$effects$ = readers(shared);
    loader.$effects$ = readers(shared);
    getStoreHandler(location)!.$effects$ = new Map([
      ['url', readers(url)],
      ['params', readers(params)],
    ]);
    await _loadReaders(location, loader);
    expect(requested).toEqual(['url.js', 'shared.js', 'heading.js', 'params.js']);
  });

  it('settles when the code of a reader fails to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const loader = new SignalImpl(container, 'data1');
    const broken = lazyQrl('broken.js', () => Promise.reject(new Error('offline')));
    const heading = lazyQrl('heading.js');
    loader.$effects$ = readers(component(broken), component(heading));
    await _loadReaders(loader);
    expect(broken.resolved).toBeFalsy();
    expect(heading.resolved).toBeDefined();
    vi.restoreAllMocks();
  });

  it('loads nothing for a reader without code: an element whose text changes', async () => {
    const location = createStore(container, { url: '/a' }, StoreFlags.NONE);
    getStoreHandler(location)!.$effects$ = new Map([['url', readers(vnode_newVirtual())]]);
    await _loadReaders(location, new SignalImpl(container, 'nobody reads this'));
    expect(requested).toEqual([]);
  });
});
