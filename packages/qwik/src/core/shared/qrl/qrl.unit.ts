import { $, qrl } from '@qwik.dev/core';
import { assert, assertType, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { getPlatform, setPlatform } from '../platform/platform';
import { createSerializationContext } from '../../../serializer';
import { parseQRL, qrlToString } from '../serdes/index';
import { _regSymbol, inlinedQrl } from './qrl';
import { _captures, createQRL, withCaptures } from './qrl-class';
import { getFunctionOrResolve } from '../../utils/qrl';
import { _qrlSync, type QRL } from './qrl.public';
import { getFailedImportSymbol, isQrlImportError, isSyncQrl, qrlOfBody } from './qrl-utils';
import { allocate } from '../serdes/allocate';
import { TypeIds } from '../serdes/constants';

function matchProps(obj: any, properties: Record<string, any>) {
  for (const [key, value] of Object.entries(properties)) {
    assert.deepEqual(obj[key], value, `${obj[key]} !== ${value}`);
  }
}

function matchDeltaCaptures(obj: any, qrlString: string) {
  assert.deepEqual(obj.$captures$, qrlString);
}

describe('types', () => {
  // double function because we test at typecheck time
  test('matching', () => () => {
    const fakeStr = true as any as QRL<'hello'>;
    expectTypeOf(fakeStr).not.toBeAny();
    assertType<() => Promise<string>>(fakeStr.resolve);
    const fooFn = (hi: boolean) => 'foo';
    const fakeFn = true as any as QRL<typeof fooFn>;
    expectTypeOf(fakeFn).not.toBeAny();
    assertType<(hi: boolean) => Promise<string>>(fakeFn);
  });
  test('inferring', () => () => {
    const myWrapper = (fn: QRL<(hi: boolean) => string>) => fn(true);
    const result = myWrapper(
      $((hi) => {
        expectTypeOf(hi).toEqualTypeOf<boolean>();
        return 'hello';
      })
    );
    expectTypeOf(result).toEqualTypeOf<Promise<string>>();
    const myPropsWrapper = (props: { fn: QRL<(hi: boolean) => string> }) => props.fn(true);
    const propsResult = myPropsWrapper({
      fn: $((hi) => {
        expectTypeOf(hi).toEqualTypeOf<boolean>();
        return 'hello';
      }),
    });
    expectTypeOf(propsResult).toEqualTypeOf<Promise<string>>();
  });
});

describe('serialization', () => {
  test('marks a synchronous TypeError from the import as a failed download', async () => {
    const error = new TypeError('Failed to fetch dynamically imported module');
    const qrl = createQRL('chunk', 'handler', null, () => {
      throw error;
    });
    await expect(qrl.resolve()).rejects.toBe(error);
    assert.isTrue(isQrlImportError(error));
  });

  test.each(['#handler-key', 17])('resolves a resumed sync QRL with key %s', async (payload) => {
    const key = typeof payload === 'string' ? payload.slice(1) : String(payload);
    const handler = vi.fn(() => 'handled');
    const container = {
      element: {
        getAttribute: () => 'sync-test',
        ownerDocument: { 'qFuncs_sync-test': { [key]: handler } },
      },
    } as any;
    const qrl = await allocate(container, TypeIds.QRL, payload);
    assert.equal(qrl.$symbol$, key);
    assert.isTrue(isSyncQrl(qrl));

    assert.equal(await qrl(), 'handled');
    assert.equal(handler.mock.calls.length, 1);
  });

  test('should parse', () => {
    matchProps(parseQRL('./chunk#default'), {
      $chunk$: './chunk',
      $symbol$: 'default',
      resolved: undefined,
    });
    matchProps(parseQRL('./chunk#mySymbol'), {
      $chunk$: './chunk',
      $symbol$: 'mySymbol',
    });
    matchProps(parseQRL('./chunk#mySymbol'), {
      $chunk$: './chunk',
      $symbol$: 'mySymbol',
    });
    matchProps(parseQRL('./chunk#s1'), {
      $chunk$: './chunk',
      $symbol$: 's1',
      $captures$: undefined,
    });
    matchProps(parseQRL('./chunk#s1#1 2'), {
      $chunk$: './chunk',
      $symbol$: 's1',
    });
    matchDeltaCaptures(parseQRL('./chunk#s1#1 2'), '1 2');
    matchProps(parseQRL('./chunk##1 2'), {
      $chunk$: './chunk',
    });
    matchDeltaCaptures(parseQRL('./chunk##1 2'), '1 2');
    matchProps(parseQRL('./path#symbol#2'), {
      $chunk$: './path',
      $symbol$: 'symbol',
    });
    matchDeltaCaptures(parseQRL('./path#symbol#2'), '2');
    matchProps(
      parseQRL(
        '/src/path%2d/foo_symbol.js?_qrl_parent=/home/user/project/src/path/foo.js#symbol#2'
      ),
      {
        $chunk$: '/src/path%2d/foo_symbol.js?_qrl_parent=/home/user/project/src/path/foo.js',
        $symbol$: 'symbol',
      }
    );
    matchDeltaCaptures(
      parseQRL(
        '/src/path%2d/foo_symbol.js?_qrl_parent=/home/user/project/src/path/foo.js#symbol#2'
      ),
      '2'
    );
  });

  test('a keyed sync qrl serializes the compiler-provided source', () => {
    const serializationContext = createSerializationContext(null, () => '');
    const handler = _qrlSync(
      (event: Event) => event.preventDefault(),
      'key',
      'e=>e.preventDefault()'
    );

    assert.equal(qrlToString(serializationContext, handler as never), '#key');
    assert.equal(serializationContext.$pendingSyncFns$.get('key'), 'e=>e.preventDefault()');
  });

  test('serialize qrls', () => {
    const serializationContext = createSerializationContext(null, () => '');
    assert.equal(
      qrlToString(serializationContext, createQRL('./chunk', '', null, null, null)),
      'chunk#'
    );
    assert.equal(
      qrlToString(serializationContext, createQRL('./c', 's1', null, null, null)),
      'c#s1'
    );
    assert.equal(qrlToString(serializationContext, createQRL('./c', 's1', null, null, [])), 'c#s1');
    assert.equal(
      qrlToString(serializationContext, createQRL('./c', 's1', null, null, [{}, {}])),
      'c#s1#0 1'
    );
    assert.equal(
      qrlToString(
        serializationContext,
        createQRL('src/routes/[...index]/a+b/c?foo', 's1', null, null, [{}, {}])
      ),
      'src/routes/[...index]/a+b/c?foo#s1#2 1'
    );
  });

  test('resolves a preload chunk without registering captures', () => {
    const context = createSerializationContext(null, () => '');
    context.$qrlMapper$ = (symbol) => [symbol, './mapped.js'];
    const handler = createQRL('./original.js', 'preload', null, null, [{}]);
    assert.equal(qrlToString(context, handler, 'chunk'), 'mapped.js');
    assert.equal(context.$roots$.length, 0);
  });

  test('should store resolved value', async () => {
    const q = qrl(() => Promise.resolve({ hi: 'hello' }), 'hi');
    assert.equal(q.resolved, undefined);
    await q.resolve();
    assert.equal(q.resolved, 'hello');
  });
});

describe('createQRL', () => {
  test('should create QRL', () => {
    const q = createQRL('chunk', 'symbol', 'resolved', null, null);
    matchProps(q, {
      $chunk$: 'chunk',
      $symbol$: 'symbol',
      resolved: 'resolved',
    });
  });
  test('should mark moved captures without cloning', () => {
    const q = createQRL('chunk', 'symbol', 'resolved', null, null);
    assert.strictEqual(q.m(), q);
    assert.equal(q.$hasMovedCaptures$, true);
    assert.equal(q.w([]).$hasMovedCaptures$, true);
  });
  test('should have .resolved: given scalar', async () => {
    const q = createQRL('chunk', 'symbol', 'resolved', null, null);
    assert.equal(q.resolved, 'resolved');
  });
  test('should have .resolved: given promise for scalar', async () => {
    const q = createQRL('chunk', 'symbol', Promise.resolve('resolved'), null, null);
    assert.equal(q.resolved, undefined);
    assert.equal(await q.resolve(), 'resolved');
    assert.equal(q.resolved, 'resolved');
  });
  test('should have .resolved: promise for scalar', async () => {
    const q = createQRL(
      'chunk',
      'symbol',
      null,
      () => Promise.resolve({ symbol: 'resolved' }),
      null
    );
    assert.equal(q.resolved, undefined);
    assert.equal(await q.resolve(), 'resolved');
    assert.equal(q.resolved, 'resolved');
  });

  test('should log a failed chunk only once per container', async () => {
    const firstError = new Error('first failure');
    const secondError = new Error('second failure');
    const thirdError = new Error('third failure');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const previousPlatform = getPlatform();
    const importSymbol = vi
      .fn()
      .mockRejectedValueOnce(firstError)
      .mockRejectedValueOnce(secondError)
      .mockRejectedValueOnce(thirdError);
    setPlatform({ ...previousPlatform, isServer: false, importSymbol });

    try {
      const firstContainer = { element: {} } as any;
      const secondContainer = { element: {} } as any;
      const firstQrl = createQRL('chunk', 'first', null, null, null, firstContainer);
      const secondQrl = createQRL('chunk', 'second', null, null, null, firstContainer);
      const thirdQrl = createQRL('chunk', 'third', null, null, null, secondContainer);

      const results = await Promise.allSettled([
        firstQrl.resolve(),
        secondQrl.resolve(),
        thirdQrl.resolve(),
      ]);

      assert.deepEqual(results, [
        { status: 'rejected', reason: firstError },
        { status: 'rejected', reason: secondError },
        { status: 'rejected', reason: thirdError },
      ]);
      assert.equal(consoleError.mock.calls.length, 2);
      assert.deepEqual(consoleError.mock.calls[0], ['qrl first failed to load', firstError]);
      assert.deepEqual(consoleError.mock.calls[1], ['qrl third failed to load', thirdError]);
    } finally {
      setPlatform(previousPlatform);
      consoleError.mockRestore();
    }
  });

  test('should not deduplicate failed chunks on the server', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const previousPlatform = getPlatform();
    const importSymbol = vi.fn().mockRejectedValue(new Error('failure'));
    setPlatform({ ...previousPlatform, isServer: true, importSymbol });

    try {
      const container = { element: {} } as any;
      const firstQrl = createQRL('server-chunk', 'first', null, null, null, container);
      const secondQrl = createQRL('server-chunk', 'second', null, null, null, container);

      await Promise.allSettled([firstQrl.resolve(), secondQrl.resolve()]);

      assert.equal(consoleError.mock.calls.length, 2);
    } finally {
      setPlatform(previousPlatform);
      consoleError.mockRestore();
    }
  });

  const fn = () => 'hi';
  test('should have .resolved: given function without captures', async () => {
    const q = createQRL('chunk', 'symbol', fn, null, null);
    assert.equal(q.resolved, fn);
  });
  test('should have .resolved: given promise for function without captures', async () => {
    const q = createQRL('chunk', 'symbol', Promise.resolve(fn), null, null);
    assert.equal(q.resolved, undefined);
    assert.equal(await q.resolve(), fn);
    assert.equal(q.resolved, fn);
  });
  test('should have .resolved: promise for function without captures', async () => {
    const q = createQRL('chunk', 'symbol', null, () => Promise.resolve({ symbol: fn }), null);
    assert.equal(q.resolved, undefined);
    assert.equal(await q.resolve(), fn);
    assert.equal(q.resolved, fn);
  });

  const capFn = () => _captures;
  test('should have .resolved: given function with captures', async () => {
    const q = createQRL('chunk', 'symbol', capFn, null, ['hi']);
    assert.isDefined(q.resolved);
    assert.notEqual(q.resolved, capFn);
    assert.deepEqual(q.resolved!(), ['hi']);
  });
  test('should have .resolved: given promise for function with captures', async () => {
    const q = createQRL('chunk', 'symbol', Promise.resolve(capFn), null, ['hi']);
    assert.equal(q.resolved, undefined);
    assert.deepEqual(await q(), ['hi']);
    assert.notEqual(q.resolved, capFn);
    assert.deepEqual(q.resolved!(), ['hi']);
  });
  test('should have .resolved: promise for function with captures', async () => {
    const q = createQRL<Function>(
      'chunk',
      'symbol',
      null,
      () => Promise.resolve({ symbol: capFn }),
      ['hi']
    );
    assert.equal(q.resolved, undefined);
    assert.deepEqual(await q(), ['hi']);
    assert.notEqual(q.resolved, capFn);
    assert.deepEqual(q.resolved!(), ['hi']);
  });

  test('should restore serialized captures before resolving', async () => {
    const container = {
      restoreCaptures: async (ids: string) => ids.split(' ').map((id) => `capture-${id}`),
    } as any;
    const q = createQRL<Function>(
      'chunk',
      'symbol',
      null,
      () => Promise.resolve({ symbol: () => _captures }),
      '0 1',
      container
    );

    const resolved = await q.resolve(container);

    assert.deepEqual(q.$captures$, ['capture-0', 'capture-1']);
    assert.deepEqual(resolved(), ['capture-0', 'capture-1']);
    assert.deepEqual(q.resolved!(), ['capture-0', 'capture-1']);
  });

  test('getCaptured restores captures without loading the symbol', async () => {
    const restoreCaptures = vi.fn(async () => ['capture']);
    const loadSymbol = vi.fn(() => Promise.resolve({ symbol: () => null }));
    const q = createQRL('chunk', 'symbol', null, loadSymbol, '0', {
      restoreCaptures,
    } as any);

    assert.deepEqual(await q.getCaptured(), ['capture']);
    assert.deepEqual(restoreCaptures.mock.calls, [['0']]);
    assert.equal(loadSymbol.mock.calls.length, 0);
  });
});

