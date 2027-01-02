import { runInThisContext } from 'node:vm';
import { afterEach, expect, test } from 'vitest';
import { QWIK_DEVTOOLS_GLOBAL } from '@qwik.dev/devtools/kit';
import perfRuntime from './perfRuntime';
import qwikComponentProxy from './qwikComponentProxy';

type Wrap = <T extends (...args: any[]) => any>(fn: T, name: string, viteId: string) => T;
type PerfEntry = { duration: number; renderCount: number };

const store = process as unknown as Record<string, unknown>;
afterEach(() => {
  for (const key of Object.values(QWIK_DEVTOOLS_GLOBAL.ssr)) {
    delete store[key];
  }
});

const wrap = runInThisContext(`(() => {\n${perfRuntime}\nreturn __qwik_wrap__;\n})()`) as Wrap;
const wrapRender = <T extends (...args: any[]) => any>(fn: T) =>
  wrap(fn, 'App_component_abc', '/src/app.tsx_App_component');

const recorded = () => store[QWIK_DEVTOOLS_GLOBAL.ssr.perfStore] as PerfEntry[] | undefined;

const busyWait = (ms: number) => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // simulate render work
  }
};

test('the shared helper times SSR renders without importing Qwik or timing hooks', () => {
  const source = qwikComponentProxy.split('export {')[0];
  const wrapHoisted = runInThisContext(`(() => {\n${source}\nreturn __qwik_wrap_render__;\n})()`);
  const render = () => 42;
  const hoist = (displayName: string) =>
    wrapHoisted(render, displayName + '_abc', { dev: { displayName } }, 'src/cart.tsx', 42);
  expect(hoist('Cart_component_useTask')).toBe(render);
  expect(hoist('Cart_component_button_onClick')).toBe(render);
  expect(recorded()).toBeUndefined();
  expect(hoist('Cart_component')()).toBe(42);
  expect(recorded()).toEqual([
    expect.objectContaining({
      component: 'Cart_component_abc',
      viteId: 'src/cart.tsx_Cart_component_abc',
      version: 42,
      renderCount: 1,
    }),
  ]);
});

test('the timed import reads the current binding lazily and preserves the receiver and promise', async () => {
  const source = qwikComponentProxy.split('export {')[0];
  const wrapImport = runInThisContext(`(() => {\n${source}\nreturn __qwik_wrap_import__;\n})()`);
  const promise = Promise.resolve(7);
  let reads = 0;
  const pay = wrapImport(
    () => {
      reads++;
      return binding;
    },
    'checkout_pay_hash',
    'src/cart_pay.js',
    '$',
    23
  );
  // Reading a cyclic import eagerly would access this binding before initialization.
  let binding = Object.assign(
    function (this: { amount: number }, expected: number) {
      expect(this.amount).toBe(expected);
      return promise;
    },
    { label: 'pay' }
  );
  expect(reads).toBe(0);
  expect(pay.label).toBe('pay');
  expect(pay.call({ amount: 7 }, 7)).toBe(promise);
  await promise;
  binding = Object.assign(() => Promise.resolve(9), { label: 'replacement' });
  expect(pay.label).toBe('replacement');
  await expect(pay()).resolves.toBe(9);
  expect(recorded()).toEqual([
    expect.objectContaining({ component: 'checkout_pay_hash', version: 23, renderCount: 2 }),
  ]);
});

test('timed imports forward property changes and preserve the constructor target', () => {
  const source = qwikComponentProxy.split('export {')[0];
  const wrapImport = runInThisContext(`(() => {\n${source}\nreturn __qwik_wrap_import__;\n})()`);
  class Account {
    static rate = 1;
    target: typeof Account;
    constructor() {
      this.target = new.target;
    }
  }
  const Timed = wrapImport(() => Account, 'Account', 'account.js');
  Timed.rate = 7;
  expect(Account.rate).toBe(7);
  expect('rate' in Timed).toBe(true);
  expect(Object.keys(Timed)).toEqual(['rate']);
  class Child extends Timed {}
  Child.rate = 8;
  expect(Account.rate).toBe(7);
  expect(Child.rate).toBe(8);
  delete Timed.rate;
  expect('rate' in Account).toBe(false);
  Object.defineProperty(Timed, 'extra', { value: 9 });
  expect(Timed.extra).toBe(9);
  expect(Reflect.get(Account, 'extra')).toBe(9);
  expect(Object.getOwnPropertyDescriptor(Timed, 'extra')?.configurable).toBe(false);
  expect(new Timed().target).toBe(Account);
  expect(new Child().target).toBe(Child);
  Object.freeze(Timed);
  expect(Object.isFrozen(Account)).toBe(true);
  expect(Object.isFrozen(Timed)).toBe(true);
});

test('async renders are timed until their promise settles', async () => {
  const render = wrapRender(async () => {
    await Promise.resolve();
    busyWait(30);
    return 'done';
  });

  await expect(render()).resolves.toBe('done');

  expect(recorded()).toEqual([expect.objectContaining({ renderCount: 1 })]);
  expect(recorded()![0].duration).toBeGreaterThanOrEqual(25);
});

test('render counts follow completed renders, in the order they finish', async () => {
  const release: (() => void)[] = [];
  const render = wrapRender(() => new Promise<void>((resolve) => release.push(resolve)));
  const first = render();
  const second = render();

  release[1]();
  await second;
  expect(recorded()![0].renderCount).toBe(1);
  release[0]();
  await first;
  expect(recorded()![0].renderCount).toBe(2);
});

test('only completed renders are timed: failures rethrow, suspensions retry', async () => {
  const boom = new Error('boom');
  expect(() =>
    wrapRender(() => {
      throw boom;
    })()
  ).toThrow(boom);
  await expect(wrapRender(() => Promise.reject(boom))()).rejects.toBe(boom);
  expect(recorded()).toBeUndefined();

  let attempts = 0;
  const render = wrapRender(() => {
    attempts += 1;
    if (attempts === 1) {
      throw Promise.resolve();
    }
    return 'done';
  });
  expect(() => render()).toThrow();
  expect(recorded()).toBeUndefined();
  expect(render()).toBe('done');
  expect(recorded()).toEqual([expect.objectContaining({ renderCount: 1 })]);
});

test('preserves this, captures, function metadata and the returned promise', async () => {
  const metadata = Symbol('Qwik');
  const closure = 2;
  const promise = Promise.resolve('ok');
  const fn = Object.assign(
    function (this: { value: number }, increment: number) {
      this.value += closure + increment;
      return promise;
    },
    { [metadata]: 'preserved' }
  );
  const wrapped = wrapRender(fn);
  const target = { value: 0, wrapped };
  expect(target.wrapped(3)).toBe(promise);
  expect(target.value).toBe(5);
  expect(wrapped[metadata]).toBe('preserved');
  await promise;
});

test('a subclass of an imported constructor keeps its own prototype', () => {
  const source = qwikComponentProxy.split('export {')[0];
  const wrapImport = runInThisContext(`(() => {
${source}
return __qwik_wrap_import__;
})()`);
  class Parent {}
  class Child extends wrapImport(() => Parent, 'Parent', 'parent.js', '$', 0) {}
  const child = new Child();
  expect(child).toBeInstanceOf(Child);
  expect(child).toBeInstanceOf(Parent);
});
