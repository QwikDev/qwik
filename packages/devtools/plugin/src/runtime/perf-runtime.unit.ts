import { afterEach, describe, expect, test, vi } from 'vitest';
import type { QwikPerfStoreRemembered } from '@qwik.dev/devtools/kit';
import { __qwik_install_perf_runtime__ } from './installers';

const keys = {
  ssrPerfStoreKey: '__TEST_SSR_PERF__',
  ssrPerfIndexKey: '__TEST_SSR_PERF_INDEX__',
  ssrPerfCountKey: '__TEST_SSR_PERF_COUNT__',
  ssrPerfIdKey: '__TEST_SSR_PERF_ID__',
};
const store = process as unknown as Record<string, unknown>;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const key of Object.values(keys)) {
    delete store[key];
  }
});

const installRuntime = () =>
  __qwik_install_perf_runtime__({
    ...keys,
    defaultPerfStore: { ssr: [], csr: [] },
    devtoolsGlobalKey: '__TEST_DEVTOOLS__',
    globalVersion: 1,
    hookKey: 'hook',
    pageMessageSource: 'test',
    perfStoreKey: 'perf',
    renderEventType: 'render',
    executionsUpdate: 'test-executions',
    csrPhase: 'csr',
    ssrPhase: 'ssr',
  });

const symbol = 'Cart_component_abc';
const path = 'src/cart.tsx_Cart_component_abc.js';

test('server render counts exclude the component setup call', () => {
  const wrap = installRuntime();
  const render = wrap(() => 'cart', symbol, path);

  expect(store[keys.ssrPerfStoreKey]).toBeUndefined();
  render();
  expect(store[keys.ssrPerfStoreKey]).toEqual([
    expect.objectContaining({ component: symbol, ssrCount: 1 }),
  ]);
});

test('a later component setup keeps the recorded server render', () => {
  const wrap = installRuntime();
  wrap(() => 'cart', symbol, path)();
  wrap(() => 'cart', symbol, path);
  expect(store[keys.ssrPerfStoreKey]).toEqual([
    expect.objectContaining({ component: symbol, ssrCount: 1 }),
  ]);
});

function client() {
  const postMessage = vi.fn();
  const dispatchEvent = vi.fn();
  const win = {
    dispatchEvent,
    postMessage,
    __TEST_DEVTOOLS__: {} as { perf: QwikPerfStoreRemembered },
  };
  vi.stubGlobal('window', win);
  const wrap = installRuntime();
  return { wrap, dispatchEvent, postMessage, perf: () => win.__TEST_DEVTOOLS__.perf };
}