describe('getFunctionOrResolve without capture binding', () => {
  test('preserves the default asynchronous result for a null resolved value', async () => {
    const qrl = createQRL<unknown>('chunk', 'value');
    qrl.resolved = null;
    const result = getFunctionOrResolve(qrl);
    assert.instanceOf(result, Promise);
    assert.isNull(await result);
  });

  test('waits for the body and captures without binding the public value', async () => {
    let restore!: (captures: string[]) => void;
    const restoreCaptures = vi.fn(() => new Promise<string[]>((resolve) => (restore = resolve)));
    const body = () => _captures;
    assert.equal(getFunctionOrResolve(body, undefined, false), body);
    const qrl = createQRL('chunk', 'body', null, async () => ({ body }), '0', {
      restoreCaptures,
    } as any);
    let settled = false;
    const loading = Promise.resolve(getFunctionOrResolve(qrl, undefined, false)).then((fn) => {
      settled = true;
      return fn;
    });
    await Promise.resolve();
    await Promise.resolve();
    assert.isFalse(settled);
    restore(['scope']);
    assert.equal(await loading, body);
    assert.deepEqual(qrl.$captures$, ['scope']);
    assert.isUndefined(qrl.resolved);
    assert.equal(getFunctionOrResolve(qrl, undefined, false), body);

    const bound = await qrl.resolve();
    assert.notEqual(bound, body);
    assert.deepEqual(bound(), ['scope']);
    assert.equal(getFunctionOrResolve(qrl, undefined, false), bound);
    assert.equal(getFunctionOrResolve(qrl), bound);
    assert.equal(restoreCaptures.mock.calls.length, 1);
  });

  test('uses the sync QRL loader without allocating a public wrapper', async () => {
    const body = () => 7;
    const container = {
      element: {
        getAttribute: () => 'raw-sync-test',
        ownerDocument: { 'qFuncs_raw-sync-test': { key: body } },
      },
    } as any;
    const qrl = await allocate(container, TypeIds.QRL, '#key');

    assert.equal(await getFunctionOrResolve(qrl, undefined, false), body);
    assert.equal(getFunctionOrResolve(qrl, undefined, false), body);
    assert.isUndefined(qrl.resolved);
    assert.equal(await qrl(), 7);
  });

  test('keeps concurrent public resolutions bound to the same cached function', async () => {
    const qrl = createQRL('chunk', 'body', null, async () => ({ body: () => _captures }), [
      'scope',
    ]);
    const [first, second] = await Promise.all([qrl.resolve(), qrl.resolve()]);
    assert.equal(first, second);
    assert.equal(first, qrl.resolved);
    assert.deepEqual(first(), ['scope']);
  });

  test('preserves the public capture snapshot across an asynchronous load', async () => {
    const qrl = createQRL(
      'chunk',
      'body',
      Promise.resolve(() => _captures),
      null,
      ['first']
    );
    const resolving = qrl.resolve();
    (qrl as { $captures$: (typeof qrl)['$captures$'] }).$captures$ = ['second'];

    assert.deepEqual((await resolving)(), ['first']);
  });
});

