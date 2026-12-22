import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { _preloadReaders } from '../internal';
import { setPreloader } from '../preloader/bridge';
import { ComputedSignalImpl } from '../reactive-primitives/impl/computed-signal-impl';
import { SignalImpl } from '../reactive-primitives/impl/signal-impl';
import { createStore, getStoreHandler } from '../reactive-primitives/impl/store';
import {
  EffectProperty,
  EffectSubscription,
  StoreFlags,
  type Consumer,
} from '../reactive-primitives/types';
import { createQRL } from '../shared/qrl/qrl-class';
import type { Container } from '../shared/types';
import { OnRenderProp } from '../shared/utils/markers';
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

  it('requests nothing for a reader without code: an element whose text changes', () => {
    const location = createStore(container, { url: '/a' }, StoreFlags.NONE);
    getStoreHandler(location)!.$effects$ = new Map([['url', readers(vnode_newVirtual())]]);
    _preloadReaders(location);
    _preloadReaders(new SignalImpl(container, 'nobody reads this'));
    expect(requested).toEqual([]);
  });
});
