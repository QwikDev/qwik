import { build } from 'esbuild';
import { AsyncLocalStorage } from 'node:async_hooks';
import { runInNewContext } from 'node:vm';
import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** A stand-in for Deno's internal async context, backed by node's AsyncLocalStorage. */
function fakeDeno() {
  const context = new AsyncLocalStorage<Map<unknown, unknown>>();
  class FakeAsyncVariable {
    enter(value: unknown) {
      const previous = new Map(context.getStore());
      context.enterWith(new Map(previous).set(this, value));
      return previous;
    }
    get() {
      return context.getStore()?.get(this);
    }
  }
  const core = {
    AsyncVariable: FakeAsyncVariable,
    setAsyncContext(previous: Map<unknown, unknown> | undefined) {
      context.enterWith(previous ?? new Map());
    },
  };
  const internal = Symbol('Deno.internal');
  return { internal, [internal]: { core } };
}

async function loadInternalBundle(condition: string, globals: Record<string, unknown> = {}) {
  const result = await build({
    stdin: {
      contents:
        "export { _getAsyncLocalStorage, getLocale, withLocale } from '@qwik.dev/core/internal';",
      resolveDir: process.cwd(),
    },
    bundle: true,
    platform: condition === 'node' ? 'node' : 'browser',
    conditions: [condition],
    external: ['node:async_hooks'],
    format: 'cjs',
    target: 'es2020',
    write: false,
    // The repo tsconfig maps @qwik.dev/core to src, which would duplicate core's self-import.
    tsconfigRaw: '{}',
    define: { __EXPERIMENTAL__: '{}', 'import.meta.hot': 'false', 'import.meta.env': '{}' },
  });
  const module = { exports: {} as typeof import('@qwik.dev/core/internal') };
  const require = vi.fn((id: string) => {
    expect(id).toBe('node:async_hooks');
    return { AsyncLocalStorage };
  });
  runInNewContext(result.outputFiles[0].text, {
    module,
    require,
    TextEncoder,
    TextDecoder,
    URL,
    ...globals,
  });
  return { ...module.exports, require };
}

test.each(['browser', 'edge-light', 'node'])('selects ALS for the %s bundle', async (runtime) => {
  const { _getAsyncLocalStorage, withLocale, getLocale, require } =
    await loadInternalBundle(runtime);
  if (runtime === 'browser') {
    expect(_getAsyncLocalStorage()).toBeUndefined();
    expect(require).not.toHaveBeenCalled();
    await withLocale('zh-CN', async () => {
      expect(getLocale()).toBe('zh-CN');
      await Promise.resolve();
      expect(getLocale()).toBe('zh-CN');
    });
    await expect(
      withLocale('zh-CN', async () => {
        await Promise.resolve();
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');
    expect(getLocale('outside')).toBe('outside');
    return;
  }

  expect(_getAsyncLocalStorage()).toBe(AsyncLocalStorage);
  expect(require).toHaveBeenCalledOnce();
  await Promise.all(
    ['pl', 'en'].map((locale) =>
      withLocale(locale, async () => {
        await Promise.resolve();
        expect(getLocale()).toBe(locale);
      })
    )
  );
});

test('uses node:async_hooks in the deno bundle when Deno has Node compatibility, as on Deno 2', async () => {
  const { _getAsyncLocalStorage } = await loadInternalBundle('deno', {
    Deno: fakeDeno(),
    process: {
      getBuiltinModule: (id: string) =>
        id === 'node:async_hooks' ? { AsyncLocalStorage } : undefined,
    },
  });
  expect(_getAsyncLocalStorage()).toBe(AsyncLocalStorage);
});

test("falls back to Deno's internal async context in the deno bundle without Node compatibility, as on Deno forks", async () => {
  const { _getAsyncLocalStorage, withLocale, getLocale, require } = await loadInternalBundle(
    'deno',
    { Deno: fakeDeno() }
  );
  expect(require).not.toHaveBeenCalled();
  const als = new (_getAsyncLocalStorage()!)();
  expect(als.getStore()).toBeUndefined();
  expect(als.run('in', (suffix) => `${als.getStore()}-${suffix}`, 'sync')).toBe('in-sync');
  expect(als.getStore()).toBeUndefined();
  als.enterWith('sticky');
  expect(als.getStore()).toBe('sticky');
  await Promise.all(
    ['pl', 'en'].map((locale) =>
      withLocale(locale, async () => {
        expect(getLocale()).toBe(locale);
        await Promise.resolve();
        expect(getLocale()).toBe(locale);
      })
    )
  );
  expect(getLocale('outside')).toBe('outside');
});

test("returns no AsyncLocalStorage in the deno bundle when Deno's internals are unreachable, as on a fork that hides them", async () => {
  const { _getAsyncLocalStorage } = await loadInternalBundle('deno', { Deno: {} });
  expect(_getAsyncLocalStorage()).toBeUndefined();
});

test('preserves concurrent locales without process.getBuiltinModule', async () => {
  vi.resetModules();
  vi.stubGlobal('process', { ...process, getBuiltinModule: undefined });
  const { getLocale, withLocale } = await import('../../use/use-locale');

  await Promise.all(
    ['pl', 'en'].map((locale) =>
      withLocale(locale, async () => {
        expect(getLocale()).toBe(locale);
        await Promise.resolve();
        expect(getLocale()).toBe(locale);
      })
    )
  );
  expect(getLocale('outside')).toBe('outside');
});