describe('inlinedQrl', () => {
  test('should recover symbol from registry', async () => {
    const symbol = () => 'hello';
    // The optimizer normally injects the _regSymbol call here
    inlinedQrl(_regSymbol(symbol, '123'), 'mySymbol_123');
    const otherQrl = inlinedQrl(null, 'mySymbol_123');
    await otherQrl.resolve();
    assert.equal(otherQrl.resolved, symbol);
  });
});

describe('w (with captures)', () => {
  const capFn = () => _captures;

  test('should wrap a direct function with captures', () => {
    const fn = (suffix: string) => [_captures, suffix] as const;
    const wrapped = withCaptures(fn, ['direct']);

    assert.notEqual(wrapped, fn);
    assert.deepEqual(wrapped('call'), [['direct'], 'call']);
  });

  test('should preserve this and arbitrary arguments', () => {
    const fn = function (this: { prefix: string }, ...values: string[]) {
      return [this.prefix, _captures, ...values];
    };
    const wrapped = withCaptures(fn, ['direct']);

    assert.deepEqual(wrapped.call({ prefix: 'ctx' }, 'a', 'b', 'c'), [
      'ctx',
      ['direct'],
      'a',
      'b',
      'c',
    ]);
  });

  test('a qrl with captures on a loaded body is the qrl its resolved body points back to', () => {
    const qrl = createQRL('chunk', 'symbol', capFn, null).w(['row']);
    assert.strictEqual(qrlOfBody(qrl.resolved), qrl);
  });

  test('should share the same LazyRef', () => {
    const q1 = createQRL('chunk', 'symbol', capFn, null, ['a']);
    const q2 = q1.w(['b']);
    assert.strictEqual(q1.$lazy$, q2.$lazy$);
  });

  test('should create a new QRL with different captures', () => {
    const q1 = createQRL('chunk', 'symbol', capFn, null, ['a']);
    const q2 = q1.w(['b', 'c']);
    assert.deepEqual(q1.resolved!(), ['a']);
    assert.deepEqual(q2.resolved!(), ['b', 'c']);
  });

  test('should not affect the original QRL', () => {
    const q1 = createQRL('chunk', 'symbol', capFn, null, ['original']);
    q1.w(['changed']);
    assert.deepEqual(q1.resolved!(), ['original']);
  });

  test('should preserve chunk and symbol', () => {
    const q1 = createQRL('chunk', 'symbol', capFn, null, ['a']);
    const q2 = q1.w(['b']);
    assert.equal(q2.$chunk$, 'chunk');
    assert.equal(q2.$symbol$, 'symbol');
    assert.equal(q2.$hash$, q1.$hash$);
  });

  test('should resolve independently with its own captures', async () => {
    const q1 = createQRL<Function>(
      'chunk',
      'symbol',
      null,
      () => Promise.resolve({ symbol: capFn }),
      ['first']
    );
    const q2 = q1.w(['second']);

    assert.equal(q1.resolved, undefined);
    assert.equal(q2.resolved, undefined);

    assert.deepEqual(await q1(), ['first']);
    assert.deepEqual(await q2(), ['second']);
  });

  test('should work with no captures', () => {
    const fn = () => 'hi';
    const q1 = createQRL('chunk', 'symbol', fn, null, ['a']);
    const q2 = q1.w(null);
    assert.equal(q2.resolved, fn);
  });

  test('should be callable', async () => {
    const q1 = createQRL('chunk', 'symbol', capFn, null, ['a']);
    const q2 = q1.w(['hello', 'world']);
    assert.deepEqual(await q2(), ['hello', 'world']);
  });

  test('should resolve immediately when LazyRef already loaded', async () => {
    const q1 = createQRL('chunk', 'symbol', capFn, null, ['a']);
    // q1 is resolved synchronously because capFn is provided directly
    assert.isDefined(q1.resolved);
    // LazyRef.$ref$ is populated, so w should resolve sync too
    const q2 = q1.w(['b']);
    assert.isDefined(q2.resolved);
    assert.deepEqual(q2.resolved!(), ['b']);
  });
});

