import {
  $,
  _verifySerializable,
  componentQrl,
  createComputed$,
  createComputedQrl,
  createSerializer$,
  createSignal,
  isSignal,
  noSerialize,
  NoSerializeSymbol,
  SerializerSymbol,
  type AsyncSignal,
} from '@qwik.dev/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _deserialize, _EFFECT_BACK_REF, _fnSignal, _wrapProp } from '../../internal';
import { _serialize, createSerializationContext } from '../../../serializer';
import { isBinaryState } from './binary-state';
import { getPlatform, setPlatform } from '../platform/platform';
import type { SerializerSignalImpl } from '../../reactive-primitives/impl/serializer-signal-impl';
import { type SignalImpl } from '../../reactive-primitives/impl/signal-impl';
import type { WrappedSignalImpl } from '../../reactive-primitives/impl/wrapped-signal-impl';
import type { ComputedSignalImpl } from '../../reactive-primitives/impl/computed-signal-impl';
import {
  createStore,
  forceStoreEffects,
  getStoreHandler,
  unwrapStore,
} from '../../reactive-primitives/impl/store';
import { createAsyncSignal } from '../../reactive-primitives/signal-api';
import { SubscriptionData } from '../../reactive-primitives/subscription-data';
import {
  EffectProperty,
  EffectSubscription,
  ComputedSignalFlags,
  StoreFlags,
} from '../../reactive-primitives/types';
import { runTask, Task, TaskFlags } from '../../use/use-task';
import { createDocument } from '../../../testing/document';
import { getTestPlatform } from '../../../testing/platform';
import { stopWalkCheck } from '../../../testing/uncounted-writes.unit-util';
import { QError } from '../error/error';
import { SERIALIZABLE_STATE } from '../component.public';
import { _qrlWithChunk, _regSymbol, inlinedQrl } from '../qrl/qrl';
import { _capturesObj, createQRL, isQrlImportError, type QRLInternal } from '../qrl/qrl-class';
import { _qrlSync } from '../qrl/qrl.public';
import { isQrl, SYNC_QRL } from '../qrl/qrl-utils';
import { EMPTY_ARRAY, EMPTY_OBJ } from '../utils/flyweight';
import { OnRenderProp, QBackRefs } from '../utils/markers';
import { delay, retryOnPromise } from '../utils/promises';
import { Fragment } from '../jsx/jsx-runtime';
import { JSXNodeImpl } from '../jsx/jsx-node';
import { createPropsProxy, type PropsProxy } from '../jsx/props-proxy';
import { _OWNER, _PROPS_HANDLER } from '../utils/constants';
import { _constants, _typeIdNames, Constants, EMPTY_OBJECT_PAYLOAD, TypeIds } from './constants';
import { _dumpState } from './dump-state';
import { qrlToString } from './qrl-to-string';
import { preprocessState } from './preprocess-state';
import { peekRestoredRoot } from './deser-proxy';
import { _createDeserializeContainer, getObjectById } from './serdes.public';
import { SsrNode } from '../../../server/ssr-node';
import { VNodeDataFlag } from '../../../server/types';
import { OPEN_FRAGMENT, type VNodeData } from '../../../server/vnode-data';
import { _serializationWeakRef, shouldSkipComponentProps } from '../../../serializer/serialize';
import { SubscriptionPatch, SubscriptionPatchChannel } from './subscription-patch';
import type { AsyncSignalImpl } from '../../reactive-primitives/impl/async-signal-impl';
import type { DeserializeContainer } from '../types';
import { eagerDeserializeStateIterator, trackPreload } from './inflate';

const DEBUG = false;

const title = (typeId: TypeIds) => `${typeId} ${_typeIdNames[typeId]}`;

// Keep the tests in typeId order so it's easy to see if we missed one

/** For tests of the JSON state format, whichever format `_serialize` writes in this build. */
const serializeJson = async (data: unknown): Promise<string> => {
  const context = createSerializationContext(
    null,
    null,
    () => '',
    () => {},
    new WeakMap<any, any>()
  );
  context.$addRoot$(data);
  await context.$serialize$();
  return context.$writer$.toString();
};

