import { getDomContainer, implicit$FirstArg, type QRL } from '@qwik.dev/core';
import { createDocument } from '@qwik.dev/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Container, HostElement } from '../../shared/types';
import { createStore, getOrCreateStore, isStore } from './store';
import { EffectProperty, StoreFlags } from '../types';
import { invoke } from '../../use/use-core';
import { newInvokeContext } from '../../use/use-core';
import type { QRLInternal } from '../../shared/qrl/qrl-class';
import { Task, TaskFlags } from '../../use/use-task';
import { getSubscriber } from '../subscriber';
import { createComputed$ } from '../signal.public';
import { vnode_newVirtual, vnode_setProp } from '../../client/vnode-utils';
import { ELEMENT_SEQ } from 'packages/qwik/src/server/qwik-copy';

describe('v2/store', () => {
  const log: any[] = [];
  let container: Container = null!;
  let document: Document = null!;
  beforeEach(() => {
    log.length = 0;
    document = createDocument({ html: '<html><body q:container="paused"></body></html>' });
    container = getDomContainer(document.body);
  });

  afterEach(async () => {
    await container.$renderPromise$;
    container = null!;
  });

  it('should create and toString', () => {
    const store = getOrCreateStore({ name: 'foo' }, StoreFlags.NONE, container);
    expect(isStore({})).toEqual(false);
    expect(isStore(store)).toEqual(true);
    expect(store.toString()).toEqual('[Store]');
  });
  it('should respond to instanceof', () => {
    const target = { name: 'foo' };
    Object.freeze(target);
    const store = getOrCreateStore(target, StoreFlags.NONE, container);
    expect(store instanceof Array).toEqual(false);
    expect(target instanceof Object).toEqual(true);
  });

  it('returns a store as is instead of wrapping it in another store', () => {
    const store = getOrCreateStore({ count: 1 }, StoreFlags.RECURSIVE, container);
    expect(getOrCreateStore(store, StoreFlags.RECURSIVE, container)).toBe(store);
    expect(createStore(container, store, StoreFlags.NONE)).toBe(store);
  });

  it('reads a descriptor through nested stores once', () => {
    let descriptorReads = 0;
    const target = new Proxy(
      { value: 1 },
      {
        getOwnPropertyDescriptor(target, prop) {
          descriptorReads++;
          return Reflect.getOwnPropertyDescriptor(target, prop);
        },
      }
    );
    let store = target;
    for (let i = 0; i < 12; i++) {
      store = createStore(null, store, StoreFlags.NONE);
    }

    expect(Object.getOwnPropertyDescriptor(store, 'value')?.value).toBe(1);
    expect(descriptorReads).toBe(1);
  });

  it('should subscribe when `prop in store` is used', async () => {
    await withContainer(async () => {
      const store = getOrCreateStore<any>({}, StoreFlags.NONE, container);
      const log: string[] = [];
      effect$(() => {
        log.push(`${'bar' in store}`);
      });
      expect(log).toEqual(['false']);
      store.bar = 'baz';
      await flushSignals();
      expect(log).toEqual(['false', 'true']);
    });
  });

  describe('array store item removal', () => {
    it('notifies when an index is deleted: delete store[0] on [1, 2] gives ",2"', async () => {
      await withContainer(async () => {
        const store = getOrCreateStore([1, 2], StoreFlags.NONE, container);
        effect$(() => log.push(store.join(',')));
        expect(log).toEqual(['1,2']);
        delete store[0];
        await flushSignals();
        expect(log).toEqual(['1,2', ',2']);
      });
    });

    it('notifies once when the last index is deleted: delete store[2] on [1, 2, 3]', () => {
      withContainer(() => {
        const store = getOrCreateStore([1, 2, 3], StoreFlags.NONE, container);
        const { calls, value } = watchArray(store);
        delete store[2];
        expect(calls.count).toBe(1);
        expect(value.value).toBe('1,2,');
      });
    });

    it('notifies once on pop: pop() on [1, 2, 3] gives "1,2"', () => {
      withContainer(() => {
        const store = getOrCreateStore([1, 2, 3], StoreFlags.NONE, container);
        const { calls, value } = watchArray(store);
        expect(store.pop()).toBe(3);
        expect(calls.count).toBe(1);
        expect(value.value).toBe('1,2');
      });
    });

    it('notifies once when splice removes the tail: splice(1) on [1, 2, 3] gives "1"', () => {
      withContainer(() => {
        const store = getOrCreateStore([1, 2, 3], StoreFlags.NONE, container);
        const { calls, value } = watchArray(store);
        expect(store.splice(1)).toEqual([2, 3]);
        expect(calls.count).toBe(1);
        expect(value.value).toBe('1');
      });
    });

    it('notifies no extra time when splice removes from the middle: splice(0, 1) on [1, 2, 3]', () => {
      withContainer(() => {
        const store = getOrCreateStore([1, 2, 3], StoreFlags.NONE, container);
        const { calls, value } = watchArray(store);
        store.splice(0, 1);
        // one per shifted index plus one for length
        expect(calls.count).toBe(3);
        expect(value.value).toBe('2,3');
      });
    });

    it('notifies no extra time on shift: shift() on [1, 2, 3] gives "2,3"', () => {
      withContainer(() => {
        const store = getOrCreateStore([1, 2, 3], StoreFlags.NONE, container);
        const { calls, value } = watchArray(store);
        expect(store.shift()).toBe(1);
        expect(calls.count).toBe(3);
        expect(value.value).toBe('2,3');
      });
    });

    it('notifies a non-array store when pop is called on it: { 0: 1, length: 1 }', async () => {
      await withContainer(async () => {
        const arrayStore = getOrCreateStore([1], StoreFlags.NONE, container);
        const objectStore = getOrCreateStore<any>({ 0: 1, length: 1 }, StoreFlags.NONE, container);
        effect$(() => log.push(objectStore[0]));
        expect(log).toEqual([1]);
        expect(arrayStore.pop.call(objectStore)).toBe(1);
        await flushSignals();
        expect(log).toEqual([1, undefined]);
      });
    });
  });

  function withContainer<T>(fn: () => T): T {
    const ctx = newInvokeContext();
    ctx.$container$ = container;
    return invoke(ctx, fn);
  }

  async function flushSignals() {
    await container.$renderPromise$;
  }

  function watchArray(store: number[]) {
    const calls = { count: 0 };
    const value = createComputed$(() => {
      calls.count++;
      return store.join(',');
    });
    effect$(() => value.value);
    expect(calls.count).toBe(1);
    calls.count = 0;
    return { calls, value };
  }

  function effectQrl(fnQrl: QRL<() => void>) {
    const qrl = fnQrl as QRLInternal<() => void>;
    const element: HostElement = vnode_newVirtual();
    const task = new Task(TaskFlags.TASK, 0, element, fnQrl as QRLInternal, null);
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