describe('QRL import errors', () => {
  const rejectImport = async (failure: unknown) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const handler = qrl(() => Promise.reject(failure), 's_failedImport');
      await expect(handler.resolve()).rejects.toBe(failure);
    } finally {
      errorSpy.mockRestore();
    }
  };

  test.each([
    ['a TypeError', new TypeError('import failed'), true],
    ['a frozen TypeError', Object.freeze(new TypeError('import failed')), true],
    ['an Error', new Error('chunk boom'), false],
    ['an object', {}, false],
    ['a function', () => {}, false],
    ['null', null, false],
    ['undefined', undefined, false],
    ['a string', 'import failed', false],
    ['a number', 42, false],
    ['a boolean', false, false],
    ['a symbol', Symbol('import failed'), false],
  ])('preserves %s rejection and only tags a TypeError', async (_, failure, tagged) => {
    expect(isQrlImportError(failure)).toBe(false);
    await rejectImport(failure);
    expect(isQrlImportError(failure)).toBe(tagged);
  });

  test("remembers which qrl failed: a rejected import of s_failedImport gives getFailedImportSymbol 's_failedImport'", async () => {
    const failure = new TypeError('Failed to fetch dynamically imported module');
    await rejectImport(failure);
    expect(getFailedImportSymbol(failure)).toBe('s_failedImport');
  });

  test('tags any rejection on the server: an Error with plugin metadata is a failed download there', async () => {
    const failure = Object.assign(new Error('module transform failed'), { plugin: 'vite:oxc' });
    const previousPlatform = getPlatform();
    setPlatform({ ...previousPlatform, isServer: true });
    try {
      await rejectImport(failure);
    } finally {
      setPlatform(previousPlatform);
    }
    expect(isQrlImportError(failure)).toBe(true);
  });

  test.each([false, true])(
    'does not tag errors from resolved handlers (async: %s)',
    async (isAsync) => {
      const failure = new Error('handler boom');
      const handler = qrl(
        () =>
          Promise.resolve({
            s_handler: () => {
              if (isAsync) {
                return Promise.reject(failure);
              }
              throw failure;
            },
          }),
        's_handler'
      );

      await expect(handler()).rejects.toBe(failure);
      expect(isQrlImportError(failure)).toBe(false);
    }
  );
});

describe('binding this', () => {
  test('should bind this', async () => {
    const myQrlFn = $(function (this: any, value: string) {
      return this.prefix + value;
    });
    const boundQrl = myQrlFn.bind({ prefix: 'Hello ' });
    const result = await boundQrl('World!');
    assert.equal(result, 'Hello World!');
  });

  test('should bind this even when not yet resolved', async () => {
    const myQrlFn = qrl(
      () =>
        Promise.resolve().then(() => ({
          world123(this: any, value: string) {
            return this.prefix + value;
          },
        })),
      'world123'
    );
    const boundQrl = myQrlFn.bind({ prefix: 'Hello ' });
    const result = await boundQrl('World!');
    assert.equal(result, 'Hello World!');
  });
});