describe('shared-serialization', () => {
  const shared1 = { shared: 1 };
  const shared2 = { shared: 2 };

  it('keeps a named property apart from the root its name starts with', async () => {
    const state = _createDeserializeContainer(JSON.parse(await serializeJson('first')))
      .$state$ as any;
    state['0note'] = 'label';
    state['00'] = 'other';
    expect(state['00']).toBe('other');
    expect(state[0]).toBe('first');
  });

  it('serializes in the format the build selects', async () => {
    expect(isBinaryState(await _serialize(1))).toBe(!!__EXPERIMENTAL__.binaryState);
  });

  it('reports missing streaming references with a Qwik error', async () => {
    const raw = JSON.parse(await serializeJson({ nested: { count: 0 } }));
    const container = _createDeserializeContainer(raw);
    container.$getObjectById$(0);
    const start = raw.length;
    raw.push(TypeIds.RootRef, '0 1');

    expect(() => preprocessState(raw, container, undefined, start)).toThrow(
      `Code(Q${QError.missingStreamingObjectRefs})`
    );
  });

  it.each([false, true])('does not cache references with root IDs (eager=%s)', async (eager) => {
    const shared = { nested: { count: 0 } };
    const raw = JSON.parse(
      await serializeRaw({ inline: { count: 1 }, shared, array: [shared] }, shared)
    );
    const container = _createDeserializeContainer(raw);
    container.$streamingObjectRefs$ = new WeakMap();
    if (eager) {
      const iterator = eagerDeserializeStateIterator(container, raw);
      while (!iterator.next().done) {
        // Complete eager resume before the late patch arrives.
      }
    }
    const shell = container.$getObjectById$(0) as {
      inline: { count: number };
      shared: { nested: { count: number } };
      array: unknown[];
    };
    expect(Object.keys(container.$streamingObjectRefs$.get(shell)!)).toEqual(['1', '5']);
    expect(container.$streamingObjectRefs$.has(shell.array)).toBe(false);
    const original = shell.inline;
    const nested = shell.shared.nested;
    original.count++;
    nested.count++;
    shell.shared.nested = { count: 100 };
    shell.array.length = 0;
    const start = raw.length;
    raw.push(TypeIds.RootRef, '0 1', TypeIds.RootRef, 1, TypeIds.RootRef, '1 1');
    container.$state$!.length = raw.length / 2;
    preprocessState(raw, container, undefined, start);
    expect(container.$getObjectById$(start / 2)).toBe(original);
    expect(original.count).toBe(2);
    expect(container.$getObjectById$(start / 2 + 1)).toBe(shell.shared);
    expect(container.$getObjectById$(start / 2 + 2)).toBe(nested);
    expect(nested.count).toBe(1);
  });

  it.each([false, true])('caches only references at original indexes (eager=%s)', async (eager) => {
    const callback = createQRL('/callback.js', 's_callback', () => 0);
    const raw = JSON.parse(
      await serializeJson({
        text: 'original text',
        amount: 12345678901234567890n,
        numbers: [1, 2, 3],
        values: [0, false, null, 'text', { count: 0 }, callback],
      })
    );
    const container = _createDeserializeContainer(raw);
    container.$streamingObjectRefs$ = new WeakMap();
    if (eager) {
      const iterator = eagerDeserializeStateIterator(container, raw);
      while (!iterator.next().done) {
        // Complete eager resume before the late patch arrives.
      }
    }
    const shell = container.$getObjectById$(0) as { numbers: number[]; values: unknown[] };
    const object = shell.values[4];
    const fn = shell.values[5];
    expect(Object.keys(container.$streamingObjectRefs$.get(shell)!)).toEqual(['5', '7']);
    expect(Object.keys(container.$streamingObjectRefs$.get(shell.values)!)).toEqual(['4', '5']);
    expect(container.$streamingObjectRefs$.has(shell.numbers)).toBe(false);
    expect(container.$streamingObjectRefs$.has(object as object)).toBe(false);
    shell.values.unshift('inserted');
    const start = raw.length;
    raw.push(TypeIds.RootRef, '0 7 4', TypeIds.RootRef, '0 7 5');
    container.$state$!.length = raw.length / 2;
    preprocessState(raw, container, undefined, start);
    expect(container.$getObjectById$(start / 2)).toBe(object);
    expect(container.$getObjectById$(start / 2 + 1)).toBe(fn);
  });

  it.each([false, true])(
    'resolves late nested refs after shell changes (eager=%s)',
    async (eager) => {
      const raw = JSON.parse(await serializeJson({ nested: [{ count: 0 }] }));
      const container = _createDeserializeContainer(raw);
      container.$streamingObjectRefs$ = new WeakMap();
      if (eager) {
        const iterator = eagerDeserializeStateIterator(container, raw);
        while (!iterator.next().done) {
          // Complete eager resume before the late patch arrives.
        }
      }
      const shell = container.$getObjectById$(0) as { nested: { count: number }[] };
      const original = shell.nested[0];
      original.count = 1;
      shell.nested.unshift({ count: 100 });

      raw.push(TypeIds.RootRef, '0 1 0');
      container.$state$!.length = raw.length / 2;
      preprocessState(raw, container, undefined, 2);

      const restored = container.$getObjectById$(1);
      expect(restored).toBe(original);
      expect(restored).toEqual({ count: 1 });
      expect(shell.nested).toEqual([{ count: 100 }, { count: 1 }]);
      expect(Object.keys(shell)).toEqual(['nested']);
    }
  );

  it('does not retain streaming object references outside streaming', async () => {
    const container = _createDeserializeContainer(
      JSON.parse(await serializeJson({ nested: [{ count: 0 }] }))
    );
    expect(container.$getObjectById$(0)).toEqual({ nested: [{ count: 0 }] });
    expect(container.$streamingObjectRefs$).toBeUndefined();
  });

  it('resolves shared references lazily while preserving local references', () => {
    const context = createTestSerializationContext();
    const shared = {};
    const local = {};
    const unknown = {};
    context.$addRoot$(local);
    const localRef = context.getSeenRef(local);
    context.$scope$ = {
      $includesSegment$() {
        return true;
      },
      $getSharedRef$(obj) {
        return obj === shared || obj === local ? { $index$: 42 } : undefined;
      },
    };

    expect(context.$roots$).toEqual([local]);
    expect(context.getSeenRef(unknown)).toBeUndefined();
    expect(context.getSeenRef(local)).toBe(localRef);
    const sharedRef = context.getSeenRef(shared);
    expect(sharedRef).toEqual({ $index$: 1 });
    expect(context.getSeenRef(shared)).toBe(sharedRef);
    expect(context.$roots$).toEqual([local, shared]);
  });

  it.each([
    { owner: undefined, active: true, expected: true },
    { owner: 1, active: true, expected: true },
    { owner: 2, active: true, expected: false },
    { owner: 2, active: false, expected: true },
  ])(
    'serializes subscriptions according to segment ownership: %j',
    async ({ owner, active, expected }) => {
      const context = createTestSerializationContext();
      if (active) {
        context.$scope$ = {
          $includesSegment$(ownerId) {
            return ownerId === undefined || ownerId === 1;
          },
        };
      } else {
        expect(Object.hasOwn(context, '$scope$')).toBe(false);
      }
      const effect = new EffectSubscription(createSignal('owned') as SignalImpl, '.');
      effect.$ssrSegmentId$ = owner;
      context.$addRoot$(new Set([effect, 'ordinary value']));
      await context.$serialize$();
      const [restored] = deserialize(JSON.parse(context.$writer$.toString())) as [Set<unknown>];
      expect(restored.size).toBe(expected ? 2 : 1);
      expect(restored.has('ordinary value')).toBe(true);
    }
  );

  it('does not traverse subscriptions belonging to another segment', async () => {
    const rootEffect = new EffectSubscription(createSignal('root') as SignalImpl, '.');
    const ownEffect = new EffectSubscription(createSignal('own') as SignalImpl, '.');
    const foreignEffect = new EffectSubscription(
      createSignal('foreign-segment') as SignalImpl,
      '.'
    );
    Object.assign(ownEffect, { $ssrSegmentId$: 1 });
    Object.assign(foreignEffect, { $ssrSegmentId$: 2 });
    const effects = new Set([rootEffect, ownEffect, foreignEffect]);
    const signal = createSignal(42) as SignalImpl;
    signal.$effects$ = effects;
    const backRefs = new Map([
      ['root', rootEffect],
      ['own', ownEffect],
      ['foreign', foreignEffect],
    ]);
    const context = createTestSerializationContext();
    context.$scope$ = {
      $includesSegment$(ownerId) {
        return ownerId !== 2;
      },
    };
    context.$addRoot$(signal);
    context.$addRoot$(effects);
    context.$addRoot$(backRefs);
    await context.$serialize$();
    const text = context.$writer$.toString();

    expect(text).not.toContain('foreign-segment');
    const [restoredSignal, restoredEffects, restoredBackRefs] = deserialize(JSON.parse(text)) as [
      SignalImpl,
      Set<EffectSubscription>,
      Map<string, EffectSubscription>,
    ];
    expect(restoredSignal.$effects$?.size).toBe(2);
    expect(restoredEffects.size).toBe(2);
    expect([...restoredBackRefs.keys()]).toEqual(['root', 'own']);
    expect(restoredSignal.$effects$?.has([...restoredEffects][1])).toBe(true);
    expect(effects.size).toBe(3);
    expect(backRefs.size).toBe(3);
    expect(Object.hasOwn(rootEffect, '$ssrSegmentId$')).toBe(false);
    expect(Object.hasOwn([...restoredEffects][1], '$ssrSegmentId$')).toBe(false);
  });

  describe('serialize types', () => {
    const dump = async (...value: any) =>
      _dumpState(await serialize(..._verifySerializable(value)));
    it(title(TypeIds.Plain), async () => {
      expect(await dump('hi', 123.456)).toMatchInlineSnapshot(`
        "
        0 {string} "hi"
        1 {number} 123.456
        (18 chars)"
      `);
      // make sure we're not serializing the same string twice
      expect(await dump(['long'], 'long')).toMatchInlineSnapshot(`
        "
        0 Array [
          RootRef 1
        ]
        1 {string} "long"
        (18 chars)"
      `);
    });
    it(title(TypeIds.RootRef), async () => {
      expect(await dump([shared1, shared1])).toMatchInlineSnapshot(`
        "
        0 Array [
          Object [
            {string} "shared"
            {number} 1
          ]
          RootRef 1
        ]
        1 RootRef "0 0"
        (36 chars)"
      `);
    });
    it(title(TypeIds.Constant), async () => {
      expect(await dump(..._constants)).toMatchInlineSnapshot(`
        "
        0 Constant undefined
        1 Constant null
        2 Constant true
        3 Constant false
        4 Constant ''
        5 Constant EMPTY_ARRAY
        6 Constant EMPTY_OBJ
        7 Constant NEEDS_COMPUTATION
        8 Constant STORE_ALL_PROPS
        9 Constant _UNINITIALIZED
        10 Constant Slot
        11 Constant Fragment
        12 Constant NaN
        13 Constant Infinity
        14 Constant -Infinity
        15 Constant MAX_SAFE_INTEGER
        16 Constant MAX_SAFE_INTEGER-1
        17 Constant MIN_SAFE_INTEGER
        18 Constant ':'
        19 Constant '.'
        20 Constant 'id'
        21 ...
        (101 chars)"
      `);
    });
    it(title(TypeIds.Array), async () => {
      expect(await dump([0, null, 'hello'])).toMatchInlineSnapshot(`
        "
        0 Array [
          {number} 0
          Constant null
          {string} "hello"
        ]
        (23 chars)"
      `);
    });
    it(title(TypeIds.Object), async () => {
      const objs = await serialize({ foo: shared1 }, { bar: shared1, shared: true });
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "foo"
          Object [
            {string} "shared"
            {number} 1
          ]
        ]
        1 Object [
          {string} "bar"
          RootRef 2
          RootRef 3
          Constant true
        ]
        2 RootRef "0 1"
        3 RootRef "2 0"
        (72 chars)"
      `);
      expect(objs).toHaveLength(8);
    });
    it('should serialize short integer-like plain object keys as numbers', async () => {
      expect(await dump({ 123: 'a', '-45': 'b', '012': 'c', 1234567: 'd', 12345678: 'f', 0: 'e' }))
        .toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "0"
          {string} "e"
          {number} 123
          {string} "a"
          {number} 1234567
          {string} "d"
          {string} "12345678"
          {string} "f"
          {number} -45
          {string} "b"
          {string} "012"
          {string} "c"
        ]
        (90 chars)"
      `);
    });
    it(title(TypeIds.URL), async () => {
      expect(await dump(new URL('http://example.com:80/'))).toMatchInlineSnapshot(`
        "
        0 URL "http://example.com/"
        (25 chars)"
      `);
    });
    it(title(TypeIds.Date), async () => {
      expect(await dump(new Date('2020-01-02T12:34Z'))).toMatchInlineSnapshot(`
        "
        0 Date 1577968440000
        (17 chars)"
      `);
      expect(await dump(new Date('invalid'))).toMatchInlineSnapshot(`
        "
        0 Date ""
        (6 chars)"
      `);
    });
    it.skipIf(typeof Temporal === 'undefined')(title(TypeIds.TemporalDuration), async () => {
      expect(await dump(Temporal.Duration.from('PT194972H22M2.783S'))).toMatchInlineSnapshot(`
        "
        0 TemporalDuration "PT194972H22M2.783S"
        (25 chars)"
      `);
    });
    it.skipIf(typeof Temporal === 'undefined')(title(TypeIds.TemporalInstant), async () => {
      expect(await dump(Temporal.Instant.from('2003-12-29T00:00:00Z'))).toMatchInlineSnapshot(`
        "
        0 TemporalInstant "2003-12-29T00:00:00Z"
        (27 chars)"
      `);
    });
    it.skipIf(typeof Temporal === 'undefined')(title(TypeIds.TemporalPlainDate), async () => {
      expect(await dump(Temporal.PlainDate.from('2003-12-29'))).toMatchInlineSnapshot(`
        "
        0 TemporalPlainDate "2003-12-29"
        (17 chars)"
      `);
    });
    it.skipIf(typeof Temporal === 'undefined')(title(TypeIds.TemporalPlainDateTime), async () => {
      expect(await dump(Temporal.PlainDateTime.from('2003-12-29T04:20:00'))).toMatchInlineSnapshot(`
        "
        0 TemporalPlainDateTime "2003-12-29T04:20:00"
        (26 chars)"
      `);
    });
    it.skipIf(typeof Temporal === 'undefined')(title(TypeIds.TemporalPlainMonthDay), async () => {
      expect(await dump(Temporal.PlainMonthDay.from('12-29'))).toMatchInlineSnapshot(`
        "
        0 TemporalPlainMonthDay "12-29"
        (12 chars)"
      `);
    });
    it.skipIf(typeof Temporal === 'undefined')(title(TypeIds.TemporalPlainTime), async () => {
      expect(await dump(Temporal.PlainTime.from('04:20:00'))).toMatchInlineSnapshot(`
        "
        0 TemporalPlainTime "04:20:00"
        (15 chars)"
      `);
    });
    it.skipIf(typeof Temporal === 'undefined')(title(TypeIds.TemporalPlainYearMonth), async () => {
      expect(await dump(Temporal.PlainYearMonth.from('2003-12'))).toMatchInlineSnapshot(`
        "
        0 TemporalPlainYearMonth "2003-12"
        (14 chars)"
      `);
    });
    it.skipIf(typeof Temporal === 'undefined')(title(TypeIds.TemporalZonedDateTime), async () => {
      expect(await dump(Temporal.ZonedDateTime.from('2003-12-29T04:20:00+01:00[Europe/Berlin]')))
        .toMatchInlineSnapshot(`
        "
        0 TemporalZonedDateTime "2003-12-29T04:20:00+01:00[Europe/Berlin]"
        (47 chars)"
      `);
    });
    it(title(TypeIds.Regex), async () => {
      expect(await dump(/abc/gm)).toMatchInlineSnapshot(`
        "
        0 Regex "/abc/gm"
        (13 chars)"
      `);
    });
    it.todo(title(TypeIds.VNode));
    it(title(TypeIds.BigInt), async () => {
      expect(await dump(BigInt('12345678901234567890'))).toMatchInlineSnapshot(
        `
        "
        0 BigInt "12345678901234567890"
        (27 chars)"
      `
      );
    });
    it(title(TypeIds.URLSearchParams), async () => {
      expect(await dump(new URLSearchParams({ a: '', b: '12' }))).toMatchInlineSnapshot(
        `
        "
        0 URLSearchParams "a=&b=12"
        (14 chars)"
      `
      );
    });
    it(title(TypeIds.Error), async () => {
      const err = new Error('hi');
      err.stack = err
        .stack!.replaceAll(/([A-Z]:){0,1}(\/|\\).*\./g, '/...path/file.')
        .replaceAll(/:\d+:\d+/g, ':123:456');
      const dumpNoSize = async (obj: any) =>
        (await dump(obj)).replaceAll(/\(\d+ chars\)/g, '(x chars)');
      expect(await dumpNoSize(err)).toMatchInlineSnapshot(`
        "
        0 Error [
          {string} "hi"
          {string} "stack"
          {string} "Error: hi\\n    at /...path/file.ts:123:456\\n    at file:/...path/file.js:123:456\\n    at file:/...path/file.js:123:456\\n    at file:/...path/file.js:123:456\\n    at new Promise (<anonymous>)\\n    at runWithCancel (file:/...path/file.js:123:456)\\n    at file:/...path/file.js:123:456\\n    at new Promise (<anonymous>)\\n    at runWithTimeout (file:/...path/file.js:123:456)\\n    at file:/...path/file.js:123:456"
        ]
        (x chars)"
      `);
      (err as any).extra = 'yey';
      expect(await dumpNoSize(err)).toMatchInlineSnapshot(`
        "
        0 Error [
          {string} "hi"
          {string} "extra"
          {string} "yey"
          {string} "stack"
          {string} "Error: hi\\n    at /...path/file.ts:123:456\\n    at file:/...path/file.js:123:456\\n    at file:/...path/file.js:123:456\\n    at file:/...path/file.js:123:456\\n    at new Promise (<anonymous>)\\n    at runWithCancel (file:/...path/file.js:123:456)\\n    at file:/...path/file.js:123:456\\n    at new Promise (<anonymous>)\\n    at runWithTimeout (file:/...path/file.js:123:456)\\n    at file:/...path/file.js:123:456"
        ]
        (x chars)"
      `);
    });
    it(title(TypeIds.Promise), async () => {
      expect(await dump(Promise.resolve(shared1), Promise.reject(shared2))).toMatchInlineSnapshot(`
        "
        0 ForwardRef 0
        1 ForwardRef 1
        2 Promise [
          Constant true
          Object [
            {string} "shared"
            {number} 1
          ]
        ]
        3 Promise [
          Constant false
          Object [
            RootRef 4
            {number} 2
          ]
        ]
        4 RootRef "2 1 0"
        5 ForwardRefs [
          2
          3
        ]
        (77 chars)"
      `);
    });
    it(title(TypeIds.Promise) + ' async', async () => {
      expect(
        await dump(
          new Promise((resolve) => {
            setTimeout(() => {
              resolve(shared1);
            }, 200);
          }),
          Promise.resolve({ foo: 'bar' })
        )
      ).toMatchInlineSnapshot(`
        "
        0 ForwardRef 0
        1 ForwardRef 1
        2 Promise [
          Constant true
          Object [
            {string} "foo"
            {string} "bar"
          ]
        ]
        3 Promise [
          Constant true
          Object [
            {string} "shared"
            {number} 1
          ]
        ]
        4 ForwardRefs [
          3
          2
        ]
        (75 chars)"
      `);
    });
    it(title(TypeIds.Set), async () => {
      expect(await dump(new Set([shared1, [shared1]]))).toMatchInlineSnapshot(`
        "
        0 Set [
          Object [
            {string} "shared"
            {number} 1
          ]
          Array [
            RootRef 1
          ]
        ]
        1 RootRef "0 0"
        (41 chars)"
      `);
    });
    it(title(TypeIds.Map), async () => {
      expect(
        await dump(
          new Map<any, any>([
            ['shared', shared1],
            [shared2, shared1],
          ])
        )
      ).toMatchInlineSnapshot(`
        "
        0 Map [
          {string} "shared"
          Object [
            RootRef 1
            {number} 1
          ]
          Object [
            RootRef 1
            {number} 2
          ]
          RootRef 2
        ]
        1 RootRef "0 0"
        2 RootRef "0 1"
        (61 chars)"
      `);
    });
    it(title(TypeIds.Uint8Array), async () => {
      expect(await dump(new Uint8Array([0, 20, 128, 255]))).toMatchInlineSnapshot(
        `
        "
        0 Uint8Array "ABSA/w"
        (13 chars)"
      `
      );
    });
    it(title(TypeIds.QRL), async () => {
      const myVar = 123;
      const other = 'hello';
      expect(await dump(inlinedQrl(() => myVar + other, 'dump_qrl', [myVar, other])))
        .toMatchInlineSnapshot(`
          "
          0 QRL "3#1#-3 1"
          1 {number} 123
          2 {string} "hello"
          3 {string} "mock-chunk"
          4 {string} "dump_qrl"
          (58 chars)"
        `);
    });
    it('serializes QRL root ids as deltas', async () => {
      const myVar = 123;
      const other = 'hello';
      const objs = await serialize(inlinedQrl(() => myVar + other, 'dump_qrl', [myVar, other]));
      expect(objs[0]).toBe(TypeIds.QRL);
      expect(objs[1]).toBe('3#1#-3 1');
    });
    it('serializes positive QRL capture deltas', async () => {
      const capture = { value: 123 };
      const qrl = inlinedQrl(() => capture.value, 'capture_qrl', [capture]);
      const objs = await serialize('mock-chunk', 'capture_qrl', qrl);
      expect(objs[4]).toBe(TypeIds.QRL);
      expect(objs[5]).toBe('0#1#2');
    });
    it('keeps sync QRL serialization numeric', async () => {
      const objs = await serialize(createQRL('', SYNC_QRL, () => 'hi', null, null));
      expect(objs[0]).toBe(TypeIds.QRL);
      expect(objs[1]).toBe(0);
    });
    it(title(TypeIds.Task), async () => {
      expect(
        await dump(
          new Task(
            TaskFlags.TASK,
            0,
            shared1 as any,
            inlinedQrl(() => shared1, 'task_qrl', [shared1]) as QRLInternal,
            null
          )
        )
      ).toMatchInlineSnapshot(`
        "
        0 Task [
          QRL "2#1#-2"
          {number} 2
          {number} 0
          RootRef 1
        ]
        1 Object [
          {string} "shared"
          {number} 1
        ]
        2 {string} "mock-chunk"
        3 {string} "task_qrl"
        (76 chars)"
      `);
    });
    it(title(TypeIds.Component), async () => {
      expect(
        await dump(componentQrl(inlinedQrl(() => 'hi', 'dump_component')))
      ).toMatchInlineSnapshot(
        `
        "
        0 Component [
          QRL "1#1"
        ]
        1 {string} "mock-chunk"
        2 {string} "dump_component"
        (48 chars)"
      `
      );
    });
    it(title(TypeIds.Signal), async () => {
      const objs = await serialize({ foo: createSignal('hi') });
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "foo"
          Signal [
            {string} "hi"
          ]
        ]
        (25 chars)"
      `);

      const objsNull = await serialize({ foo: createSignal(null) });
      expect(_dumpState(objsNull)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "foo"
          Signal [
            Constant null
          ]
        ]
        (22 chars)"
      `);

      // undefined signal without effects
      const undefinedSignal = createSignal(undefined);
      const objsUndefined = await serialize({ foo: undefinedSignal });
      expect(_dumpState(objsUndefined)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "foo"
          Signal [
            Constant undefined
          ]
        ]
        (22 chars)"
      `);

      // undefined signal with effects
      const ctxSignal = createSignal('test');
      const effectSubscription = new EffectSubscription(
        ctxSignal as SignalImpl,
        EffectProperty.COMPONENT,
        null,
        null
      );
      (undefinedSignal as SignalImpl).$effects$ = new Set([effectSubscription]);

      const objsUndefinedWithEffects = await serialize({ foo: undefinedSignal });
      expect(_dumpState(objsUndefinedWithEffects)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "foo"
          Signal [
            Constant undefined
            EffectSubscriptionNoData [
              Signal [
                {string} "test"
              ]
              Constant ':'
            ]
          ]
        ]
        (46 chars)"
      `);
    });
    it(title(TypeIds.WrappedSignal), async () => {
      const foo = createSignal(3);
      const propSignal = _wrapProp(foo, 'value');
      if (propSignal.value) {
        Math.random();
      }
      const objs = await serialize(
        _fnSignal((p0) => p0 + 1, [3], '(p0)=>p0+1'),
        propSignal
      );
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 WrappedSignal [
          {number} 0
          Array [
            {number} 3
          ]
          {number} 0
        ]
        1 WrappedSignal [
          {number} 1
          Array [
            Signal [
              {number} 3
              EffectSubscriptionNoData [
                RootRef 1
                Constant '.'
              ]
            ]
            {string} "value"
          ]
          {number} 0
        ]
        (72 chars)"
      `);
    });
    it(`${title(TypeIds.WrappedSignal)} without reactive sources serializes its value`, async () => {
      const item = { meta: { label: 'hello' }, format: () => 'x' };
      const wrapped = _fnSignal((p0) => p0.meta.label, [item], 'p0.meta.label');
      expect(wrapped.value).toBe('hello');
      const objs = await serialize(wrapped);
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 WrappedSignal [
          {number} 0
          Array [
            {string} "hello"
          ]
          {number} 0
        ]
        (28 chars)"
      `);
    });
    it(`${title(TypeIds.WrappedSignal)} without reactive sources keeps args for a function value`, async () => {
      const wrapped = _fnSignal((p0) => p0.map, [[1]], 'p0.map');
      expect(wrapped.value).toBe(Array.prototype.map);
      const objs = await serialize(wrapped);
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 WrappedSignal [
          {number} 0
          Array [
            Array [
              {number} 1
            ]
          ]
          {number} 0
        ]
        (26 chars)"
      `);
    });
    it('ComputedSignal in CHECK state serializes as needing computation', async () => {
      const foo = createSignal(0);
      const maybeStale = createComputed$(() => foo.value + 1, { serializationStrategy: 'always' });
      expect(maybeStale.value).toBe(1);
      (maybeStale as ComputedSignalImpl<number>).$flags$ |= ComputedSignalFlags.CHECK;
      const objs = await serialize(maybeStale);
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 ComputedSignal [
          QRL "2#1#-2"
        ]
        1 Signal [
          {number} 0
          EffectSubscriptionNoData [
            RootRef 0
            Constant '.'
          ]
        ]
        2 {string} "mock-chunk"
        3 {string} "describe_describe_it_maybeStale_createComputed_ZKd2da8Q0ss"
        (118 chars)"
      `);
    });
    it('ComputedSignal references its owner seq only when the seq is serialized anyway', async () => {
      const owned = createComputed$(() => 1) as ComputedSignalImpl<number>;
      const ownerSeq = [owned, 'other hook state'];
      owned.$ownerSeq$ = ownerSeq;
      expect(_dumpState(await serialize(owned))).toMatchInlineSnapshot(`
        "
        0 ComputedSignal [
          QRL "1#1"
          Constant undefined
          Constant NEEDS_COMPUTATION
          ForwardRef 0
        ]
        1 {string} "mock-chunk"
        2 {string} "describe_describe_it_owned_createComputed_JNOJ2ivlyNA"
        (99 chars)"
      `);
      expect(_dumpState(await serialize(owned, ownerSeq))).toMatchInlineSnapshot(`
        "
        0 ComputedSignal [
          QRL "2#1"
          Constant undefined
          Constant NEEDS_COMPUTATION
          RootRef 1
        ]
        1 Array [
          RootRef 0
          {string} "other hook state"
        ]
        2 {string} "mock-chunk"
        3 {string} "describe_describe_it_owned_createComputed_JNOJ2ivlyNA"
        (128 chars)"
      `);
    });
    it(title(TypeIds.ComputedSignal), async () => {
      const foo = createSignal(0);
      const dirty = createComputed$(() => foo.value + 1, { serializationStrategy: 'always' });
      const clean = createComputed$(() => foo.value + 2, { serializationStrategy: 'always' });
      const never = createComputed$(() => foo.value + 3, { serializationStrategy: 'never' });
      const always = createComputed$(() => foo.value + 4, { serializationStrategy: 'always' });
      const noSer = createComputed$(() => noSerialize({ foo }));
      // note that this won't subscribe because we're not setting up the context
      // do not read `dirty` to keep it dirty
      expect(clean.value).toBe(2);
      expect(never.value).toBe(3);
      expect(always.value).toBe(4);
      const objs = await serialize(dirty, clean, never, always, noSer);
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 ComputedSignal [
          QRL "6#1#-2"
        ]
        1 ComputedSignal [
          QRL "6#2#-3"
          Constant undefined
          {number} 2
        ]
        2 ComputedSignal [
          QRL "6#3#-4"
        ]
        3 ComputedSignal [
          QRL "6#4#-5"
          Constant undefined
          {number} 4
        ]
        4 ComputedSignal [
          QRL "6#5#-6"
        ]
        5 Signal [
          {number} 0
          EffectSubscriptionNoData [
            RootRef 1
            Constant '.'
          ]
          EffectSubscriptionNoData [
            RootRef 2
            Constant '.'
          ]
          EffectSubscriptionNoData [
            RootRef 3
            Constant '.'
          ]
        ]
        6 {string} "mock-chunk"
        7 {string} "describe_describe_it_dirty_createComputed_ahnh0V4rf6g"
        8 {string} "describe_describe_it_clean_createComputed_0ZTfN4iJ0tg"
        9 {string} "describe_describe_it_never_createComputed_1HbLed7JXyo"
        10 {string} "describe_describe_it_always_createComputed_4nMmgHlUOog"
        11 {string} "describe_describe_it_noSer_createComputed_pXwl00hYYQQ"
        (454 chars)"
      `);
    });
    it(title(TypeIds.SerializerSignal), async () => {
      const plain = createSerializer$({
        deserialize: (n?: number) => new MyCustomSerializable(n || 3),
        serialize: (obj) => obj.n,
      });
      // Force the value to be created
      plain.value.inc();
      const unread = createSerializer$({
        deserialize: (n?: number) => new MyCustomSerializable(n || 3),
        serialize: (obj) => obj.n,
        initial: 7,
      });
      const thunked = createSerializer$(() => ({
        deserialize: (n?: number) => new MyCustomSerializable(n || 3),
        serialize: (obj) => obj.n,
      }));
      thunked.value.inc();
      const promised = createSerializer$(() => ({
        deserialize: (n?: number) => new MyCustomSerializable(n || 3),
        serialize: (obj) => obj.n,
      })) as any as SerializerSignalImpl<MyCustomSerializable, number>;
      promised.value.inc();
      // Fake promise
      promised.$computeQrl$.resolved = Promise.resolve(promised.$computeQrl$.resolved) as any;
      const unreadPromise = createSerializer$({
        deserialize: (n?: number) => new MyCustomSerializable(n || 3),
        serialize: (obj) => obj.n,
        initial: 7,
      }) as any as SerializerSignalImpl<MyCustomSerializable, number>;
      unreadPromise.$computeQrl$.resolved = Promise.resolve(promised.$computeQrl$.resolved) as any;

      const objs = await serialize([plain, unread, thunked, promised, unreadPromise]);
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 Array [
          SerializerSignal [
            QRL "1#1"
            Constant undefined
            {number} 4
          ]
          SerializerSignal [
            QRL "1#2"
            Constant undefined
            Constant NEEDS_COMPUTATION
          ]
          SerializerSignal [
            QRL "1#3"
            Constant undefined
            {number} 4
          ]
          ForwardRef 0
          SerializerSignal [
            QRL "1#4"
            Constant undefined
            Constant NEEDS_COMPUTATION
          ]
        ]
        1 {string} "mock-chunk"
        2 {string} "describe_describe_it_plain_createSerializer_IrZN04alftE"
        3 {string} "describe_describe_it_unread_createSerializer_oYdaCRjw9Q0"
        4 {string} "describe_describe_it_thunked_createSerializer_ufw7hr9vFDo"
        5 {string} "describe_describe_it_unreadPromise_createSerializer_8vLYtMSnQio"
        6 SerializerSignal [
          QRL "1#6"
          Constant undefined
          {number} 4
        ]
        7 {string} "describe_describe_it_promised_createSerializer_YCkDOYPyCO0"
        8 ForwardRefs [
          6
        ]
        (450 chars)"
      `);
    });
    it('dev keeps the raw error on an errored async signal', async () => {
      const errored = createAsyncSignal(
        inlinedQrl(() => Promise.reject(new Error('raw-dev-boom')), 'boom', [])
      );
      await (errored as any).promise().catch(() => {});
      const objs = await serialize(errored);
      expect(JSON.stringify(objs)).toContain('raw-dev-boom');
    });

    it(title(TypeIds.AsyncSignal), async () => {
      const foo = createSignal(1);
      const dirty = createAsyncSignal(
        inlinedQrl(
          ({ track }) => Promise.resolve(track(() => (foo as SignalImpl).value) + 1),
          'dirty',
          [foo]
        )
      );
      const clean = createAsyncSignal(
        inlinedQrl(
          ({ track }) => Promise.resolve(track(() => (foo as SignalImpl).value) + 1),
          'clean',
          [foo]
        )
      );

      const never = createAsyncSignal(
        inlinedQrl(
          ({ track }) => Promise.resolve(track(() => (foo as SignalImpl).value) + 1),
          'never',
          [foo]
        ),
        {
          serializationStrategy: 'never',
        }
      );

      const always = createAsyncSignal(
        inlinedQrl(
          ({ track }) => Promise.resolve(track(() => (foo as SignalImpl).value) + 1),
          'always',
          [foo]
        ),
        {
          serializationStrategy: 'always',
        }
      );
      const concurrent = createAsyncSignal(
        inlinedQrl(
          ({ track }) => Promise.resolve(track(() => (foo as SignalImpl).value) + 1),
          'concurrent',
          [foo]
        ),
        { concurrency: 23 }
      );
      const timeout = createAsyncSignal(
        inlinedQrl(
          ({ track }) => Promise.resolve(track(() => (foo as SignalImpl).value) + 1),
          'timeout',
          [foo]
        ),
        { timeout: 5000 }
      );
      const undefinedSignal = createAsyncSignal(inlinedQrl(() => {}, 'undefinedSignal'));
      undefinedSignal.untrackedPending;

      await retryOnPromise(() => {
        // note that this won't subscribe because we're not setting up the context
        expect(clean.value).toBe(2);
        expect(never.value).toBe(2);
        expect(always.value).toBe(2);
      });

      const objs = await serialize(
        dirty,
        clean,
        never,
        always,
        concurrent,
        timeout,
        undefinedSignal
      );
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 AsyncSignal [
          QRL "8#1#-2"
          Constant undefined
          Constant undefined
          Constant undefined
          Constant undefined
          {number} 1537
        ]
        1 AsyncSignal [
          QRL "8#2#-3"
          Constant undefined
          Constant undefined
          Constant undefined
          Constant undefined
          {number} 1536
          {number} 2
        ]
        2 AsyncSignal [
          QRL "8#3#-4"
          Constant undefined
          Constant undefined
          Constant undefined
          Constant undefined
          {number} 1536
        ]
        3 AsyncSignal [
          QRL "8#4#-5"
          Constant undefined
          Constant undefined
          Constant undefined
          Constant undefined
          {number} 1536
          {number} 2
        ]
        4 AsyncSignal [
          QRL "8#5#-6"
          Constant undefined
          Constant undefined
          Constant undefined
          Constant undefined
          {number} 1537
          Constant NEEDS_COMPUTATION
          {number} 23
        ]
        5 AsyncSignal [
          QRL "8#6#-7"
          Constant undefined
          Constant undefined
          Constant undefined
          Constant undefined
          {number} 1537
          Constant NEEDS_COMPUTATION
          Constant undefined
          {number} 5000
        ]
        6 AsyncSignal [
          QRL "8#7"
          Constant undefined
          Constant undefined
          Constant undefined
          Constant undefined
          {number} 1536
          Constant undefined
        ]
        7 Signal [
          {number} 1
          EffectSubscriptionNoData [
            RootRef 1
            Constant '.'
          ]
          EffectSubscriptionNoData [
            RootRef 2
            Constant '.'
          ]
          EffectSubscriptionNoData [
            RootRef 3
            Constant '.'
          ]
        ]
        8 {string} "mock-chunk"
        9 {string} "dirty"
        10 {string} "clean"
        11 {string} "never"
        12 {string} "always"
        13 {string} "concurrent"
        14 {string} "timeout"
        15 {string} "undefinedSignal"
        (461 chars)"
      `);
    });
    it(title(TypeIds.Store), async () => {
      const orig = { a: { b: true }, orig: undefined as any };
      orig.orig = orig;
      const store = createStore(null, orig, StoreFlags.RECURSIVE);
      (store as any).c = store; // circular ref
      (store.a as any).c = store;
      expect(await dump([orig, store])).toMatchInlineSnapshot(`
        "
        0 Array [
          Object [
            {string} "a"
            Object [
              {string} "b"
              Constant true
              {string} "c"
              Store [
                RootRef 1
                {number} 1
              ]
            ]
            {string} "orig"
            RootRef 1
            {string} "c"
            RootRef 1
          ]
          RootRef 2
        ]
        1 RootRef "0 0"
        2 RootRef "1 1 3"
        (93 chars)"
      `);
    });
    it.todo(title(TypeIds.FormData));
    it.todo(title(TypeIds.JSXNode));
    it.todo(title(TypeIds.PropsProxy));
    it(title(TypeIds.SubscriptionData), async () => {
      expect(await dump(new SubscriptionData({ $isConst$: true, $scopedStyleIdPrefix$: null })))
        .toMatchInlineSnapshot(`
          "
          0 SubscriptionDataConstTrue 0
          (6 chars)"
        `);
    });
    it(title(TypeIds.SubscriptionData) + ' const false', async () => {
      expect(await dump(new SubscriptionData({ $isConst$: false, $scopedStyleIdPrefix$: null })))
        .toMatchInlineSnapshot(`
          "
          0 SubscriptionDataConstFalse 0
          (6 chars)"
        `);
    });
  });

  const deserialize = (data: unknown[]) => {
    const container = _createDeserializeContainer(data);
    return container.$state$!;
  };

  const eagerDeserialize = (data: unknown[]) => {
    const state = Array(data.length / 2);
    const container: DeserializeContainer = {
      $getObjectById$: (id) => getObjectById(id, state),
      $getForwardRef$: (id) => container.$forwardRefs$?.[Number(id)],
      getSyncFn: (_: number) => {
        const fn = () => {};
        return fn;
      },
      $storeProxyMap$: new WeakMap(),
      element: null,
      $forwardRefs$: null,
    };
    preprocessState(data, container);
    const iterator = eagerDeserializeStateIterator(container, data, state);
    let yields = 0;
    while (!iterator.next().done) {
      yields++;
    }
    return { state, yields };
  };

  describe('chunked eager deserialize', () => {
    const makeEffect = () =>
      new EffectSubscription(
        new Task(TaskFlags.TASK, 0, {} as any, inlinedQrl(0, 's_zero') as any, null),
        EffectProperty.COMPONENT,
        null,
        null
      );

    it.each([
      ['array', TypeIds.Array],
      ['set', TypeIds.Set],
    ])('yields rarely inside a long nested %s', (_name, typeId) => {
      const items = Array.from({ length: 10000 }, (_, i) => (i % 2 ? i : TypeIds.Plain));
      const { state, yields } = eagerDeserialize([TypeIds.Array, [typeId, items]]);
      expect((state[0] as unknown[]).length).toBe(1);
      expect(yields).toBeGreaterThan(0);
      expect(yields).toBeLessThan(500);
    });
    it('restores arrays, objects, maps, sets, and root refs', async () => {
      const shared = { value: 1 };
      const root = [
        shared,
        { shared },
        new Map<unknown, unknown>([[shared, new Set([shared, 'x'])]]),
        new Set([shared]),
      ];
      const sync = deserialize(await serialize(root, shared));
      const { state, yields } = eagerDeserialize(await serialize(root, shared));
      const restoredRoot = state[0] as any[];
      const restoredShared = state[1] as Record<string, unknown>;

      expect(yields).toBeGreaterThan(0);
      expect(state).toEqual(sync);
      expect(restoredRoot[0]).toBe(restoredShared);
      expect(restoredRoot[1].shared).toBe(restoredShared);
      expect([...restoredRoot[2].keys()][0]).toBe(restoredShared);
      expect(restoredRoot[3].has(restoredShared)).toBe(true);
    });

    it('restores stores with cycles', async () => {
      const target: any = { count: 1 };
      target.self = target;
      const store = createStore(null, target, StoreFlags.RECURSIVE);
      const { state } = eagerDeserialize(await serialize(store));
      const restoredStore = state[0] as typeof store;
      const restoredTarget = unwrapStore(restoredStore) as typeof target;

      expect(restoredTarget.count).toBe(1);
      expect(restoredTarget.self).toBe(restoredTarget);
    });

    it('releases pending store targets after allocation errors', () => {
      const data = [TypeIds.Store, [TypeIds.Object, EMPTY_OBJECT_PAYLOAD], 999, 0];
      const state = Array(data.length / 2);
      const container = _createDeserializeContainer(data);
      const iterator = eagerDeserializeStateIterator(container, data, state);

      expect(iterator.next().done).toBe(false);
      expect(container.$pendingStoreTargets$?.size).toBe(1);
      expect(() => {
        while (!iterator.next().done) {
          // Exhaust the iterator.
        }
      }).toThrow();
      expect(container.$pendingStoreTargets$).toBeUndefined();
    });

    it('resolves forward refs after root allocation', () => {
      const { state } = eagerDeserialize([
        TypeIds.ForwardRef,
        0,
        TypeIds.ForwardRefs,
        [2],
        TypeIds.Object,
        [TypeIds.Plain, 'answer', TypeIds.Plain, 42],
      ]);

      expect(state[0]).toBe(state[2]);
      expect(state[0]).toEqual({ answer: 42 });
    });

    it('rejects Promise roots resolved with serialized Promises', () => {
      const promiseRoot = (rootId: number) => [
        TypeIds.Promise,
        [TypeIds.Constant, Constants.True, TypeIds.RootRef, rootId],
      ];
      const cycles = [
        promiseRoot(0),
        [...promiseRoot(1), ...promiseRoot(0)],
        [...promiseRoot(1), ...promiseRoot(2), ...promiseRoot(0)],
        [
          TypeIds.Promise,
          [TypeIds.Constant, Constants.True, TypeIds.ForwardRef, 0],
          ...promiseRoot(0),
          TypeIds.ForwardRefs,
          [1],
        ],
        [
          TypeIds.Promise,
          [
            TypeIds.Constant,
            Constants.True,
            TypeIds.Promise,
            [TypeIds.Constant, Constants.True, TypeIds.RootRef, 0],
          ],
        ],
      ];

      for (let i = 0; i < cycles.length; i++) {
        expect(() => eagerDeserialize(cycles[i])).toThrow(
          `Code(Q${QError.invalidPromiseDependency})`
        );
      }
    });

    it('restores signal backrefs and computed qrls', async () => {
      const sig = createSignal(42) as SignalImpl;
      sig.$effects$ = new Set([makeEffect()]);
      const computed = createComputed$(() => 1, { serializationStrategy: 'always' });
      const computedImpl = computed as unknown as ComputedSignalImpl<number>;
      computedImpl.$effects$ = new Set([makeEffect()]);
      const serializer = createSerializer$({
        deserialize: (n?: number) => new MyCustomSerializable(n ?? 3),
        serialize: (obj) => obj.n,
      }) as unknown as SerializerSignalImpl<MyCustomSerializable, number>;
      serializer.$effects$ = new Set([makeEffect()]);

      const { state } = eagerDeserialize(await serialize(sig, computedImpl, serializer));
      const restoredSignal = state[0] as SignalImpl;
      const restoredComputed = state[1] as ComputedSignalImpl<number>;
      const restoredSerializer = state[2] as SerializerSignalImpl<MyCustomSerializable, number>;

      const signals = [restoredSignal, restoredComputed, restoredSerializer];
      for (let i = 0; i < signals.length; i++) {
        const restored = signals[i];
        const effect = [...restored.$effects$!][0];
        expect(effect.backRef).toBeDefined();
        expect(effect.backRef!.has(restored)).toBe(true);
      }

      expect(restoredComputed.$computeQrl$).toBeDefined();
      expect(restoredSerializer.$computeQrl$).toBeDefined();
    });
  });

  describe('deserialize types', () => {
    it(title(TypeIds.Plain), async () => {
      const objs = await serialize('', 'hi', ['hi', 123.456]);
      const arr = deserialize(objs);
      expect(arr).toEqual(['', 'hi', ['hi', 123.456]]);
    });
    it(title(TypeIds.RootRef) + ' - shallow refs', async () => {
      const objs = await serialize(shared1, { hi: shared1 });
      const arr = deserialize(objs);
      expect(arr[0]).toBe((arr[1] as any).hi);
    });
    it(title(TypeIds.RootRef) + ' - deep refs', async () => {
      const objs = await serialize({ foo: shared1 }, { bar: shared1 });
      const arr = deserialize(objs);
      expect((arr[0] as any).foo).toBe((arr[1] as any).bar);
    });
    it(title(TypeIds.RootRef) + ' - deep refs case 2', async () => {
      const sharedObj = {
        bar: {
          foo: 'test',
        },
      };
      const obj = {
        test: sharedObj.bar,
        foo: 'abcd',
      };
      const objs = await serialize(sharedObj, obj);
      const arr = deserialize(objs);
      expect((arr[0] as any).bar).toBe((arr[1] as any).test);
    });
    it(title(TypeIds.RootRef) + ' - backrefs', async () => {
      const a = { a: 1 };
      const b = { b: { a } };
      const c = { c: { a, b } };
      const objs = await serialize([a, [c], [b], c]);
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 Array [
          Object [
            {string} "a"
            {number} 1
          ]
          Array [
            Object [
              {string} "c"
              Object [
                {string} "a"
                RootRef 1
                {string} "b"
                Object [
                  {string} "b"
                  Object [
                    {string} "a"
                    RootRef 1
                  ]
                ]
              ]
            ]
          ]
          Array [
            RootRef 2
          ]
          RootRef 3
        ]
        1 RootRef "0 0"
        2 RootRef "0 1 0 1 3"
        3 RootRef "0 1 0"
        (121 chars)"
      `);
      const arr = deserialize(objs)[0] as any[];
      expect(arr[0]).toBe(arr[1][0].c.a);
      expect(arr[0]).toBe(arr[2][0].b.a);
      expect(arr[0]).toBe(arr[3].c.a);
      expect(arr[2][0]).toBe(arr[3].c.b);
    });
    it(title(TypeIds.Constant), async () => {
      const objs = await serialize(..._constants);
      const arr = deserialize(objs);
      expect(arr).toEqual(_constants);
    });
    it(title(TypeIds.Array), async () => {
      const objs = await serialize([0, null, 'hello']);
      const arr = deserialize(objs);
      expect(arr[0]).toEqual([0, null, 'hello']);
    });
    it(title(TypeIds.Object), async () => {
      const objs = await serialize(
        { foo: shared1 },
        { bar: shared1, shared: true },
        shared1,
        {},
        {}
      );
      const arr = deserialize(objs);
      expect(arr[0]).toHaveProperty('foo', shared1);
      expect(arr[1]).toHaveProperty('bar', shared1);
      expect(arr[1]).toHaveProperty('shared', true);
      const obj = arr[2];
      expect((arr[0] as any).foo).toBe(obj);
      expect(arr[3]).toEqual(arr[4]);
      expect(arr[3]).not.toBe(arr[4]);
    });
    it(title(TypeIds.URL), async () => {
      const objs = await serialize(new URL('http://example.com:80/'));
      const url = deserialize(objs)[0] as URL;
      expect(url).toBeInstanceOf(URL);
      expect(url.toString()).toBe('http://example.com/');
    });
    it(title(TypeIds.Date), async () => {
      const objs = await serialize(new Date(1234567890000));
      const date = deserialize(objs)[0] as Date;
      expect(date).toBeInstanceOf(Date);
      expect(date.toISOString()).toBe('2009-02-13T23:31:30.000Z');
    });
    const testTemporal = (id: TypeIds, T_: () => typeof __TemporalStub<unknown>, value: string) => {
      it.skipIf(typeof Temporal === 'undefined')(title(id), async () => {
        const T = T_();
        const original = T.from(value);
        const objs = await serialize(original);
        const deserialized = deserialize(objs)[0];
        expect(deserialized).toBeInstanceOf(T);
        expect(original).toEqual(deserialized);
      });
    };
    testTemporal(TypeIds.TemporalDuration, () => Temporal.Duration, 'PT194972H22M2.783S');
    testTemporal(TypeIds.TemporalInstant, () => Temporal.Instant, '2003-12-29T00:00:00Z');
    testTemporal(TypeIds.TemporalPlainDate, () => Temporal.PlainDate, '2003-12-29');
    testTemporal(
      TypeIds.TemporalPlainDateTime,
      () => Temporal.PlainDateTime,
      '2003-12-29T04:20:00'
    );
    testTemporal(TypeIds.TemporalPlainMonthDay, () => Temporal.PlainMonthDay, '12-29');
    testTemporal(TypeIds.TemporalPlainTime, () => Temporal.PlainTime, '04:20:00');
    testTemporal(TypeIds.TemporalPlainYearMonth, () => Temporal.PlainYearMonth, '2003-12');
    testTemporal(
      TypeIds.TemporalZonedDateTime,
      () => Temporal.ZonedDateTime,
      '2003-12-29T04:20:00+01:00[Europe/Berlin]'
    );
    it(title(TypeIds.Regex), async () => {
      const objs = await serialize(/abc/gm);
      const regex = deserialize(objs)[0] as RegExp;
      expect(regex).toBeInstanceOf(RegExp);
      expect(regex.toString()).toBe('/abc/gm');
    });
    it.todo(title(TypeIds.VNode));
    it(title(TypeIds.BigInt), async () => {
      const objs = await serialize(BigInt('12345678901234567890'));
      const bi = deserialize(objs)[0] as bigint;
      expect(bi).toBeTypeOf('bigint');
      expect(bi.toString()).toBe('12345678901234567890');
    });
    it(title(TypeIds.URLSearchParams), async () => {
      const objs = await serialize(new URLSearchParams({ a: '', b: '12' }));
      const url = deserialize(objs)[0] as URLSearchParams;
      expect(url).toBeInstanceOf(URLSearchParams);
      expect(url.toString()).toBe('a=&b=12');
    });
    it(title(TypeIds.Error), async () => {
      const objs = await serialize(new Error('hi'));
      const err = deserialize(objs)[0] as Error;
      expect(err).toBeInstanceOf(Error);
      expect(err.message).toBe('hi');
    });
    it('filters callable Error properties', () => {
      const { state } = eagerDeserialize([
        TypeIds.Error,
        [
          TypeIds.Plain,
          'boom',
          TypeIds.Plain,
          'then',
          TypeIds.QRL,
          '1#1',
          TypeIds.Plain,
          '__proto__',
          TypeIds.Object,
          [TypeIds.Plain, 'then', TypeIds.QRL, '1#1'],
          TypeIds.Plain,
          'code',
          TypeIds.Plain,
          500,
        ],
        TypeIds.Plain,
        'ignored.js',
        TypeIds.Plain,
        'selected_demoHash',
      ]);
      const error = state[0] as Error & { code: number; then?: unknown };

      expect(error.message).toBe('boom');
      expect(error.code).toBe(500);
      expect(Object.hasOwn(error, 'then')).toBe(false);
      expect(Object.getPrototypeOf(error)).toBe(Error.prototype);

      const safeError = eagerDeserialize([
        TypeIds.Error,
        [TypeIds.Plain, 'safe', TypeIds.Plain, 'then', TypeIds.Plain, 'value'],
      ]).state[0] as Error & { then: string };
      expect(safeError.then).toBe('value');
    });
    it(title(TypeIds.Promise), async () => {
      const objs = await serialize(Promise.resolve(shared1), Promise.reject(shared1), shared1);
      const [p1, p2, shared] = deserialize(objs);
      await expect(p1).resolves.toBe(shared);
      await expect(p2).rejects.toBe(shared);
    });
    it(title(TypeIds.Set), async () => {
      const objs = await serialize(shared1, new Set([shared1, ['hi']]));
      const arr = deserialize(objs);
      const obj = arr[0] as any;
      const set = arr[1] as Set<any>;
      expect(set).toMatchInlineSnapshot(`
        Set {
          {
            "shared": 1,
          },
          [
            "hi",
          ],
        }
      `);
      expect(set.has(obj)).toBeTruthy();
    });
    it(title(TypeIds.Map), async () => {
      const objs = await serialize(
        shared1,
        shared2,
        new Map<any, any>([
          ['shared', shared1],
          [shared2, shared1],
        ])
      );
      const [obj1, obj2, map] = deserialize(objs) as any[];
      expect(map.get('shared')).toBe(obj1);
      expect(map.get(obj2)).toBe(obj1);
    });
    it(title(TypeIds.Uint8Array), async () => {
      const objs = await serialize(new Uint8Array([0, 20, 128, 255]));
      const arr = deserialize(objs);
      expect(arr[0]).toBeInstanceOf(Uint8Array);
      expect(Array.from(arr[0] as any)).toEqual([0, 20, 128, 255]);
      expect(deserialize(await serialize(new Uint8Array()))).toEqual([new Uint8Array()]);
      expect(deserialize(await serialize(new Uint8Array([0])))).toEqual([new Uint8Array([0])]);
      expect(deserialize(await serialize(new Uint8Array([127, 129])))).toEqual([
        new Uint8Array([127, 129]),
      ]);
      expect(deserialize(await serialize(new Uint8Array([1, 2, 3])))).toEqual([
        new Uint8Array([1, 2, 3]),
      ]);
    });
    it(title(TypeIds.QRL), async () => {
      const myVar = 123;
      const other = 'hello';
      const objs = await serialize($(() => myVar + other));
      const qrl = deserialize(objs)[0] as QRLInternal;
      expect(isQrl(qrl)).toBeTruthy();
      expect(await (qrl.getFn() as any)()).toBe(myVar + other);
    });
    it('deserializes QRL delta captures lazily', async () => {
      const capture = { value: 123 };
      const objs = await serialize(inlinedQrl(() => capture.value, 'capture_qrl', [capture]));
      const state = deserialize(objs);
      const qrl = state[0] as QRLInternal;
      const restoredCapture = state[1];

      expect(isQrl(qrl)).toBeTruthy();
      expect(qrl.$captures$).toBe('2#1#-2');
      expect(qrl.$captures$).not.toBe(restoredCapture);

      const captures = qrl.getCaptured();
      expect(captures![0]).toBe(restoredCapture);
      expect(qrl.$captures$).toBe(captures);
    });
    it(title(TypeIds.Task), async () => {
      const qrl = inlinedQrl(0, 's_zero') as any;
      const objs = await serialize(new Task(TaskFlags.TASK, 0, shared1 as any, qrl, null));
      const [task] = deserialize(objs) as Task[];
      expect(task.$qrl$.$symbol$).toEqual(qrl.$symbol$);
      expect(task.$hostElement$).toEqual(shared1);
    });
    it(title(TypeIds.Component), async () => {
      const Cmp = componentQrl(inlinedQrl(() => 'hi', 'repeated_component'));
      const objs = await serialize({ first: Cmp, second: Cmp });
      const { first, second } = deserialize(objs)[0] as any;
      const qrl = first[SERIALIZABLE_STATE][0] as QRLInternal;
      expect(qrl.$symbol$).toBe('repeated_component');
      expect(second[SERIALIZABLE_STATE][0]).toBe(qrl);
    });
    it('keeps omitted component children omitted after resume', async () => {
      const Cmp = componentQrl(inlinedQrl(() => 'hi', 'omitted_component_children'));
      const jsx = (Cmp as any)({ children: 'hello' }, null, 0) as JSXNodeImpl;
      const props = jsx.props;
      delete props.children;

      const [restoredJsx, restoredProps] = deserialize(await serialize(jsx, props)) as [
        JSXNodeImpl,
        typeof props,
      ];
      expect(restoredJsx.children).toBe('hello');
      expect(restoredJsx.props).toBe(restoredProps);
      expect(restoredProps.children).toBeUndefined();
      expect('children' in restoredProps).toBe(false);
      expect(Object.keys(restoredProps)).not.toContain('children');
    });
    it(title(TypeIds.Signal), async () => {
      const objs = await serialize(createSignal('hi'));
      const signal = deserialize(objs)[0] as SignalImpl;
      expect(isSignal(signal)).toBeTruthy();
      expect(signal.value).toBe('hi');
    });
    it.todo(title(TypeIds.WrappedSignal));
    it.todo(title(TypeIds.ComputedSignal));
    it('restoring a ComputedSignal leaves its owner seq unrestored', async () => {
      const owned = createComputed$(() => 1) as ComputedSignalImpl<number>;
      const ownerSeq = [owned, 'other hook state'];
      owned.$ownerSeq$ = ownerSeq;
      const data = await serialize(owned, ownerSeq);
      const state = deserialize(data);
      const restored = state[0] as ComputedSignalImpl<number>;
      // the seq is root 1; a restored root would have become Plain
      expect(restored.$ownerSeq$).toBe(1);
      expect(peekRestoredRoot(data, 1)).toBeUndefined();
      expect(data[2]).toBe(TypeIds.Array);
      const restoredSeq = state[1];
      expect(peekRestoredRoot(data, 1)).toBe(restoredSeq);
    });
    it('restores the owner seq root id of an AsyncSignal', async () => {
      const owned = createAsyncSignal(inlinedQrl(() => Promise.resolve(1), 'owned', []));
      const ownerSeq = [owned, 'other hook state'];
      owned.$ownerSeq$ = ownerSeq;
      const data = await serialize(owned, ownerSeq);
      const restored = deserialize(data)[0] as AsyncSignalImpl<number>;
      expect(restored.$ownerSeq$).toBe(1);
    });
    it.todo(title(TypeIds.SerializerSignal));
    it(`${title(TypeIds.AsyncSignal)} valid`, async () => {
      const asyncSignal = createAsyncSignal($(async () => 123));
      expect(
        (asyncSignal as AsyncSignalImpl<number>).$flags$ & ComputedSignalFlags.INVALID
      ).toBeTruthy();
      await asyncSignal.promise();
      expect((asyncSignal as AsyncSignalImpl<number>).$untrackedValue$).toBe(123);
      const objs = await serialize(asyncSignal);
      const restored = deserialize(objs)[0] as AsyncSignal<number>;
      expect(isSignal(restored)).toBeTruthy();
      expect((restored as AsyncSignalImpl<number>).$untrackedValue$).toBe(123);
      expect(
        (restored as AsyncSignalImpl<number>).$flags$ & ComputedSignalFlags.INVALID
      ).toBeFalsy();
    });
    it(`${title(TypeIds.AsyncSignal)} invalid`, async () => {
      const asyncSignal = createAsyncSignal(
        $(async () => 123),
        {
          timeout: 1000,
          concurrency: 3,
        }
      );
      const objs = await serialize(asyncSignal);
      const restored = deserialize(objs)[0] as AsyncSignal<number>;
      expect(isSignal(restored)).toBeTruthy();
      expect(
        (restored as AsyncSignalImpl<number>).$flags$ & ComputedSignalFlags.INVALID
      ).toBeTruthy();
      await restored.promise();
      expect((restored as AsyncSignalImpl<number>).$untrackedValue$).toBe(123);
      expect((restored as AsyncSignalImpl<number>).$concurrency$).toBe(3);
      expect((restored as AsyncSignalImpl<number>).$timeoutMs$).toBe(1000);
    });
    // this requires a domcontainer
    it(title(TypeIds.Store), async () => {
      const orig: any = { a: { b: true } };
      orig.orig = orig;
      const storeSrc = createStore<any>(null, orig, StoreFlags.RECURSIVE);
      storeSrc.c = storeSrc; // circular ref
      orig.a.store = storeSrc;

      const objs = await serialize(orig, storeSrc);
      const container = _createDeserializeContainer(objs);
      const [origRestored, store] = container.$state$ as any[];
      expect(store).toHaveProperty('a');
      expect(store.a).toHaveProperty('b', true);
      expect(store).toHaveProperty('c', store);
      expect(origRestored.orig).toBe(origRestored);
      expect(store.orig).toBe(store);
      expect(origRestored.a.store).toBe(store);
      expect(store.a.store).toBe(store);
      store.orig.hello = 123;
      expect((origRestored as any).hello).toBe(123);
      expect(container.$pendingStoreTargets$).toBeUndefined();
    });
    it.todo(title(TypeIds.FormData));
    it.todo(title(TypeIds.JSXNode));
    it.todo(title(TypeIds.PropsProxy));
    it(title(TypeIds.SubscriptionData), async () => {
      const objs = await serialize(
        new SubscriptionData({ $isConst$: true, $scopedStyleIdPrefix$: null })
      );
      const effect = deserialize(objs)[0] as SubscriptionData;
      expect(effect).toBeInstanceOf(SubscriptionData);
      expect(effect.data).toEqual({ $isConst$: true, $scopedStyleIdPrefix$: null });
    });
    it.each([undefined, SubscriptionPatchChannel.Pending, SubscriptionPatchChannel.Error] as const)(
      title(TypeIds.SubscriptionPatch) + ' %s',
      async (channel) => {
        const qrl = inlinedQrl(0, 's_zero') as any;
        const signalTask = new Task(TaskFlags.TASK, 0, {} as any, qrl, null);
        const storeTask = new Task(TaskFlags.TASK, 0, {} as any, qrl, null);
        const signalEffect = new EffectSubscription(
          signalTask,
          EffectProperty.COMPONENT,
          null,
          null
        );
        const storeEffect = new EffectSubscription(storeTask, EffectProperty.COMPONENT, null, null);
        const objs = await serialize([
          new SubscriptionPatch(7, new Set([signalEffect]), channel),
          new SubscriptionPatch(8, new Map([['count', new Set([storeEffect])]])),
        ]);
        const [signalPatch, storePatch] = deserialize(objs)[0] as SubscriptionPatch[];

        expect(signalPatch).toBeInstanceOf(SubscriptionPatch);
        expect(signalPatch.rootId).toBe(7);
        expect(signalPatch.channel).toBe(channel);
        expect(signalPatch.subscriptions).toBeInstanceOf(Set);
        const restoredSignalEffect = [...(signalPatch.subscriptions as Set<EffectSubscription>)][0];
        expect(restoredSignalEffect.consumer).toBeInstanceOf(Task);
        expect(
          (restoredSignalEffect.consumer as Task)[_EFFECT_BACK_REF]!.get(EffectProperty.COMPONENT)
        ).toBe(restoredSignalEffect);

        expect(storePatch).toBeInstanceOf(SubscriptionPatch);
        expect(storePatch.rootId).toBe(8);
        expect(storePatch.subscriptions).toBeInstanceOf(Map);
        const restoredStoreEffects = (
          storePatch.subscriptions as Map<string, Set<EffectSubscription>>
        ).get('count')!;
        expect(restoredStoreEffects.size).toBe(1);
        expect([...restoredStoreEffects][0].consumer).toBeInstanceOf(Task);
      }
    );
    it(title(TypeIds.SubscriptionData) + ' const false', async () => {
      const objs = await serialize(
        new SubscriptionData({ $isConst$: false, $scopedStyleIdPrefix$: null })
      );
      const effect = deserialize(objs)[0] as SubscriptionData;
      expect(effect).toBeInstanceOf(SubscriptionData);
      expect(effect.data).toEqual({ $isConst$: false, $scopedStyleIdPrefix$: null });
    });
  });

  describe('effect backref restoration', () => {
    /**
     * _EFFECT_BACK_REF is not serialized; it is restored during inflate These tests serialize
     * different consumers (Task, Signal, ComputedSignal) with effect subscriptions, then assert
     * that after deserialize each consumer has the same effect backrefs (map from property ->
     * EffectSubscription).
     */
    it('restores effect backref when consumer is Task', async () => {
      const qrl = inlinedQrl(0, 's_zero') as any;
      const shared = { x: 1 };
      const task = new Task(TaskFlags.TASK, 0, shared as any, qrl, null);
      const effect = new EffectSubscription(task, EffectProperty.COMPONENT, null, null);
      const carrier = createSignal(0);
      (carrier as SignalImpl).$effects$ = new Set([effect]);

      const objs = await serialize(task, carrier);
      const [restoredTask, restoredCarrier] = deserialize(objs) as [Task, SignalImpl];
      const restoredEffect = [...restoredCarrier.$effects$!][0];

      expect(restoredTask[_EFFECT_BACK_REF]).toBeDefined();
      expect(restoredTask[_EFFECT_BACK_REF]!.get(EffectProperty.COMPONENT)).toBe(restoredEffect);
      expect(restoredEffect.consumer).toBe(restoredTask);
      expect(restoredEffect.property).toBe(EffectProperty.COMPONENT);
    });

    it('restores effect backref when consumer is SignalImpl', async () => {
      const consumerSignal = createSignal('hi');
      const effect = new EffectSubscription(
        consumerSignal as SignalImpl,
        EffectProperty.VNODE,
        null,
        null
      );
      const carrier = createSignal(0);
      (carrier as SignalImpl).$effects$ = new Set([effect]);

      const objs = await serialize(consumerSignal, carrier);
      const [restoredConsumer, restoredCarrier] = deserialize(objs) as [SignalImpl, SignalImpl];
      const restoredEffect = [...restoredCarrier.$effects$!][0];

      expect((restoredConsumer as any)[_EFFECT_BACK_REF]).toBeDefined();
      expect((restoredConsumer as any)[_EFFECT_BACK_REF].get(EffectProperty.VNODE)).toBe(
        restoredEffect
      );
      expect(restoredEffect.consumer).toBe(restoredConsumer);
      expect(restoredEffect.property).toBe(EffectProperty.VNODE);
    });

    it('restores effect backref when consumer is ComputedSignalImpl', async () => {
      const computed = createComputed$(() => 1, { serializationStrategy: 'always' });
      const impl = computed as unknown as ComputedSignalImpl<number>;
      const effect = new EffectSubscription(impl, EffectProperty.VNODE, null, null);
      const carrier = createSignal(0);
      (carrier as SignalImpl).$effects$ = new Set([effect]);

      const objs = await serialize(impl, carrier);
      const [restoredComputed, restoredCarrier] = deserialize(objs) as [
        ComputedSignalImpl<number>,
        SignalImpl,
      ];
      const restoredEffect = [...restoredCarrier.$effects$!][0];

      expect(restoredComputed[_EFFECT_BACK_REF]).toBeDefined();
      expect(restoredComputed[_EFFECT_BACK_REF]!.get(EffectProperty.VNODE)).toBe(restoredEffect);
      expect(restoredEffect.consumer).toBe(restoredComputed);
      expect(restoredEffect.property).toBe(EffectProperty.VNODE);
    });

    it('restores multiple effect backrefs on the same consumer (Task)', async () => {
      const qrl = inlinedQrl(0, 's_zero') as any;
      const shared = {} as any;
      const task = new Task(TaskFlags.TASK, 0, shared, qrl, null);
      const effect1 = new EffectSubscription(task, EffectProperty.COMPONENT, null, null);
      const effect2 = new EffectSubscription(task, 'customProp', null, null);
      const carrier = createSignal(0);
      (carrier as SignalImpl).$effects$ = new Set([effect1, effect2]);

      const objs = await serialize(task, carrier);
      const [restoredTask, restoredCarrier] = deserialize(objs) as [Task, SignalImpl];
      const effects = [...restoredCarrier.$effects$!];

      expect(restoredTask[_EFFECT_BACK_REF]).toBeDefined();
      expect(restoredTask[_EFFECT_BACK_REF]!.size).toBe(2);
      expect(restoredTask[_EFFECT_BACK_REF]!.get(EffectProperty.COMPONENT)).toBe(effects[0]);
      expect(restoredTask[_EFFECT_BACK_REF]!.get('customProp')).toBe(effects[1]);
      expect(effects[0].consumer).toBe(restoredTask);
      expect(effects[1].consumer).toBe(restoredTask);
    });

    it('restores effect backref with string property (e.g. attribute name)', async () => {
      const consumerSignal = createSignal(0);
      const effect = new EffectSubscription(consumerSignal as SignalImpl, 'data-value', null, null);
      const carrier = createSignal(null);
      (carrier as SignalImpl).$effects$ = new Set([effect]);

      const objs = await serialize(consumerSignal, carrier);
      const [restoredConsumer, restoredCarrier] = deserialize(objs) as [SignalImpl, SignalImpl];
      const restoredEffect = [...restoredCarrier.$effects$!][0];

      expect((restoredConsumer as any)[_EFFECT_BACK_REF].get('data-value')).toBe(restoredEffect);
      expect(restoredEffect.property).toBe('data-value');
    });
  });

  describe('a QRL run while a computed is being preloaded', () => {
    const lazyQrl = (symbol: string, captures: unknown[] | null = null) =>
      createQRL(`${symbol}.js`, symbol, () => {}, null, captures) as QRLInternal;
    const lazyComputed = (symbol = 's_computed') => createComputedQrl(lazyQrl(symbol) as any);
    const pendingReleases: (() => void)[] = [];
    const mockModules = ({
      held = [],
      failing,
      failingOnce,
      isServer = false,
      modules = {},
    }: {
      held?: string[];
      failing?: string;
      failingOnce?: string;
      isServer?: boolean;
      modules?: Record<string, (...args: any[]) => unknown>;
    }) => {
      const ran: string[] = [];
      const releases = new Map<string, () => void>();
      const heldModules = new Map<string, Promise<unknown>>();
      let hasFailedOnce = false;
      for (let i = 0; i < held.length; i++) {
        const symbol = held[i];
        heldModules.set(
          symbol,
          new Promise((resolve) => {
            const release = () => resolve(modules[symbol] ?? (() => {}));
            releases.set(symbol, release);
            pendingReleases.push(release);
          })
        );
      }
      setPlatform({
        ...getTestPlatform(),
        isServer,
        importSymbol: (_element, _chunk, symbol) => {
          if (symbol === failing || (symbol === failingOnce && !hasFailedOnce)) {
            hasFailedOnce ||= symbol === failingOnce;
            return Promise.reject(new Error('failed to load'));
          }
          return heldModules.get(symbol) ?? modules[symbol] ?? (() => ran.push(symbol));
        },
      });
      const release = (symbol = held[0]) => releases.get(symbol)!();
      return { release, ran };
    };
    const runAsTask = (qrl: QRLInternal) =>
      runTask(
        new Task(TaskFlags.TASK, 0, {} as any, qrl as any, null),
        { $locale$: 'en', handleError: vi.fn() } as any,
        {} as any
      );
    const handlerWithoutCaptures = () =>
      createQRL('s_handler.js', 's_handler', null, null, null) as QRLInternal;
    const startPreloadingAComputed = async () => {
      const objs = await serialize(lazyQrl('s_first', [lazyComputed()]));
      const { release, ran } = mockModules({ held: ['s_computed'] });
      const [first] = deserialize(objs) as QRLInternal[];
      void first();
      return { release, ran, computed: first.getCaptured()![0] };
    };

    const settle = (run: Promise<unknown>) => {
      const outcome: { value: unknown } = { value: 'pending' };
      run.then(
        () => (outcome.value = 'ran'),
        (error) => (outcome.value = error)
      );
      return outcome;
    };

    let platformBeforeTest: ReturnType<typeof getPlatform>;
    beforeEach(() => {
      platformBeforeTest = getPlatform();
    });
    afterEach(async () => {
      const releases = pendingReleases.splice(0);
      for (let i = 0; i < releases.length; i++) {
        releases[i]();
      }
      await delay(0);
      setPlatform(platformBeforeTest);
    });

    const expectTaskToWaitForAComputedReachedThrough = async (
      capture: (computed: unknown) => unknown,
      computed: unknown = lazyComputed()
    ) => {
      const objs = await serialize(
        lazyQrl('s_first', [computed]),
        lazyQrl('s_task', [capture(computed)])
      );
      const { release, ran } = mockModules({ held: ['s_computed'] });
      const [first, task] = deserialize(objs) as QRLInternal[];

      void first();
      void runAsTask(task);
      await delay(0);
      expect(ran).toEqual([]);
      release();
      await delay(0);
      expect(ran.sort()).toEqual(['s_first', 's_task']);
    };

    describe('computeds it waits for', () => {
      it('one it captures', async () => {
        const objs = await serialize(lazyQrl('s_handler', [lazyComputed()]));
        const { release, ran } = mockModules({ held: ['s_computed'] });
        const [handler] = deserialize(objs) as QRLInternal[];

        void handler();
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await delay(0);
        expect(ran).toEqual(['s_handler']);
      });

      it('one it captures that another QRL restored first', async () => {
        const computed = lazyComputed();
        const objs = await serialize(
          lazyQrl('s_first', [computed]),
          lazyQrl('s_second', [computed])
        );
        const { release, ran } = mockModules({ held: ['s_computed'] });
        const [first, second] = deserialize(objs) as QRLInternal[];

        void first();
        void second();
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await delay(0);
        expect(ran.sort()).toEqual(['s_first', 's_second']);
      });

      it('one inside props', async () => {
        await expectTaskToWaitForAComputedReachedThrough((computed) =>
          createComponentProps({ total: computed }, null)
        );
        await expectTaskToWaitForAComputedReachedThrough((computed) =>
          createComponentProps({}, { total: computed })
        );
      });

      it('one inside a store', async () => {
        await expectTaskToWaitForAComputedReachedThrough((computed) =>
          createStore(null, { total: computed }, StoreFlags.RECURSIVE)
        );
      });

      it('one several levels deep that another QRL restored first', async () => {
        await expectTaskToWaitForAComputedReachedThrough((computed) => ({
          stats: { totals: [computed] },
        }));
      });

      it('one several levels deep, even when its own restore starts another preload', async () => {
        const computed = lazyComputed();
        const objs = await serialize(
          lazyQrl('s_first', [computed]),
          lazyQrl('s_task', [{ stats: { totals: [computed] } }, lazyComputed('s_other')])
        );
        const { release, ran } = mockModules({ held: ['s_computed'] });
        const [first, task] = deserialize(objs) as QRLInternal[];

        void first();
        void runAsTask(task);
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await delay(0);
        expect(ran.sort()).toEqual(['s_first', 's_task']);
      });

      it('one inside a map, a set and a signal value', async () => {
        await expectTaskToWaitForAComputedReachedThrough((computed) => ({
          byName: new Map([['total', new Set([createSignal({ inner: computed })])]]),
        }));
      });

      it("one among a wrapped signal's inputs", async () => {
        await expectTaskToWaitForAComputedReachedThrough((computed) =>
          _fnSignal(
            (p0: { value: unknown }) => p0.value,
            [computed as { value: unknown }],
            '(p0)=>p0.value'
          )
        );
      });

      it('one passed as an argument', async () => {
        const objs = await serialize(lazyQrl('s_first', [lazyComputed()]), lazyQrl('s_pick'));
        const { release, ran } = mockModules({ held: ['s_computed'] });
        const [first, pick] = deserialize(objs) as QRLInternal[];

        void first();
        void pick(first.getCaptured()![0]);
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await delay(0);
        expect(ran.sort()).toEqual(['s_first', 's_pick']);
      });

      it('one that a computed it reaches reads', async () => {
        const outer = createComputedQrl(lazyQrl('s_outer', [lazyComputed('s_inner')]) as any);
        const objs = await serialize(lazyQrl('s_first', [outer]), lazyQrl('s_handler', [outer]));
        const { release, ran } = mockModules({ held: ['s_inner'] });
        const [first, handler] = deserialize(objs) as QRLInternal[];

        void first();
        void handler();
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await delay(0);
        expect(ran.sort()).toEqual(['s_first', 's_handler']);
      });

      it('one with no value', async () => {
        const computed = createComputedQrl(
          createQRL('s_computed.js', 's_computed', () => 3, null, null) as any,
          { serializationStrategy: 'never' }
        );
        expect((computed as { value: number }).value).toBe(3);

        await expectTaskToWaitForAComputedReachedThrough((value) => ({ total: value }), computed);
      });

      it('one used as a map key', async () => {
        const { release, ran, computed } = await startPreloadingAComputed();
        void handlerWithoutCaptures()(new Map([[computed, 'total']]));
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await delay(0);
        expect(ran.sort()).toEqual(['s_first', 's_handler']);
      });

      it('one put within its reach while it waited: a store field swapped to another computed waits for that one too', async () => {
        const store = createStore<{ total: unknown }>(
          null,
          { total: lazyComputed('s_total') },
          StoreFlags.RECURSIVE
        );
        const objs = await serialize(
          lazyQrl('s_task', [store]),
          lazyQrl('s_other', [lazyComputed('s_count')])
        );
        const { release, ran } = mockModules({ held: ['s_total', 's_count'] });
        const [task, other] = deserialize(objs) as QRLInternal[];

        const running = runAsTask(task);
        await delay(0);
        void other();
        (task.getCaptured()![0] as { total: unknown }).total = other.getCaptured()![0];
        release('s_total');
        await delay(0);
        expect(ran).toEqual([]);
        release('s_count');
        await running;
        expect(ran.sort()).toEqual(['s_other', 's_task']);
      });
    });

    describe('a task runs once', () => {
      it('when it reads the computed after an await', async () => {
        const computed = lazyComputed();
        const objs = await serialize(lazyQrl('s_first', [computed]), lazyQrl('s_task', [computed]));
        const { release, ran } = mockModules({
          held: ['s_computed'],
          modules: {
            s_computed: () => 6,
            s_task: async () => {
              const total = _capturesObj._![0] as { value: number };
              ran.push('task started');
              await delay(0);
              ran.push(`task read ${total.value}`);
            },
          },
        });
        const [first, task] = deserialize(objs) as QRLInternal[];

        void first();
        const running = runAsTask(task);
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await running;
        expect(ran.filter((entry) => entry !== 's_first')).toEqual(['task started', 'task read 6']);
      });

      it('when it reads the computed only inside the branch it takes', async () => {
        const computed = lazyComputed();
        const objs = await serialize(
          lazyQrl('s_first', [computed]),
          lazyQrl('s_task', [{ isOpen: true }, computed])
        );
        const { release, ran } = mockModules({
          held: ['s_computed'],
          modules: {
            s_computed: () => 6,
            s_task: () => {
              const [panel, total] = _capturesObj._! as [
                { isOpen: boolean },
                { untrackedValue: number },
              ];
              ran.push('task started');
              if (panel.isOpen) {
                ran.push(`task read ${total.untrackedValue}`);
              }
            },
          },
        });
        const [first, task] = deserialize(objs) as QRLInternal[];

        void first();
        const running = runAsTask(task);
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await running;
        expect(ran.filter((entry) => entry !== 's_first')).toEqual(['task started', 'task read 6']);
      });

      it('when it reads the computed through a helper function', async () => {
        const computed = lazyComputed();
        const objs = await serialize(lazyQrl('s_first', [computed]), lazyQrl('s_task', [computed]));
        const { release, ran } = mockModules({
          held: ['s_computed'],
          modules: {
            s_computed: () => 6,
            s_task: () => {
              const total = _capturesObj._![0] as { untrackedValue: number };
              const readTotal = () => total.untrackedValue;
              ran.push('task started');
              ran.push(`task read ${readTotal()}`);
            },
          },
        });
        const [first, task] = deserialize(objs) as QRLInternal[];

        void first();
        const running = runAsTask(task);
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await running;
        expect(ran.filter((entry) => entry !== 's_first')).toEqual(['task started', 'task read 6']);
      });

      it('when it calls a $() callback that reads the computed, and so does the callback', async () => {
        const computed = lazyComputed();
        const objs = await serialize(
          lazyQrl('s_first', [computed]),
          lazyQrl('s_task', [lazyQrl('s_read_total', [computed])])
        );
        const { release, ran } = mockModules({
          held: ['s_computed'],
          modules: {
            s_computed: () => 6,
            s_read_total: () => {
              const total = _capturesObj._![0] as { untrackedValue: number };
              ran.push('callback started');
              return total.untrackedValue;
            },
            s_task: async () => {
              const readTotal = _capturesObj._![0] as () => Promise<number>;
              ran.push('task started');
              ran.push(`task read ${await readTotal()}`);
            },
          },
        });
        const [first, task] = deserialize(objs) as QRLInternal[];

        void first();
        const running = runAsTask(task);
        await delay(0);
        release();
        await running;
        expect(ran.filter((entry) => entry !== 's_first')).toEqual([
          'task started',
          'callback started',
          'task read 6',
        ]);
      });
    });

    describe('a task runs twice', () => {
      it('when the computed is first restored during an await', async () => {
        const store = createStore<{ total?: unknown }>(null, {}, StoreFlags.RECURSIVE);
        const objs = await serialize(
          lazyQrl('s_task', [store]),
          lazyQrl('s_other', [lazyComputed()])
        );
        let resume!: () => void;
        const paused = new Promise<void>((resolve) => (resume = resolve));
        const { release, ran } = mockModules({
          held: ['s_computed'],
          modules: {
            s_computed: () => 6,
            s_task: async () => {
              const state = _capturesObj._![0] as { total: { value: number } };
              ran.push('task started');
              await paused;
              ran.push(`task read ${state.total.value}`);
            },
          },
        });
        const [task, other] = deserialize(objs) as QRLInternal[];

        const running = runAsTask(task);
        await delay(0);
        void other();
        (task.getCaptured()![0] as { total?: unknown }).total = other.getCaptured()![0];
        resume();
        await delay(0);
        release();
        await running;
        expect(ran.filter((entry) => entry.startsWith('task'))).toEqual([
          'task started',
          'task started',
          'task read 6',
        ]);
      });
    });

    describe('later calls', () => {
      it('a second call made while the first waits also waits', async () => {
        const objs = await serialize(lazyQrl('s_handler', [lazyComputed()]));
        const { release, ran } = mockModules({ held: ['s_computed'] });
        const [handler] = deserialize(objs) as QRLInternal[];

        void handler();
        void handler();
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await delay(0);
        expect(ran).toEqual(['s_handler', 's_handler']);
      });

      it('a later call waits for a computed it reaches whose preload started since', async () => {
        const store = createStore<{ total?: unknown }>(null, {}, StoreFlags.RECURSIVE);
        const objs = await serialize(
          lazyQrl('s_handler', [store]),
          lazyQrl('s_other', [lazyComputed()])
        );
        const { release, ran } = mockModules({ held: ['s_computed'] });
        const [handler, other] = deserialize(objs) as QRLInternal[];

        await handler();
        expect(ran).toEqual(['s_handler']);
        void other();
        (handler.getCaptured()![0] as { total?: unknown }).total = other.getCaptured()![0];
        void handler();
        await delay(0);
        expect(ran).toEqual(['s_handler']);
        release();
        await delay(0);
        expect(ran.sort()).toEqual(['s_handler', 's_handler', 's_other']);
      });
    });

    describe("computeds it doesn't wait for", () => {
      it('one only another QRL captures', async () => {
        const objs = await serialize(
          lazyQrl('s_first', [lazyComputed('s_unread')]),
          lazyQrl('s_handler', [lazyComputed()])
        );
        const { release, ran } = mockModules({ held: ['s_unread', 's_computed'] });
        const [first, handler] = deserialize(objs) as QRLInternal[];

        void first();
        void handler();
        await delay(0);
        expect(ran).toEqual([]);
        release('s_computed');
        await delay(0);
        expect(ran).toEqual(['s_handler']);
      });

      it('one that reads a signal it writes', async () => {
        const count = createSignal(1);
        const computed = createComputedQrl(
          createQRL(
            's_computed.js',
            's_computed',
            () => (_capturesObj._![0] as { value: number }).value * 2,
            null,
            [count]
          ) as any
        );
        expect(computed.value).toBe(2);
        const objs = await serialize(lazyQrl('s_writer', [count]), lazyQrl('s_other', [computed]));
        const { ran } = mockModules({ held: ['s_computed'] });
        const [writer, other] = deserialize(objs) as QRLInternal[];

        void other();
        expect((writer.getCaptured()![0] as SignalImpl<number>).$effects$?.size).toBe(1);
        void writer();
        await delay(0);
        expect(ran).toEqual(['s_writer']);
      });

      it('one captured by a $() callback among its values', async () => {
        const computed = lazyComputed();
        const objs = await serialize(
          lazyQrl('s_first', [computed]),
          lazyQrl('s_handler', [lazyQrl('s_callback', [computed])])
        );
        const { ran } = mockModules({ held: ['s_computed'] });
        const [first, handler] = deserialize(objs) as QRLInternal[];

        void first();
        void handler();
        await delay(0);
        expect(ran).toEqual(['s_handler']);
      });

      it('one inside a value marked noSerialize', async () => {
        const { ran, computed } = await startPreloadingAComputed();

        void handlerWithoutCaptures()(noSerialize({ total: computed, readTotal: () => 0 }));
        await delay(0);
        expect(ran).toEqual(['s_handler']);
      });

      it('an async computed that has a value, from an async useComputed$ or useResource$', async () => {
        const computed = lazyComputed();
        const fromResource = createAsyncSignal(
          createQRL('s_async.js', 's_async', () => Promise.resolve(5), null, [computed]) as any
        );
        const fromAsyncComputed = createComputedQrl(
          createQRL('s_async_computed.js', 's_async_computed', () => Promise.resolve(6), null, [
            computed,
          ]) as any
        );
        await (fromResource as any).promise();
        await (fromAsyncComputed as any).promise();
        const objs = await serialize(
          lazyQrl('s_first', [computed]),
          lazyQrl('s_task', [fromResource, fromAsyncComputed])
        );
        const { ran } = mockModules({ held: ['s_computed'] });
        const [first, task] = deserialize(objs) as QRLInternal[];

        void first();
        void runAsTask(task);
        await delay(0);
        expect(ran).toEqual(['s_task']);
      });

      it('one read only by a plain function passed to it', async () => {
        const { ran, computed } = await startPreloadingAComputed();
        void handlerWithoutCaptures()(() => (computed as { value: unknown }).value);
        await delay(0);
        expect(ran).toEqual(['s_handler']);
      });

      it('one held by a class instance', async () => {
        const { ran, computed } = await startPreloadingAComputed();
        class Cart {
          constructor(readonly total: unknown) {}
        }
        void handlerWithoutCaptures()(new Cart(computed));
        await delay(0);
        expect(ran).toEqual(['s_handler']);
      });
    });

    describe('looking through its values', () => {
      it("doesn't happen while no computed is being preloaded", async () => {
        stopWalkCheck();
        let looks = 0;
        const watched = new Proxy(
          {},
          {
            ownKeys: (target) => {
              looks++;
              return Reflect.ownKeys(target);
            },
          }
        );
        const objs = await serialize(lazyQrl('s_first', [lazyComputed()]));
        const { ran } = mockModules({ held: ['s_computed'] });
        const handler = handlerWithoutCaptures();

        await handler(watched);
        expect(looks).toBe(0);

        const [first] = deserialize(objs) as QRLInternal[];
        void first();
        await handler(watched);
        expect(looks).toBeGreaterThan(0);
        expect(ran).toEqual(['s_handler', 's_handler']);
      });

      it('goes through a structure deeper than the call stack', async () => {
        const { release, ran, computed } = await startPreloadingAComputed();
        let deep: object = { total: computed };
        for (let i = 0; i < 100_000; i++) {
          deep = { next: deep };
        }
        void handlerWithoutCaptures()(deep);
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await delay(0);
        expect(ran.sort()).toEqual(['s_first', 's_handler']);
      });

      it('never runs a getter or reads through a store proxy', async () => {
        const { ran } = await startPreloadingAComputed();
        let getterRuns = 0;
        const countGetterRun = () => {
          getterRuns++;
          return undefined;
        };
        await handlerWithoutCaptures()(
          {
            get total() {
              return countGetterRun();
            },
          },
          createStore(
            null,
            {
              get label() {
                return countGetterRun();
              },
            },
            StoreFlags.RECURSIVE
          )
        );
        expect(getterRuns).toBe(0);
        expect(ran).toEqual(['s_handler']);
      });

      it("an argument that carries methods, like a React event, doesn't make it wait", async () => {
        const { ran } = await startPreloadingAComputed();
        class ReactLikeEvent {
          isDefaultPrevented = () => false;
        }
        void handlerWithoutCaptures()(new ReactLikeEvent());
        await delay(0);
        expect(ran).toEqual(['s_handler']);
      });

      it('never reads from a noSerialize value, even one that throws when read', async () => {
        const { ran } = await startPreloadingAComputed();
        const { proxy, revoke } = Proxy.revocable({}, {});
        noSerialize(proxy);
        revoke();
        await handlerWithoutCaptures()(proxy);
        expect(ran).toEqual(['s_handler']);
      });

      it('never looks inside a class instance, even one that leads to a value that throws', async () => {
        const { ran } = await startPreloadingAComputed();
        const { proxy, revoke } = Proxy.revocable({}, {});
        revoke();
        class EventWithAView {
          view = { frame: proxy };
        }
        await handlerWithoutCaptures()(new EventWithAView());
        expect(ran).toEqual(['s_handler']);
      });

      it('never looks inside a DOM element, with no global Node', async () => {
        const { ran } = await startPreloadingAComputed();
        const { proxy, revoke } = Proxy.revocable({}, {});
        revoke();
        const element = createDocument().createElement('div') as Element & { frame?: object };
        element.frame = proxy;
        expect(typeof Node).toBe('undefined');
        await handlerWithoutCaptures()(element);
        expect(ran).toEqual(['s_handler']);
      });

      it('looks inside an object that has no prototype', async () => {
        const { release, ran, computed } = await startPreloadingAComputed();
        void handlerWithoutCaptures()(Object.assign(Object.create(null), { total: computed }));
        await delay(0);
        expect(ran).toEqual([]);
        release();
        await delay(0);
        expect(ran.sort()).toEqual(['s_first', 's_handler']);
      });

      it('never calls a method of a value it looks through: a Map with its own entries() is read without calling it', async () => {
        const { ran } = await startPreloadingAComputed();
        const ownEntries = vi.fn(() => new Map().entries());
        const map = new Map([['total', 1]]);
        map.entries = ownEntries;
        await handlerWithoutCaptures()(map);
        expect(ownEntries).not.toHaveBeenCalled();
        expect(ran).toEqual(['s_handler']);
      });
    });

    const callQrl = (qrl: unknown, ...args: unknown[]) =>
      (qrl as (...args: unknown[]) => unknown)(...args);
    const inlinedComputed = (symbol: string) => createComputedQrl(inlinedQrl(() => 1, symbol));
    const holdPreloadOf = (computed: object) => {
      let release!: () => void;
      trackPreload(computed, () => new Promise<void>((resolve) => (release = resolve)));
      pendingReleases.push(release);
      return release;
    };
    const clickHandler = (captures: unknown[]) => {
      const runs = { count: 0 };
      return { runs, handler: inlinedQrl(() => runs.count++, 's_click', captures) };
    };
    const expectNextCallToWaitFor = async (
      release: () => void,
      { runs, handler }: ReturnType<typeof clickHandler>
    ) => {
      const runsBefore = runs.count;
      const waiting = callQrl(handler);
      expect(runs.count).toBe(runsBefore);
      release();
      await waiting;
      expect(runs.count).toBe(runsBefore + 1);
    };

    describe('looking through a value once', () => {
      const countLooks = () => {
        const looks = { count: 0 };
        const watched = new Proxy(
          {},
          {
            ownKeys: (target) => {
              looks.count++;
              return Reflect.ownKeys(target);
            },
          }
        );
        return { looks, watched };
      };

      beforeEach(() => {
        mockModules({});
      });

      it("reuses a store's answer for every QRL that reaches it: 1,000 row QRLs sharing one store look through it once", () => {
        holdPreloadOf(inlinedComputed('s_unrelated'));
        const { looks, watched } = countLooks();
        const store = createStore(null, { watched, rows: [{ id: 1 }] }, StoreFlags.RECURSIVE);
        let runs = 0;
        const rowQrls = Array.from({ length: 1000 }, (_, index) =>
          inlinedQrl(() => runs++, 's_row', [{ index, store }])
        );
        looks.count = 0;

        for (let index = 0; index < rowQrls.length; index++) {
          callQrl(rowQrls[index]);
        }

        expect(runs).toBe(1000);
        expect(looks.count).toBe(1);
      });

      it('reuses the answer on later calls: a handler that writes a string into its store looks through it on the first call only', () => {
        holdPreloadOf(inlinedComputed('s_unrelated'));
        const { looks, watched } = countLooks();
        const store = createStore(null, { watched, query: '' }, StoreFlags.RECURSIVE);
        const handler = inlinedQrl((query: string) => (store.query = query), 's_input', [store]);
        looks.count = 0;

        callQrl(handler, 'a');
        callQrl(handler, 'ab');
        callQrl(handler, 'abc');

        expect(store.query).toBe('abc');
        expect(looks.count).toBe(1);
      });

      it("reuses the answer after a wrapped signal computes a new object: a wrapped { active: on.value } read after on flips doesn't make the handler look through its store again", () => {
        holdPreloadOf(inlinedComputed('s_unrelated'));
        const { looks, watched } = countLooks();
        const store = createStore(null, { watched }, StoreFlags.RECURSIVE);
        const on = createSignal(false);
        const wrapped = _fnSignal(
          (p0: { value: boolean }) => ({ active: p0.value }),
          [on],
          '(p0)=>({active:p0.value})'
        );
        const click = clickHandler([store, wrapped]);
        looks.count = 0;
        callQrl(click.handler);

        on.value = true;
        expect(wrapped.value).toEqual({ active: true });
        callQrl(click.handler);

        expect(looks.count).toBe(1);
      });

      it('looks again after an object is written into a signal: a handler that writes a new array on each call looks through its store each time', () => {
        holdPreloadOf(inlinedComputed('s_unrelated'));
        const { looks, watched } = countLooks();
        const store = createStore(null, { watched }, StoreFlags.RECURSIVE);
        const results = createSignal<number[]>([]);
        const handler = inlinedQrl((id: number) => (results.value = [id]), 's_input', [
          store,
          results,
        ]);
        looks.count = 0;

        callQrl(handler, 1);
        callQrl(handler, 2);
        callQrl(handler, 3);

        expect(looks.count).toBe(3);
      });

      it('looks again after an object is written into a store: store.picked = { total } makes the next call wait for total', async () => {
        const total = inlinedComputed('s_total');
        const release = holdPreloadOf(total);
        const store = createStore<{ picked: object | null }>(
          null,
          { picked: null },
          StoreFlags.RECURSIVE
        );
        const click = clickHandler([store]);
        callQrl(click.handler);
        expect(click.runs.count).toBe(1);

        store.picked = { total };

        await expectNextCallToWaitFor(release, click);
      });

      it('looks again after a computed starts loading: a store looked through before total started loading makes the next call wait for total', async () => {
        holdPreloadOf(inlinedComputed('s_unrelated'));
        const total = inlinedComputed('s_total');
        const store = createStore(null, { total }, StoreFlags.RECURSIVE);
        const click = clickHandler([store]);
        callQrl(click.handler);
        expect(click.runs.count).toBe(1);

        const release = holdPreloadOf(total);

        await expectNextCallToWaitFor(release, click);
      });

      it('looks again after untrackedValue is written: picked.untrackedValue = { total } makes the next call wait for total', async () => {
        const total = inlinedComputed('s_total');
        const release = holdPreloadOf(total);
        const picked = createSignal<object>({ label: 'a' });
        const click = clickHandler([picked]);
        callQrl(click.handler);
        expect(click.runs.count).toBe(1);

        picked.untrackedValue = { total };

        await expectNextCallToWaitFor(release, click);
      });

      it('looks again after a component writes its own props: props.item = { total } makes the next call wait for total', async () => {
        const total = inlinedComputed('s_total');
        const release = holdPreloadOf(total);
        const props = createComponentProps({ item: null }, null) as { item: object | null };
        const click = clickHandler([props]);
        callQrl(click.handler);
        expect(click.runs.count).toBe(1);

        props.item = { total };

        await expectNextCallToWaitFor(release, click);
      });

      it('looks again after an async computed gets a new value: results resolving to { total } makes the next call wait for total', async () => {
        const total = inlinedComputed('s_total');
        const release = holdPreloadOf(total);
        const results = createAsyncSignal(
          inlinedQrl(() => Promise.resolve({ total }), 's_results', [])
        );
        const click = clickHandler([results]);
        callQrl(click.handler);
        expect(click.runs.count).toBe(1);

        await (results as any).promise();

        await expectNextCallToWaitFor(release, click);
      });

      it('looks again after untrackedValue is written on an async computed: results.untrackedValue = { total } makes the next call wait for total', async () => {
        const total = inlinedComputed('s_total');
        const release = holdPreloadOf(total);
        const results = createAsyncSignal(
          inlinedQrl(() => Promise.resolve({ label: 'a' } as object), 's_results', [])
        );
        await (results as any).promise();
        const click = clickHandler([results]);
        callQrl(click.handler);
        expect(click.runs.count).toBe(1);

        results.untrackedValue = { total };

        await expectNextCallToWaitFor(release, click);
      });

      it.each(['trigger', 'force'] as const)(
        'looks again after %s(): rows.value.push({ total }) then that call makes the next call wait for total',
        async (notify) => {
          const total = inlinedComputed('s_total');
          const release = holdPreloadOf(total);
          const rows = createSignal<object[]>([{ label: 'a' }]);
          const click = clickHandler([rows]);
          callQrl(click.handler);
          expect(click.runs.count).toBe(1);

          rows.value.push({ label: 'c', total });
          (rows as SignalImpl<object[]>)[notify]();

          await expectNextCallToWaitFor(release, click);
        }
      );

      it("looks again after forceStoreEffects: store.byId.set('c', { total }) then forceStoreEffects(store, 'byId') makes the next call wait for total", async () => {
        const total = inlinedComputed('s_total');
        const release = holdPreloadOf(total);
        const store = createStore(null, { byId: new Map<string, object>() }, StoreFlags.RECURSIVE);
        const click = clickHandler([store]);
        callQrl(click.handler);
        expect(click.runs.count).toBe(1);

        store.byId.set('c', { total });
        forceStoreEffects(store, 'byId');

        await expectNextCallToWaitFor(release, click);
      });

      it("doesn't wait for a computed whose code has landed since it was found: a second call after total's code arrives runs at once", async () => {
        holdPreloadOf(inlinedComputed('s_unrelated'));
        const total = inlinedComputed('s_total');
        const store = createStore(null, { total }, StoreFlags.RECURSIVE);
        const click = clickHandler([store]);
        await expectNextCallToWaitFor(holdPreloadOf(total), click);

        callQrl(click.handler);

        expect(click.runs.count).toBe(2);
      });

      it("keeps waiting for a computed a string write cut off: store.item = 'none' still waits for total", async () => {
        const total = inlinedComputed('s_total');
        const release = holdPreloadOf(total);
        const store = createStore<{ item: unknown }>(
          null,
          { item: { total } },
          StoreFlags.RECURSIVE
        );
        const click = clickHandler([store]);
        const first = callQrl(click.handler);
        expect(click.runs.count).toBe(0);

        store.item = 'none';

        const second = callQrl(click.handler);
        expect(click.runs.count).toBe(0);
        release();
        await Promise.all([first, second]);
        expect(click.runs.count).toBe(2);
      });

      it("doesn't see a computed pushed in place into a plain array: rows.value.push({ total }) starts the handler before total's code", () => {
        const total = inlinedComputed('s_total');
        holdPreloadOf(total);
        const rows = createSignal<object[]>([{ label: 'a' }]);
        const click = clickHandler([rows]);
        callQrl(click.handler);
        expect(click.runs.count).toBe(1);

        rows.value.push({ label: 'c', total });
        callQrl(click.handler);

        expect(click.runs.count).toBe(2);
      });
    });

    describe('values that reach each other', () => {
      const expectEveryCallToWaitFor = async (
        release: () => void,
        clicks: ReturnType<typeof clickHandler>[]
      ) => {
        const countRuns = () => clicks.reduce((sum, click) => sum + click.runs.count, 0);
        const waiting = clicks.map((click) => callQrl(click.handler));
        expect(countRuns()).toBe(0);
        release();
        await Promise.all(waiting);
        expect(countRuns()).toBe(clicks.length);
      };

      beforeEach(() => {
        mockModules({});
      });

      it('finds a computed through a store that reaches itself: both calls wait for total', async () => {
        const total = inlinedComputed('s_total');
        const release = holdPreloadOf(total);
        const target: Record<string, unknown> = { total };
        const store = createStore(null, target, StoreFlags.RECURSIVE);
        target.self = store;

        await expectEveryCallToWaitFor(release, [clickHandler([store]), clickHandler([{ store }])]);
      });

      it("finds a computed for a QRL that enters a cycle from its other end: two stores reaching each other, a QRL capturing the second waits for the first one's total", async () => {
        const total = inlinedComputed('s_total');
        const release = holdPreloadOf(total);
        const firstTarget: Record<string, unknown> = { total };
        const secondTarget: Record<string, unknown> = {};
        const first = createStore(null, firstTarget, StoreFlags.RECURSIVE);
        const second = createStore(null, secondTarget, StoreFlags.RECURSIVE);
        firstTarget.second = second;
        secondTarget.first = first;

        await expectEveryCallToWaitFor(release, [clickHandler([first]), clickHandler([second])]);
      });

      it("finds a computed in a part two stores share: a QRL capturing the second store waits for the shared object's total", async () => {
        const total = inlinedComputed('s_total');
        const release = holdPreloadOf(total);
        const shared = { total };
        const first = createStore(null, { shared }, StoreFlags.RECURSIVE);
        const second = createStore(null, { shared }, StoreFlags.RECURSIVE);

        await expectEveryCallToWaitFor(release, [
          clickHandler([first, second]),
          clickHandler([second]),
        ]);
      });
    });

    describe('a preload that fails or stalls', () => {
      it('retries the preload once, and runs when the retry lands', async () => {
        const objs = await serialize(lazyQrl('s_handler', [lazyComputed()]));
        const { ran } = mockModules({ failingOnce: 's_computed' });
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.useFakeTimers();
        try {
          const [handler] = deserialize(objs) as QRLInternal[];

          void handler();
          await vi.advanceTimersByTimeAsync(0);
          expect(ran).toEqual([]);
          await vi.advanceTimersByTimeAsync(1_000);
          expect(ran).toEqual(['s_handler']);
        } finally {
          vi.useRealTimers();
          consoleError.mockRestore();
        }
      });

      it('fails without running when the retry fails too, with a chunk import error', async () => {
        const objs = await serialize(lazyQrl('s_handler', [lazyComputed()]));
        const { ran } = mockModules({ failing: 's_computed' });
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.useFakeTimers();
        try {
          const [handler] = deserialize(objs) as QRLInternal[];

          const outcome = settle(handler());
          await vi.advanceTimersByTimeAsync(1_000);
          expect(isQrlImportError(outcome.value)).toBe(true);
          expect(ran).toEqual([]);
        } finally {
          vi.useRealTimers();
          consoleError.mockRestore();
        }
      });

      it('a preload that fails twice is not an unhandled promise rejection, even when no run waits for it', async () => {
        const objs = await serialize(lazyQrl('s_first', [lazyComputed()]));
        mockModules({ failing: 's_computed' });
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const onUnhandledRejection = vi.fn();
        process.on('unhandledRejection', onUnhandledRejection);
        vi.useFakeTimers();
        try {
          const [first] = deserialize(objs) as QRLInternal[];

          first.getCaptured();
          await vi.advanceTimersByTimeAsync(1_000);
          vi.useRealTimers();
          await delay(0);
          expect(onUnhandledRejection).not.toHaveBeenCalled();
        } finally {
          vi.useRealTimers();
          process.off('unhandledRejection', onUnhandledRejection);
          consoleError.mockRestore();
        }
      });

      it('fails without running 10 seconds after it starts waiting, with a chunk import error', async () => {
        const objs = await serialize(lazyQrl('s_handler', [lazyComputed()]));
        const { ran } = mockModules({ held: ['s_computed'] });
        vi.useFakeTimers();
        try {
          const [handler] = deserialize(objs) as QRLInternal[];

          const outcome = settle(handler());
          await vi.advanceTimersByTimeAsync(9_999);
          expect(outcome.value).toBe('pending');
          await vi.advanceTimersByTimeAsync(1);
          expect(isQrlImportError(outcome.value)).toBe(true);
          expect(ran).toEqual([]);
        } finally {
          vi.useRealTimers();
        }
      });

      it('a run that starts waiting later gets its own 10 seconds', async () => {
        const computed = lazyComputed();
        const objs = await serialize(
          lazyQrl('s_first', [computed]),
          lazyQrl('s_handler', [computed])
        );
        const { release, ran } = mockModules({ held: ['s_computed'] });
        vi.useFakeTimers();
        try {
          const [first, handler] = deserialize(objs) as QRLInternal[];

          const firstOutcome = settle(first());
          await vi.advanceTimersByTimeAsync(6_000);
          const laterOutcome = settle(handler());
          await vi.advanceTimersByTimeAsync(4_000);
          expect(isQrlImportError(firstOutcome.value)).toBe(true);
          expect(laterOutcome.value).toBe('pending');
          release();
          await vi.advanceTimersByTimeAsync(0);
          expect(laterOutcome.value).toBe('ran');
          expect(ran).toEqual(['s_handler']);
        } finally {
          vi.useRealTimers();
        }
      });

      it('a run after a timeout waits again, and runs once the code lands', async () => {
        const objs = await serialize(lazyQrl('s_handler', [lazyComputed()]));
        const { release, ran } = mockModules({ held: ['s_computed'] });
        vi.useFakeTimers();
        try {
          const [handler] = deserialize(objs) as QRLInternal[];

          const timedOut = settle(handler());
          await vi.advanceTimersByTimeAsync(10_000);
          expect(isQrlImportError(timedOut.value)).toBe(true);
          const again = settle(handler());
          await vi.advanceTimersByTimeAsync(0);
          expect(again.value).toBe('pending');
          release();
          await vi.advanceTimersByTimeAsync(0);
          expect(again.value).toBe('ran');
          expect(ran).toEqual(['s_handler']);
        } finally {
          vi.useRealTimers();
        }
      });

      it('looking again keeps the first deadline: a computed swapped in after 9 seconds fails the run 1 second later', async () => {
        const store = createStore<{ total: unknown }>(
          null,
          { total: lazyComputed('s_total') },
          StoreFlags.RECURSIVE
        );
        const objs = await serialize(
          lazyQrl('s_handler', [store]),
          lazyQrl('s_other', [lazyComputed('s_count')])
        );
        const { release, ran } = mockModules({ held: ['s_total', 's_count'] });
        vi.useFakeTimers();
        try {
          const [handler, other] = deserialize(objs) as QRLInternal[];

          const outcome = settle(handler());
          await vi.advanceTimersByTimeAsync(9_000);
          settle(other());
          (handler.getCaptured()![0] as { total: unknown }).total = other.getCaptured()![0];
          release('s_total');
          await vi.advanceTimersByTimeAsync(999);
          expect(outcome.value).toBe('pending');
          await vi.advanceTimersByTimeAsync(1);
          expect(isQrlImportError(outcome.value)).toBe(true);
          expect(ran).toEqual([]);
        } finally {
          vi.useRealTimers();
        }
      });
    });

    describe('resolve() while a computed is being preloaded', () => {
      it('settles once the computeds its captures reach have their code: a callback capturing total is ready to call after resolve()', async () => {
        const objs = await serialize(lazyQrl('s_callback', [lazyComputed('s_total')]));
        const { release, ran } = mockModules({
          held: ['s_total'],
          modules: {
            s_total: () => 6,
            s_callback: () => {
              const total = _capturesObj._![0] as { untrackedValue: number };
              ran.push(`read ${total.untrackedValue}`);
            },
          },
        });
        const [callback] = deserialize(objs) as QRLInternal<() => void>[];

        const resolving = settle(callback.resolve());
        await delay(0);
        expect(resolving.value).toBe('pending');
        release('s_total');
        const readTotal = await callback.resolve();
        readTotal();
        expect(ran).toEqual(['read 6']);
      });

      it('waits for a computed another QRL restored first: total restored by a handler still holds resolve() back', async () => {
        const total = lazyComputed('s_total');
        const objs = await serialize(lazyQrl('s_handler', [total]), lazyQrl('s_callback', [total]));
        const { release } = mockModules({ held: ['s_total'] });
        const [handler, callback] = deserialize(objs) as QRLInternal[];

        void handler();
        await delay(0);
        const resolving = settle(callback.resolve());
        await delay(0);
        expect(resolving.value).toBe('pending');
        release('s_total');
        await delay(0);
        expect(resolving.value).toBe('ran');
      });

      it('settles at once when its captures reach no computed being preloaded: a callback capturing a signal resolves while total is held', async () => {
        await startPreloadingAComputed();
        const callback = lazyQrl('s_callback', [createSignal(1)]);

        const resolving = settle(callback.resolve());
        await delay(0);
        expect(resolving.value).toBe('ran');
      });

      it("rejects when that code doesn't arrive: total held for 10 seconds rejects resolve() with Q43", async () => {
        const objs = await serialize(lazyQrl('s_callback', [lazyComputed('s_total')]));
        mockModules({ held: ['s_total'] });
        vi.useFakeTimers();
        try {
          const [callback] = deserialize(objs) as QRLInternal[];

          const resolving = settle(callback.resolve());
          await vi.advanceTimersByTimeAsync(9_999);
          expect(resolving.value).toBe('pending');
          await vi.advanceTimersByTimeAsync(1);
          expect(isQrlImportError(resolving.value)).toBe(true);
          expect(String(resolving.value)).toContain('Q43');
        } finally {
          vi.useRealTimers();
        }
      });

      it("a computed's own load never waits for what it reaches: total capturing a store that holds total finishes when its code lands", async () => {
        const store = createStore<{ total?: unknown }>(null, {}, StoreFlags.RECURSIVE);
        const total = createComputedQrl(lazyQrl('s_total', [store]) as any);
        store.total = total;
        const objs = await serialize(lazyQrl('s_handler', [total]));
        const { release, ran } = mockModules({ held: ['s_total'] });
        const [handler] = deserialize(objs) as QRLInternal[];

        void handler();
        await delay(0);
        expect(ran).toEqual([]);
        release('s_total');
        await delay(0);
        expect(ran).toEqual(['s_handler']);
      });
    });

    describe('runs that never wait', () => {
      it('a sync$ QRL', async () => {
        const { computed } = await startPreloadingAComputed();
        const calls: unknown[] = [];
        const syncHandler = _qrlSync((value: unknown) => calls.push(value));

        void syncHandler(computed);

        expect(calls).toEqual([computed]);
      });

      it('a render QRL run through getFn', async () => {
        const objs = await serialize(lazyQrl('s_render', [lazyComputed()]));
        const { ran } = mockModules({ held: ['s_computed'] });
        const [render] = deserialize(objs) as QRLInternal[];

        void (render.getFn() as () => unknown)();
        await delay(0);
        expect(ran).toEqual(['s_render']);
      });

      it('any run on the server', async () => {
        const objs = await serialize(lazyQrl('s_task', [lazyComputed()]));
        const { ran } = mockModules({ held: ['s_computed'], isServer: true });
        const [task] = deserialize(objs) as QRLInternal[];

        void runAsTask(task);
        await delay(0);
        expect(ran).toEqual(['s_task']);
      });
    });
  });

  describe('reactive primitives: effect backRef after deserialize', () => {
    /**
     * When we serialize Signal/Store/PropsProxy and deserialize, inflate restores each effect's
     * backRef to point at the producer (signal, store target, or props proxy). These tests assert
     * that every effect in the producer's $effects$ has that producer in effect.backRef.
     */
    const makeEffect = () =>
      new EffectSubscription(
        new Task(TaskFlags.TASK, 0, {} as any, inlinedQrl(0, 's_zero') as any, null),
        EffectProperty.COMPONENT,
        null,
        null
      );

    it('SignalImpl: all effects have signal in backRef after deserialize', async () => {
      const sig = createSignal(42) as SignalImpl;
      sig.$effects$ = new Set([makeEffect()]);

      const objs = await serialize(sig);
      const restored = deserialize(objs)[0] as SignalImpl;

      expect(restored.$effects$).toBeDefined();
      expect(restored.$effects$!.size).toBe(1);
      const restoredEffect = [...restored.$effects$!][0];
      expect(restoredEffect.backRef).toBeDefined();
      expect(restoredEffect.backRef!.has(restored)).toBe(true);
    });

    it('WrappedSignalImpl: all effects have signal in backRef after deserialize', async () => {
      const wrapped = _fnSignal(
        (p0: number) => p0 + 1,
        [3],
        '(p0)=>p0+1'
      ) as WrappedSignalImpl<number>;
      wrapped.$effects$ = new Set([makeEffect()]);

      const objs = await serialize(wrapped);
      const restored = deserialize(objs)[0] as WrappedSignalImpl<number>;

      expect(restored.$effects$).toBeDefined();
      expect(restored.$effects$!.size).toBe(1);
      const restoredEffect = [...restored.$effects$!][0];
      expect(restoredEffect.backRef).toBeDefined();
      expect(restoredEffect.backRef!.has(restored)).toBe(true);
    });

    it('ComputedSignalImpl: all effects have signal in backRef after deserialize', async () => {
      const computed = createComputed$(() => 1, { serializationStrategy: 'always' });
      const impl = computed as unknown as ComputedSignalImpl<number>;
      impl.$effects$ = new Set([makeEffect()]);

      const objs = await serialize(impl);
      const restored = deserialize(objs)[0] as ComputedSignalImpl<number>;

      expect(restored.$effects$).toBeDefined();
      expect(restored.$effects$!.size).toBe(1);
      const restoredEffect = [...restored.$effects$!][0];
      expect(restoredEffect.backRef).toBeDefined();
      expect(restoredEffect.backRef!.has(restored)).toBe(true);
    });

    it('AsyncSignalImpl: all effects (value/loading/error) have signal in backRef after deserialize', async () => {
      const asyncSig = createAsyncSignal(
        inlinedQrl(() => Promise.resolve(1), 'async_one', [])
      ) as AsyncSignalImpl<number>;
      asyncSig.$effects$ = new Set([makeEffect()]);
      asyncSig.$loadingEffects$ = new Set([makeEffect()]);
      asyncSig.$errorEffects$ = new Set([makeEffect()]);

      const objs = await serialize(asyncSig);
      const restored = deserialize(objs)[0] as AsyncSignalImpl<number>;

      const effectSets = [restored.$effects$, restored.$loadingEffects$, restored.$errorEffects$];

      for (let i = 0; i < effectSets.length; i++) {
        const effectSet = effectSets[i];
        expect(effectSet).toBeDefined();
        expect(effectSet!.size).toBe(1);
        const restoredEffect = [...effectSet!][0];
        expect(restoredEffect.backRef).toBeDefined();
        expect(restoredEffect.backRef!.has(restored)).toBe(true);
      }
    });

    it('SerializerSignalImpl: all effects have signal in backRef after deserialize', async () => {
      const serializer = createSerializer$({
        deserialize: (n?: number) => new MyCustomSerializable(n ?? 3),
        serialize: (obj) => obj.n,
      }) as unknown as SerializerSignalImpl<MyCustomSerializable, number>;
      serializer.$effects$ = new Set([makeEffect()]);

      const objs = await serialize(serializer);
      const restored = deserialize(objs)[0] as SerializerSignalImpl<MyCustomSerializable, number>;

      expect(restored.$effects$).toBeDefined();
      expect(restored.$effects$!.size).toBe(1);
      const restoredEffect = [...restored.$effects$!][0];
      expect(restoredEffect.backRef).toBeDefined();
      expect(restoredEffect.backRef!.has(restored)).toBe(true);
    });

    it('store: all effects have store target in backRef after deserialize', async () => {
      const target = { count: 0 };
      const store = createStore(null, target, StoreFlags.RECURSIVE);
      const handler = getStoreHandler(store)!;
      handler.$effects$ = new Map([['count', new Set([makeEffect()])]]);

      const objs = await serialize(store);
      const restoredStore = deserialize(objs)[0] as typeof store;
      const restoredTarget = unwrapStore(restoredStore);
      const restoredHandler = getStoreHandler(restoredStore)!;

      expect(restoredHandler.$effects$).toBeDefined();
      const effectsSet = restoredHandler.$effects$!.get('count');
      expect(effectsSet).toBeDefined();
      expect(effectsSet!.size).toBe(1);
      const restoredEffect = [...effectsSet!][0];
      expect(restoredEffect.backRef).toBeDefined();
      expect(restoredEffect.backRef!.has(restoredTarget)).toBe(true);
    });

    it('props-proxy: all effects have props proxy in backRef after deserialize', async () => {
      const owner = new JSXNodeImpl(Fragment, {}, null, null, 0, null);
      const propsProxy = createPropsProxy(owner);
      const handler = (propsProxy as any)[_PROPS_HANDLER];
      handler.$effects$ = new Map([['x', new Set([makeEffect()])]]);

      const objs = await serialize(propsProxy);
      const restored = deserialize(objs)[0] as typeof propsProxy;

      expect((restored as any)[_PROPS_HANDLER].$effects$).toBeDefined();
      const effectsSet = (restored as any)[_PROPS_HANDLER].$effects$.get('x');
      expect(effectsSet).toBeDefined();
      expect(effectsSet.size).toBe(1);
      const restoredEffect = [...effectsSet][0];
      expect(restoredEffect.backRef).toBeDefined();
      expect(restoredEffect.backRef!.has(restored)).toBe(true);
    });
  });

  describe('special cases', () => {
    it('EMPTY_ARRAY vs []', async () => {
      const a: any[] = [];
      const objs = await serialize(EMPTY_ARRAY, a);
      const arr = deserialize(objs);
      expect(arr[0]).toBe(EMPTY_ARRAY);
      expect(arr[1]).toEqual(a);
      expect(arr[1]).not.toBe(a);
      expect(arr[1]).not.toBe(EMPTY_ARRAY);
    });
    it('EMPTY_OBJ vs {}', async () => {
      const o = {};
      const objs = await serialize(EMPTY_OBJ, o);
      const arr = deserialize(objs);
      expect(arr[0]).toBe(EMPTY_OBJ);
      expect(arr[1]).toEqual(o);
      expect(arr[1]).not.toBe(o);
      expect(arr[1]).not.toBe(EMPTY_OBJ);
    });
  });

  describe('dedupe', () => {
    it('should dedupe identical objects/strings', async () => {
      const a = { hello: 1 };
      const objs = await serialize([
        'hello',
        'hello',
        a,
        a,
        12345678901234567890n,
        12345678901234567890n,
        // small bigint are not deduped
        9n,
        9n,
      ]);
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 Array [
          {string} "hello"
          RootRef 1
          Object [
            RootRef 1
            {number} 1
          ]
          RootRef 2
          BigInt "12345678901234567890"
          RootRef 3
          BigInt "9"
          BigInt "9"
        ]
        1 RootRef "0 0"
        2 RootRef "0 2"
        3 RootRef "0 4"
        (103 chars)"
      `);
    });
    it('should dedupe identical qrls', async () => {
      const fn = () => 'hi';
      const a = {};
      const qrl1 = inlinedQrl(fn, 'dump_qrl', [a]);
      const qrl2 = inlinedQrl(fn, 'dump_qrl', [a]);
      expect(qrl1).not.toBe(qrl2);
      const objs = await serialize(qrl1, [qrl2]);
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 QRL "3#1#-2"
        1 Array [
          RootRef 0
        ]
        2 Object 0
        3 {string} "mock-chunk"
        4 {string} "dump_qrl"
        (52 chars)"
      `);
    });
    it('should dedupe identical root qrls', async () => {
      const fn = () => 'hi';
      const a = {};
      const qrl1 = inlinedQrl(fn, 'dump_qrl', [a]);
      const qrl2 = inlinedQrl(fn, 'dump_qrl', [a]);
      expect(qrl1).not.toBe(qrl2);
      const objs = await serialize(qrl1, qrl2);
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 QRL "3#1#-2"
        1 RootRef 0
        2 Object 0
        3 {string} "mock-chunk"
        4 {string} "dump_qrl"
        (48 chars)"
      `);
    });
  });

  describe('Serialization Weak Ref', () => {
    const dump = async (...value: any) => _dumpState(await serialize(...value));
    it('should not serialize object', async () => {
      const parent = {
        child: { should: 'serialize' },
      };

      (parent as any)[SerializerSymbol] = () => ({
        child: _serializationWeakRef(parent.child),
      });

      expect(await dump(parent)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "child"
          ForwardRef 0
        ]
        (19 chars)"
      `);
    });
    it('should serialize object before qrl', async () => {
      const parent = {
        child: { should: 'serialize' },
      };

      (parent as any)[SerializerSymbol] = () => ({
        child: _serializationWeakRef(parent.child),
      });

      const qrl = inlinedQrl(() => parent.child.should, 'dump_qrl', [parent.child]);
      expect(await dump(parent, qrl)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "child"
          ForwardRef 0
        ]
        1 QRL "3#1#-2"
        2 Object [
          {string} "should"
          {string} "serialize"
        ]
        3 {string} "mock-chunk"
        4 {string} "dump_qrl"
        5 ForwardRefs [
          2
        ]
        (94 chars)"
      `);
    });
    it('should serialize object after qrl', async () => {
      const parent = {
        child: { should: 'serialize' },
      };

      (parent as any)[SerializerSymbol] = () => ({
        child: _serializationWeakRef(parent.child),
      });

      const qrl = inlinedQrl(() => parent.child.should, 'dump_qrl', [parent.child]);
      expect(await dump(parent, qrl)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "child"
          ForwardRef 0
        ]
        1 QRL "3#1#-2"
        2 Object [
          {string} "should"
          {string} "serialize"
        ]
        3 {string} "mock-chunk"
        4 {string} "dump_qrl"
        5 ForwardRefs [
          2
        ]
        (94 chars)"
      `);
    });
    it('should not serialize multipe same weak ref', async () => {
      const parent = {
        child: { should: 'serialize' },
      };

      (parent as any)[SerializerSymbol] = () => ({
        child1: _serializationWeakRef(parent.child),
        child2: _serializationWeakRef(parent.child),
      });

      expect(await dump(parent)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "child1"
          ForwardRef 0
          {string} "child2"
          ForwardRef 0
        ]
        (35 chars)"
      `);
    });
  });

  describe('circular references', () => {
    it('should not detect any circular references', async () => {
      const objs = await serialize({ a: 1 });
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "a"
          {number} 1
        ]
        (15 chars)"
      `);
    });
    it('should handle circular references', async () => {
      const obj1 = {};
      const obj2 = { obj1 };
      (obj1 as any)['self'] = obj1;
      (obj2 as any)['self'] = obj2;
      (obj1 as any)['obj2'] = obj2;

      const objs = await serialize([obj1, obj2]);
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 Array [
          Object [
            {string} "self"
            RootRef 1
            {string} "obj2"
            Object [
              {string} "obj1"
              RootRef 1
              RootRef 2
              RootRef 3
            ]
          ]
          RootRef 3
        ]
        1 RootRef "0 0"
        2 RootRef "1 0"
        3 RootRef "1 3"
        (84 chars)"
      `);
      const result = deserialize(objs)[0] as any[];
      expect(result[0].self).toBe(result[0]);
      expect(result[1].self).toBe(result[1]);
      expect(result[0].obj2).toBe(result[1]);
      expect(result[1].obj1).toBe(result[0]);
    });
    it('should scan Promise results', async () => {
      const objs = await serialize(Promise.resolve(shared1), Promise.reject(shared1));
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 ForwardRef 0
        1 ForwardRef 1
        2 Promise [
          Constant true
          Object [
            {string} "shared"
            {number} 1
          ]
        ]
        3 Promise [
          Constant false
          RootRef 4
        ]
        4 RootRef "2 1"
        5 ForwardRefs [
          2
          3
        ]
        (67 chars)"
      `);
      expect(objs).toHaveLength(6 * 2);
    });
    it('should await Promises in Promises', async () => {
      const objs = await serialize(Promise.resolve({ hi: Promise.resolve(shared1) }));
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 ForwardRef 0
        1 Promise [
          Constant true
          Object [
            {string} "hi"
            ForwardRef 1
          ]
        ]
        2 Promise [
          Constant true
          Object [
            {string} "shared"
            {number} 1
          ]
        ]
        3 ForwardRefs [
          1
          2
        ]
        (66 chars)"
      `);
    });
    it('should dedupe function sub-data', async () => {
      const objs = await serialize([shared1], createQRL(null, 'foo', 123, null, [shared1]));
      expect(_dumpState(objs)).toMatchInlineSnapshot(`
        "
        0 Array [
          Object [
            {string} "shared"
            {number} 1
          ]
        ]
        1 QRL "3#1#-2"
        2 RootRef "0 0"
        3 {string} "mock-chunk"
        4 {string} "foo"
        (66 chars)"
      `);
      // make sure shared1 is only serialized once
      expect([objs[4], objs[5]]).toEqual([TypeIds.RootRef, '0 0']);
    });
  });

  describe('lazy deserialization', () => {
    it('should deserialize data', async () => {
      const stateData = await serialize(0, undefined, 'hi');
      expect(stateData.every((v) => v != null)).toBeTruthy();
      const proxy = deserialize(stateData);
      expect(proxy).toEqual([0, undefined, 'hi']);
      expect(stateData).toEqual([0, 0, 0, undefined, 0, 'hi']);
    });
    it('should refer to roots', async () => {
      const stateData = await serialize(shared1, [shared1]);
      expect(stateData.every((v) => v != null)).toBeTruthy();
      const proxy = deserialize(stateData);
      const obj = proxy[0];
      expect(proxy).toEqual([obj, [obj]]);
      expect(stateData).toEqual([0, obj, 0, [obj]]);
    });
    it('should allow assign new value', async () => {
      const stateData = await serialize({ shared: { shared1 } });
      expect(stateData.every((v) => v != null)).toBeTruthy();
      const proxy = deserialize(stateData);
      const obj = proxy[0];
      const newValue = { shared2 };
      (obj as any).shared = newValue;
      expect((obj as any).shared).toBe(newValue);
    });
  });

  describe('malformed JSON guards', () => {
    it('should reject unsupported roots after writing a previous root', async () => {
      await expect(serializeRaw('ok', Symbol('unsupported'))).rejects.toThrow(
        'Q' + QError.serializeErrorUnknownType
      );
    });

    it('should reject unsupported selected patch roots after writing a previous root', async () => {
      await expect(serializePatchRaw([0, 1], 'ok', Symbol('unsupported'))).rejects.toThrow(
        'Q' + QError.serializeErrorUnknownType
      );
    });
  });

  describe('custom serialization', () => {
    it('should ignore noSerialize', async () => {
      const obj = { hi: true };
      const state = await serialize(noSerialize(obj));
      expect(_dumpState(state)).toMatchInlineSnapshot(`
        "
        0 Constant undefined
        (5 chars)"
      `);
    });
    it('should ignore functions in noSerialize set', async () => {
      const obj = { hi: true, ignore: noSerialize(() => console.warn()) };
      const state = await serialize(obj);
      expect(_dumpState(state)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "hi"
          Constant true
        ]
        (16 chars)"
      `);
    });
    it('should ignore functions with NoSerializeSymbol', async () => {
      const ignore = () => console.warn();
      (ignore as any)[NoSerializeSymbol] = true;
      const obj = { hi: true, ignore };
      const state = await serialize(obj);
      expect(_dumpState(state)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "hi"
          Constant true
        ]
        (16 chars)"
      `);
    });
    it('should ignore NoSerializeSymbol', async () => {
      const obj = { hi: true, [NoSerializeSymbol]: true };
      const state = await serialize(obj);
      expect(_dumpState(state)).toMatchInlineSnapshot(`
        "
        0 Constant undefined
        (5 chars)"
      `);
    });
    it('should use SerializerSymbol', async () => {
      const obj = { hi: 'obj', [SerializerSymbol]: (o: any) => o.hi };
      class Foo {
        hi = 'class';
        [SerializerSymbol]() {
          return this.hi;
        }
      }
      const state = await serialize([obj, new Foo(), new MyCustomSerializable(1)]);
      expect(_dumpState(state)).toMatchInlineSnapshot(`
        "
        0 Array [
          {string} "obj"
          {string} "class"
          {number} 1
        ]
        (27 chars)"
      `);
    });
    it('should not use SerializerSymbol if not function', async () => {
      const obj = { hi: 'orig', [SerializerSymbol]: 'hey' };
      const state = await serialize(obj);
      expect(_dumpState(state)).toMatchInlineSnapshot(`
        "
        0 Object [
          {string} "hi"
          {string} "orig"
        ]
        (21 chars)"
      `);
    });
    it('should unwrap promises from SerializerSymbol', async () => {
      class Foo {
        hi = 'promise';
        async [SerializerSymbol]() {
          return Promise.resolve(this.hi);
        }
      }
      const state = await serialize(new Foo());
      expect(_dumpState(state)).toMatchInlineSnapshot(`
        "
        0 ForwardRef 0
        1 {string} "promise"
        2 ForwardRefs [
          1
        ]
        (24 chars)"
      `);
    });
    it('object returned from SerializerSymbol and from promise should be the same', async () => {
      const obj = {
        test: 'test',
      };
      const promise = Promise.resolve(obj);
      class Foo {
        hi = obj;
        async [SerializerSymbol]() {
          return Promise.resolve(this.hi);
        }
      }
      const state = await serialize([promise, new Foo()]);
      expect(_dumpState(state)).toMatchInlineSnapshot(`
        "
        0 Array [
          ForwardRef 0
          ForwardRef 1
        ]
        1 Promise [
          Constant true
          Object [
            {string} "test"
            RootRef 2
          ]
        ]
        2 RootRef "1 1 0"
        3 RootRef "1 1"
        4 ForwardRefs [
          1
          3
        ]
        (66 chars)"
      `);
      const result = deserialize(state)[0] as any[];
      expect(await result[0]).toBe(result[1]);
    });
  });
  it('should throw rejected promises from SerializerSymbol', async () => {
    const consoleSpy = vi.spyOn(console, 'error');

    class Foo {
      hi = 'promise';
      async [SerializerSymbol]() {
        throw 'oh no';
      }
    }
    await expect(serialize(new Foo())).rejects.toThrow(
      'Q' + QError.serializerSymbolRejectedPromise
    );
    expect(consoleSpy).toHaveBeenCalledWith('oh no');
    consoleSpy.mockRestore();
  });
});

describe('serializer - internal', () => {
  it('qrlToString keeps explicit worker chunk paths', () => {
    const sCtx = createSerializationContext(
      null,
      null,
      () => '',
      () => '',
      new WeakMap(),
      null!
    );
    const qrl = _qrlWithChunk(
      '/build/worker-entry.js',
      () => Promise.resolve({ workerSymbol: () => 'hi' }),
      'workerSymbol'
    ) as QRLInternal;

    expect(qrlToString(sCtx, qrl)).toBe('/build/worker-entry.js#workerSymbol');
  });

  it('discovers values of shared vnode data only once per serialization', async () => {
    const nodeCount = 10;
    const sharedValue = { shared: true };
    const vNodeData: VNodeData = [VNodeDataFlag.NONE];
    const sCtx = createSerializationContext(
      SsrNode,
      null,
      () => '',
      () => {},
      new WeakMap()
    );
    for (let i = 0; i < nodeCount; i++) {
      vNodeData.push({ value: sharedValue }, OPEN_FRAGMENT);
      sCtx.$addRoot$(new SsrNode(null, String(i), vNodeData.length - 2, [], vNodeData, null));
    }
    const addRootSpy = vi.spyOn(sCtx, '$addRoot$');

    await sCtx.$serialize$();

    const sharedValueDiscoveries = addRootSpy.mock.calls.filter(([obj]) => obj === sharedValue);
    expect(sharedValueDiscoveries).toHaveLength(nodeCount);
  });

  it('_serialize', async () => {
    const a = { a: 1 };
    const ser = await serializeJson({ a, b: [a] });
    expect(ser).toMatchInlineSnapshot(`"[5,[0,"a",5,[0,"a",0,1],0,"b",4,[1,1]],1,"0 1"]"`);
  });
  it('_deserialize', async () => {
    const ser = await _serialize({ a: 1 });
    const des = await _deserialize(ser);
    expect(des).toEqual({ a: 1 });
  });
  const arrayPayloadTypes = [
    ['Array', TypeIds.Array],
    ['Error', TypeIds.Error],
    ['Set', TypeIds.Set],
    ['Map', TypeIds.Map],
    ['FormData', TypeIds.FormData],
  ] as const;
  it.each(arrayPayloadTypes)('rejects non-array %s payloads', async (_name, typeId) => {
    await expect(_deserialize(JSON.stringify([typeId, { length: 20 }]))).rejects.toThrow(
      `Code(Q${QError.invalidSerializedPayload})`
    );
  });
  it.each(arrayPayloadTypes)(
    'rejects non-array %s payloads when resumed lazily',
    (_name, typeId) => {
      const container = _createDeserializeContainer([typeId, { length: 20 }]);
      expect(() => container.$state$![0]).toThrow(`Code(Q${QError.invalidSerializedPayload})`);
    }
  );
  it('deserializes FormData entries from an array payload', async () => {
    const data = [TypeIds.FormData, [TypeIds.Plain, 'name', TypeIds.Plain, 'value']];
    const formData = await _deserialize<FormData>(JSON.stringify(data));
    expect([...formData]).toEqual([['name', 'value']]);
  });
  it.each(['__proto__', 'constructor', 'length', -1, _constants.length])(
    'rejects invalid Constant index %s',
    async (index) => {
      await expect(_deserialize(JSON.stringify([TypeIds.Constant, index]))).rejects.toThrow(
        `Code(Q${QError.invalidSerializedPayload})`
      );
    }
  );
  it.each([
    '0 2',
    '0 1000000000',
    '0 -1',
    '0 0.5',
    '0 1x',
    '0 0x0',
    '0 ',
    ' 0',
    '0  0',
    '2 0',
    '0 9007199254740992',
  ])('rejects invalid deep reference %s before modifying its payload', async (path) => {
    const data = [TypeIds.Array, [TypeIds.Plain, 1], TypeIds.RootRef, path];
    const original = JSON.stringify(data);
    expect(() => _createDeserializeContainer(data)).toThrow(
      `Code(Q${QError.invalidSerializedPayload})`
    );
    expect(JSON.stringify(data)).toBe(original);
    await expect(_deserialize(original)).rejects.toThrow(
      `Code(Q${QError.invalidSerializedPayload})`
    );
  });
  it('rejects deep references through array-like objects', async () => {
    const data = [TypeIds.Array, { 0: TypeIds.Plain, 1: 42, length: 2 }, TypeIds.RootRef, '0 0'];
    await expect(_deserialize(JSON.stringify(data))).rejects.toThrow(
      `Code(Q${QError.invalidSerializedPayload})`
    );
  });
  it('rejects deep references through invalid root aliases', async () => {
    const data = [TypeIds.RootRef, 3, TypeIds.RootRef, '0 0'];
    await expect(_deserialize(JSON.stringify(data))).rejects.toThrow(
      `Code(Q${QError.invalidSerializedPayload})`
    );
  });
  it.each([
    ['Array', TypeIds.Array, [TypeIds.Plain, 1]],
    ['Uint8Array', TypeIds.Uint8Array, 'AAAA'],
    ['URLSearchParams', TypeIds.URLSearchParams, 'a=1'],
  ])('restores one %s when several roots refer to it', async (_name, typeId, payload) => {
    const json = JSON.stringify([
      TypeIds.Array,
      [TypeIds.RootRef, 2, TypeIds.RootRef, 3],
      TypeIds.Array,
      [typeId, payload],
      TypeIds.RootRef,
      '1 0',
      TypeIds.RootRef,
      '1 0',
    ]);
    const [first, second] = await _deserialize<unknown[]>(json);
    expect(first).toBeInstanceOf(Object);
    expect(second).toBe(first);

    const lazyState = _createDeserializeContainer(JSON.parse(json)).$state$!;
    expect(lazyState[2]).toBeInstanceOf(Object);
    expect(lazyState[3]).toBe(lazyState[2]);
  });
  const invalidRootIds = [['__proto__'], ['constructor'], '__proto__', 1.5];
  it.each(invalidRootIds)('rejects invalid RootRef id %j', async (id) => {
    const data = [TypeIds.Array, [TypeIds.RootRef, id]];
    await expect(_deserialize(JSON.stringify(data))).rejects.toThrow(
      `Code(Q${QError.invalidSerializedPayload})`
    );
  });
  it.each(invalidRootIds)('rejects invalid RootRef id %j when resumed lazily', (id) => {
    const container = _createDeserializeContainer([TypeIds.Array, [TypeIds.RootRef, id]]);
    expect(() => (container.$state$![0] as unknown[])[0]).toThrow(
      `Code(Q${QError.invalidSerializedPayload})`
    );
  });
  it('rejects a ForwardRef that points to an invalid root', async () => {
    const data = [TypeIds.Array, [TypeIds.ForwardRef, 0], TypeIds.ForwardRefs, [['__proto__']]];
    await expect(_deserialize(JSON.stringify(data))).rejects.toThrow(
      `Code(Q${QError.invalidSerializedPayload})`
    );
  });
  it.each(['1#1#x', '1#1#3'])('handles the failed import of computed qrl %s', async (qrl) => {
    const platform = getPlatform();
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    setPlatform({ ...platform, importSymbol: () => Promise.reject(new Error('no import')) });
    const pending = [TypeIds.ComputedSignal, [TypeIds.QRL, '1#1']];
    const data = [TypeIds.ComputedSignal, [TypeIds.QRL, qrl], 0, 'chunk', 0, 's_X', ...pending];
    try {
      await _deserialize(JSON.stringify(data)).catch(() => {});
      await new Promise((resolve) => setTimeout(resolve));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      setPlatform(platform);
      process.off('unhandledRejection', unhandled);
    }
  });
  it('rejects a computed signal whose compute qrl is not a qrl', async () => {
    const registered = _regSymbol(vi.fn(), 'forged');
    const forged = [TypeIds.Object, [TypeIds.Plain, 'resolve', TypeIds.QRL, '1#1']];
    const data = [TypeIds.ComputedSignal, forged, 0, 'chunk', 0, 's_forged'];
    await expect(_deserialize(JSON.stringify(data))).rejects.toThrow(
      `Code(Q${QError.invalidSerializedPayload})`
    );
    await new Promise((resolve) => setTimeout(resolve));
    expect(registered).not.toHaveBeenCalled();
  });
  it('rejects a props proxy whose owner is not a JSX node', async () => {
    const data = [TypeIds.PropsProxy, [TypeIds.Constant, Constants.Fragment]];
    try {
      await expect(_deserialize(JSON.stringify(data))).rejects.toThrow(
        `Code(Q${QError.invalidSerializedPayload})`
      );
      expect(Object.hasOwn(Fragment, '_proxy')).toBe(false);
    } finally {
      delete (Fragment as any)._proxy;
    }
  });
  it('does not remember the symbols of a request on the server', async () => {
    const platform = getPlatform();
    const add = vi.spyOn(Set.prototype, 'add');
    setPlatform({
      ...platform,
      isServer: true,
      importSymbol: () => Promise.reject(new Error('no import')),
    });
    const data = [TypeIds.ComputedSignal, [TypeIds.QRL, '1#1'], 0, 'chunk', 0, 's_fromRequest'];
    try {
      await _deserialize(JSON.stringify(data));
      expect(add).not.toHaveBeenCalledWith('s_fromRequest');
    } finally {
      setPlatform(platform);
      add.mockRestore();
    }
  });
  it('rejects a signal effect that is not an EffectSubscription', async () => {
    const data = [TypeIds.Signal, [TypeIds.Plain, 'value', TypeIds.Plain, {}]];
    await expect(_deserialize(JSON.stringify(data))).rejects.toThrow(
      `Code(Q${QError.invalidSerializedPayload})`
    );
  });
  it('rejects a shared function as an effect consumer', async () => {
    const previousBackRef = Object.getOwnPropertyDescriptor(Fragment, _EFFECT_BACK_REF);
    const data = [
      TypeIds.EffectSubscriptionNoData,
      [TypeIds.Constant, Constants.Fragment, TypeIds.Plain, 'key'],
    ];
    try {
      await expect(_deserialize(JSON.stringify(data))).rejects.toThrow(
        `Code(Q${QError.invalidSerializedPayload})`
      );
      expect(Object.hasOwn(Fragment, _EFFECT_BACK_REF)).toBe(false);
    } finally {
      if (previousBackRef) {
        Object.defineProperty(Fragment, _EFFECT_BACK_REF, previousBackRef);
      } else {
        delete (Fragment as any)[_EFFECT_BACK_REF];
      }
    }
  });
  it('_deserialize filters callable Error properties before Promise resolution', async () => {
    const error = await _deserialize<Error & { then?: unknown }>(
      JSON.stringify([
        TypeIds.Error,
        [TypeIds.Plain, 'boom', TypeIds.Plain, 'then', TypeIds.QRL, '1#1'],
        TypeIds.Plain,
        'ignored.js',
        TypeIds.Plain,
        'selected_demoHash',
      ])
    );

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('boom');
    expect(Object.hasOwn(error, 'then')).toBe(false);
  });
  it('_deserialize rejects serialized Promise dependencies', async () => {
    const cycle = [
      TypeIds.Promise,
      [TypeIds.Constant, Constants.True, TypeIds.RootRef, 1],
      TypeIds.Promise,
      [TypeIds.Constant, Constants.True, TypeIds.RootRef, 0],
    ];
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise((resolve) => {
      timeoutId = setTimeout(resolve, 500, 'timeout');
    });

    try {
      await expect(Promise.race([_deserialize(JSON.stringify(cycle)), timeout])).rejects.toThrow(
        `Code(Q${QError.invalidPromiseDependency})`
      );
    } finally {
      clearTimeout(timeoutId);
    }
  });
  it('_deserialize preserves settled Promises', async () => {
    expect(await _deserialize(await _serialize(Promise.resolve('resolved')))).toBe('resolved');
    await expect(
      _deserialize(await _serialize(Promise.reject(new Error('rejected'))))
    ).rejects.toThrow('rejected');
  });
  it('rejects non-array Object payloads', async () => {
    const value = { 0: TypeIds.Plain, 1: 'key', 2: TypeIds.Plain, 3: 'value', length: 4 };
    await expect(_deserialize(JSON.stringify([TypeIds.Object, value]))).rejects.toThrow(
      `Code(Q${QError.invalidSerializedPayload})`
    );
  });
  it('rejects FormData entries that are not strings', async () => {
    const entries = [TypeIds.Plain, 'name', TypeIds.Array, [TypeIds.Plain, 1]];
    await expect(_deserialize(JSON.stringify([TypeIds.FormData, entries]))).rejects.toThrow(
      'Invalid FormData payload'
    );
  });
  it.each([
    ['name', '\ud800', 'value'],
    ['value', 'name', '\ud800'],
  ])('rejects FormData with a lone surrogate in the %s', async (_part, name, value) => {
    const entries = [TypeIds.Plain, name, TypeIds.Plain, value];
    await expect(_deserialize(JSON.stringify([TypeIds.FormData, entries]))).rejects.toThrow(
      'Invalid FormData payload'
    );
  });
  it('restores FormData', async () => {
    const formData = new FormData();
    formData.append('name', 'value');
    formData.append('name', 'second');
    const restored = (await _deserialize(await _serialize(formData))) as FormData;
    expect(restored.getAll('name')).toEqual(['value', 'second']);
  });
  it('preserves trailing undefined Object properties', async () => {
    const value = await _deserialize(JSON.stringify([TypeIds.Object, [TypeIds.Plain, 'key']]));
    expect(value).toStrictEqual({ key: undefined });
  });
  it.each([
    ['non-string', { length: 4 }],
    ['invalid alphabet', '****'],
    ['invalid length', 'A'],
    ['noncanonical trailing bits', 'AB'],
  ])('rejects %s Uint8Array payloads', async (_name, value) => {
    await expect(_deserialize(JSON.stringify([TypeIds.Uint8Array, value]))).rejects.toThrow(
      `Code(Q${QError.invalidUint8ArrayPayload})`
    );
  });
  it.each([
    ['non-string', 1],
    ['empty', ''],
    ['hex', '0x10'],
    ['whitespace', ' 1'],
    ['oversized', '9'.repeat(1001)],
  ])('rejects %s BigInt payloads', async (_name, value) => {
    await expect(_deserialize(JSON.stringify([TypeIds.BigInt, value]))).rejects.toThrow(
      `Code(Q${QError.invalidBigIntPayload})`
    );
  });
  it('round-trips BigInt values up to the digit limit', async () => {
    const largest = 10n ** 1000n - 1n;
    expect(await _deserialize(await _serialize(largest))).toBe(largest);
    expect(await _deserialize(await _serialize(-largest))).toBe(-largest);
  });
  it('rejects serializing BigInt values over the digit limit', async () => {
    await expect(_serialize(10n ** 1000n)).rejects.toThrow(`Code(Q${QError.invalidBigIntPayload})`);
  });
  it('_serialize should emit short integer-like plain object keys as numbers', async () => {
    const ser = await serializeJson({
      123: 'a',
      '-45': 'b',
      '012': 'c',
      1234567: 'd',
      12345678: 'f',
      0: 'e',
    });
    expect(ser).toBe(
      '[5,[0,"0",0,"e",0,123,0,"a",0,1234567,0,"d",0,"12345678",0,"f",0,-45,0,"b",0,"012",0,"c"]]'
    );
    expect(await _deserialize(ser)).toEqual({
      123: 'a',
      '-45': 'b',
      '012': 'c',
      1234567: 'd',
      12345678: 'f',
      0: 'e',
    });
  });

  it('keeps const-only cold component q:props in dev mode', () => {
    const owner = new JSXNodeImpl(Fragment, {}, { label: 'static' }, null, 0, null);
    const propsProxy = createPropsProxy(owner);

    expect(shouldSkipComponentProps({ [OnRenderProp]: {} }, propsProxy as PropsProxy)).toBeFalsy();
  });

  it('omits const-only cold component q:props in production', () => {
    expect(
      shouldSkipComponentProps(
        componentAttrs(),
        createComponentProps({}, { label: 'static' }) as PropsProxy,
        false
      )
    ).toBeTruthy();
  });

  it('keeps dynamic varProps component q:props in production', () => {
    expect(
      shouldSkipComponentProps(
        componentAttrs(),
        createComponentProps({ label: 'dynamic' }, null) as PropsProxy,
        false
      )
    ).toBeFalsy();
  });

  it('keeps component q:props with component backref in production', () => {
    expect(
      shouldSkipComponentProps(
        componentAttrs(componentBackRefs()),
        createComponentProps({}, { label: 'observed by component' }) as PropsProxy,
        false
      )
    ).toBeFalsy();
  });

  it('keeps component q:props with prop-level effects in production', () => {
    const propsProxy = createComponentProps({}, { label: 'observed prop' });
    setPropsEffects(propsProxy);

    expect(shouldSkipComponentProps(componentAttrs(), propsProxy as PropsProxy, false)).toBeFalsy();
  });
});

const componentAttrs = (backRefs?: unknown) => ({
  [OnRenderProp]: {},
  ...(backRefs === undefined ? {} : { [QBackRefs]: backRefs }),
});

const componentBackRefs = () => new Map([[EffectProperty.COMPONENT, {}]]);

const createComponentProps = (
  varProps: Record<string, unknown> | null,
  constProps: Record<string, unknown> | null
) => createPropsProxy(new JSXNodeImpl(Fragment, varProps, constProps, null, 0, null));

const setPropsEffects = (propsProxy: any) => {
  propsProxy[_PROPS_HANDLER].$effects$ = new Map([['label', new Set([{}])]]);
};

async function serializeRaw(...roots: any[]): Promise<string> {
  const sCtx = createTestSerializationContext();
  for (let i = 0; i < roots.length; i++) {
    sCtx.$addRoot$(roots[i]);
  }
  await sCtx.$serialize$();
  return sCtx.$writer$.toString();
}

async function serializePatchRaw(rootIds: number[], ...roots: any[]): Promise<string> {
  const sCtx = createTestSerializationContext();
  for (let i = 0; i < roots.length; i++) {
    sCtx.$addRoot$(roots[i]);
  }
  await sCtx.$serializePatch$(0, rootIds);
  return sCtx.$writer$.toString();
}

async function serialize(...roots: any[]): Promise<any[]> {
  const raw = await serializeRaw(...roots);
  const objs = JSON.parse(raw);
  // eslint-disable-next-line no-console
  DEBUG && console.log(objs);
  return objs;
}

function createTestSerializationContext() {
  const sCtx = createSerializationContext(
    null,
    null,
    () => '',
    () => '',
    new WeakMap<any, any>(),
    null!
  );
  return sCtx;
}

class MyCustomSerializable {
  constructor(public n: number) {}
  inc() {
    this.n++;
  }
  [SerializerSymbol]() {
    return this.n;
  }
}
