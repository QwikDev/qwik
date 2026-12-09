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
  return { internal: { core } };
}

test.each(['browser', 'deno', 'edge-light', 'node'])(
  'selects ALS for the %s bundle',
  async (runtime) => {
    const result = await build({
      stdin: {
        contents:
          "export { _getAsyncLocalStorage, getLocale, withLocale } from '@qwik.dev/core/internal';",
        resolveDir: process.cwd(),
      },
      bundle: true,
      platform: runtime === 'node' ? 'node' : 'browser',
      conditions: [runtime],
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
      Deno: runtime === 'deno' ? fakeDeno() : undefined,
    });

    const { _getAsyncLocalStorage, withLocale, getLocale } = module.exports;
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

    if (runtime === 'deno') {
      // The shim is standalone, without node:async_hooks in the deno bundle.
      expect(result.outputFiles[0].text).not.toContain('node:async_hooks');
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
  }
);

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
