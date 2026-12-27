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

  it('updates array readers when truncating removes a tracked index', async () => {
    await withContainer(async () => {
      const items = getOrCreateStore([1, 2], StoreFlags.NONE, container);
      const log: (number | undefined)[] = [];
      effect$(() => {
        log.push(items[1]);
      });
      items.length = 1;
      await flushSignals();
      expect(log).toEqual([2, undefined]);
    });
  });

  it('notifies property and key readers once per change', async () => {
    await withContainer(async () => {
      const store = getOrCreateStore({ count: 1 }, StoreFlags.NONE, container);
      const log: string[] = [];
      effect$(() => {
        log.push(`${Object.keys(store)}=${store.count}`);
      });
      store.count++;
      await flushSignals();
      expect(log).toEqual(['count=1', 'count=2']);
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
