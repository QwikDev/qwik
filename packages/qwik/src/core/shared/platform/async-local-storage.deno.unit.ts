import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

// Stub Deno.internal.core with the async-context semantics observed on Deno.
function stubDenoCore() {
  let context: Record<number, unknown> | undefined;
  let nextId = 0;
  class FakeAsyncVariable {
    #id = nextId++;
    enter(value: unknown) {
      const previous = context;
      context = { ...context, [this.#id]: value };
      return previous;
    }
    get() {
      return context?.[this.#id];
    }
  }
  const core = {
    getAsyncContext: () => context,
    setAsyncContext: (ctx: unknown) => {
      context = ctx as Record<number, unknown> | undefined;
    },
    AsyncVariable: FakeAsyncVariable,
  };
  // Real Deno exposes internals as Deno[Deno.internal].core with Deno.internal being a symbol.
  const denoInternal = Symbol('Deno.internal');
  vi.stubGlobal('Deno', { internal: denoInternal, [denoInternal]: { core } });
}

test('returns options.defaultValue when no store is entered', async () => {
  stubDenoCore();
  const { AsyncLocalStorage } = await import('./async-local-storage.deno');
  const fallback = { locale: 'en' };
  const als = new AsyncLocalStorage({ defaultValue: fallback });
  expect(als.getStore()).toBe(fallback);
});

test('run() and enterWith() stores shadow the default value', async () => {
  stubDenoCore();
  const { AsyncLocalStorage } = await import('./async-local-storage.deno');
  const fallback = { locale: 'en' };
  const als = new AsyncLocalStorage({ defaultValue: fallback });
  const store = { locale: 'pl' };
  expect(als.run(store, () => als.getStore())).toBe(store);
  expect(als.run(undefined, () => als.getStore())).toBeUndefined();
  expect(als.run(null, () => als.getStore())).toBeNull();
  expect(als.getStore()).toBe(fallback);
  als.enterWith(store);
  expect(als.getStore()).toBe(store);
});

test('exit() runs without a store even with a default value', async () => {
  stubDenoCore();
  const { AsyncLocalStorage } = await import('./async-local-storage.deno');
  const fallback = { locale: 'en' };
  const als = new AsyncLocalStorage({ defaultValue: fallback });
  const store = { locale: 'pl' };
  als.run(store, () => {
    expect(als.getStore()).toBe(store);
    als.exit(() => {
      expect(als.getStore()).toBeUndefined();
    });
    expect(als.getStore()).toBe(store);
  });
  expect(als.getStore()).toBe(fallback);
});