describe('client execution history', () => {
  test('calls of 2, 4 and 6 ms produce three rows and a total of 12 ms', () => {
    const { wrap, postMessage, perf } = client();
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    const render = wrap((ms: number) => (time += ms), symbol, path, 'component$', 17);
    render(2);
    render(4);
    render(6);
    expect(perf().executions?.map((e) => e.duration)).toEqual([2, 4, 6]);
    expect(perf().csr).toEqual([
      expect.objectContaining({
        component: symbol,
        phase: 'csr',
        context: 'component$',
        version: 17,
        viteId: path,
        duration: 6,
        totalDuration: 12,
        renderCount: 3,
      }),
    ]);
    expect(postMessage).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(perf())).not.toContain('executions');
    expect(perf().ssr).toEqual([]);
  });

  test('updates the execution timeline for calls and clear, emits render only for completed components', () => {
    const { wrap, perf, dispatchEvent, postMessage } = client();
    wrap(() => 42, symbol, path, 'component$')();
    wrap(() => 42, 'click_xyz', path, 'onClick$')();
    wrap(() => 42, 'task_xyz', path, 'useTask$')();
    expect(() =>
      wrap(
        () => {
          throw new Error('failed');
        },
        symbol,
        path
      )()
    ).toThrow('failed');
    perf().clear!();
    expect(dispatchEvent).toHaveBeenCalledTimes(5);
    expect(
      dispatchEvent.mock.calls.every(
        ([event]) => event.type === 'test-executions' && event.detail === null
      )
    ).toBe(true);
    expect(postMessage).toHaveBeenCalledTimes(1);
  });

  test('overlapping promises keep their invocation IDs when the second finishes first', async () => {
    const { wrap, perf } = client();
    const release: (() => void)[] = [];
    const run = wrap(() => new Promise<void>((r) => release.push(r)), symbol, path);
    const a = run();
    const b = run();
    release[1]();
    await b;
    release[0]();
    await a;
    expect(perf().executions?.map((e) => e.id)).toEqual([2, 1]);
    expect(perf().csr[0].renderCount).toBe(2);
  });

  test('a late completion after clear cannot refill history', async () => {
    const { wrap, perf } = client();
    const run = wrap(async () => 42, symbol, path);
    await run();
    const pending = run();
    perf().clear!();
    expect(await pending).toBe(42);
    expect(perf().executions).toEqual([]);
    expect(perf().csr).toEqual([]);
    expect(perf().generation).toBe(1);
    await run();
    expect(perf().csr[0].renderCount).toBe(1);
  });

  test('a nested click keeps its own identity and the outer invocation', () => {
    const { wrap, perf } = client();
    const click = wrap(() => true, 'click_abc', path, 'onClick$');
    const outer = wrap(() => click(), symbol, path, 'component$');
    expect(outer()).toBe(true);
    expect(perf().executions?.map((e) => [e.id, e.context])).toEqual([
      [2, 'onClick$'],
      [1, 'component$'],
    ]);
    expect(perf().csr).toHaveLength(2);
  });

  test('records failures without storing arguments or rejection details, skips suspensions', async () => {
    const { wrap, perf, postMessage } = client();
    const fail = wrap(
      (value: unknown) => {
        throw value;
      },
      symbol,
      path
    );
    const reject = wrap((value: unknown) => Promise.reject(value), symbol, path);
    const secret = new Error('private input');
    expect(() => fail(secret)).toThrow(secret);
    await expect(reject(secret)).rejects.toBe(secret);
    const suspended = Promise.resolve();
    try {
      fail(suspended);
    } catch (e) {
      expect(e).toBe(suspended);
    }
    expect(perf().executions?.map((e) => e.outcome)).toEqual(['threw', 'rejected']);
    expect(JSON.stringify(perf().executions)).not.toContain('private input');
    expect(perf().csr).toEqual([]);
    expect(postMessage).not.toHaveBeenCalled();
  });

  test('observing a lazy thenable does not run its application code', async () => {
    const { wrap, perf } = client();
    const then = vi.fn((resolve: (value: number) => void) => resolve(42));
    const value = { then };
    const result = wrap(() => value, symbol, path)();
    expect(then).not.toHaveBeenCalled();
    expect(await result).toBe(42);
    expect(then).toHaveBeenCalledTimes(1);
    expect(perf().executions).toHaveLength(0);
  });

  test('an error in recording cannot change a successful application result', () => {
    const { wrap, postMessage } = client();
    postMessage.mockImplementation(() => {
      throw new Error('bridge unavailable');
    });
    expect(wrap(() => 42, symbol, path)()).toBe(42);
    vi.spyOn(performance, 'now').mockImplementation(() => {
      throw new Error('unavailable');
    });
    expect(wrap(() => 42, symbol, path)()).toBe(42);
  });
});

test('identifies a freshly imported module after HMR without logging its URL or an invocation', () => {
  const { wrap, perf } = client();
  wrap(() => null, symbol, path, 'component$', 42, 'https://app.test/' + path + '?private=input');
  expect(perf().bareModules?.get(path)).toBe(42);
  expect(perf().executions).toEqual([]);
  expect(JSON.stringify(perf())).not.toMatch(/private|input|bareModules/);
});
