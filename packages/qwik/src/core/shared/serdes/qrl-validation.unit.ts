import { describe, expect, it, vi } from 'vitest';
import { createQRL } from '../qrl/qrl-class';
import { getPlatform } from '../platform/platform';
import { allocate } from './allocate';
import { inflateRestored } from './inflate';
import { ComputedSignalFlags, EffectProperty } from '../../reactive-primitives/types';
import { TypeIds } from './constants';
import { _deserialize } from './serdes.public';
import type { DeserializeContainer } from '../types';

describe('QRL payload validation', () => {
  it.each([null, {}, [], 42, true])('rejects a non-string chunk or symbol: %j', (value) => {
    const payloads = [
      [value, 'symbol'],
      ['chunk', value],
    ];
    for (let i = 0; i < payloads.length; i++) {
      const container = {
        $getObjectById$: (id: number) => payloads[i][id],
      } as DeserializeContainer;
      expect(() => allocate(container, TypeIds.QRL, '0#1')).toThrow(
        'Invalid serialized QRL payload'
      );
    }
  });

  it.each([null, {}, [], true])('rejects an invalid sync QRL payload: %j', (value) => {
    expect(() => allocate({} as DeserializeContainer, TypeIds.QRL, value)).toThrow(
      'Invalid serialized QRL payload'
    );
  });

  it.each([TypeIds.ComputedSignal, TypeIds.SerializerSignal])(
    'does not resolve function references while restoring request data of type %s',
    (type) => {
      const qrl = createQRL('chunk.js', 'symbol', null);
      const resolve = vi.spyOn(qrl, 'resolve');
      const container = { $isRequestData$: true } as DeserializeContainer;
      inflateRestored(container, {}, type, [qrl]);
      expect(resolve).not.toHaveBeenCalled();
    }
  );

  it('restores a computed signal with an unavailable function reference', async () => {
    const payload = [
      TypeIds.ComputedSignal,
      [TypeIds.QRL, '1#1', TypeIds.Plain, null, TypeIds.Plain, 42],
      TypeIds.Plain,
      'unavailable.js',
      TypeIds.Plain,
      'unavailable_symbol',
    ];
    const importSymbol = vi.spyOn(getPlatform(), 'importSymbol');
    try {
      const computed = await _deserialize<any>(JSON.stringify(payload), true);
      expect(computed.$untrackedValue$).toBe(42);
      expect(computed.$computeQrl$.resolved).toBeUndefined();
      expect(importSymbol).not.toHaveBeenCalled();
    } finally {
      importSymbol.mockRestore();
    }
  });

  describe('request data', () => {
    const missingQrl = [TypeIds.QRL, '1#1'];
    const restoreFromRequest = (type: TypeIds, value: unknown) =>
      _deserialize<any>(
        JSON.stringify([type, value, TypeIds.Plain, 'missing.js', TypeIds.Plain, 's_missing']),
        true
      );
    const readValue = (signal: { value: unknown }) => {
      try {
        return { value: signal.value };
      } catch (thrown) {
        return { thrown };
      }
    };

    it('refuses to call a function reference', async () => {
      const input = await restoreFromRequest(TypeIds.Object, [
        TypeIds.Plain,
        'trim',
        ...missingQrl,
      ]);
      expect(() => input.trim()).toThrow('Invalid serialized QRL payload');
      expect(() => input.trim.call({ user: 'admin' })).toThrow('Invalid serialized QRL payload');
      expect(() => input.trim.resolve()).toThrow('Invalid serialized QRL payload');
      expect(input.trim.getSymbol()).toBe('s_missing');
    });

    it.each([TypeIds.ComputedSignal, TypeIds.AsyncSignal, TypeIds.SerializerSignal])(
      'does not start a computation when reading a signal of type %s',
      async (type) => {
        const invalid = [TypeIds.Plain, ComputedSignalFlags.INVALID];
        const empty = [TypeIds.Plain, null];
        const payload =
          type === TypeIds.AsyncSignal
            ? [...missingQrl, ...empty, ...empty, ...empty, ...empty, ...invalid]
            : missingQrl;
        const result = readValue(await restoreFromRequest(type, payload));
        expect(result).toHaveProperty('thrown');
        expect(result.thrown).not.toBeInstanceOf(Promise);
      }
    );

    it('does not start a computation when a dependency changes', async () => {
      const source = await _deserialize<any>(
        JSON.stringify([
          TypeIds.Signal,
          [
            TypeIds.Plain,
            1,
            TypeIds.EffectSubscriptionNoData,
            [TypeIds.RootRef, 3, TypeIds.Plain, EffectProperty.VNODE],
          ],
          TypeIds.Plain,
          'missing.js',
          TypeIds.Plain,
          's_missing',
          TypeIds.ComputedSignal,
          [
            ...missingQrl,
            TypeIds.Array,
            [
              TypeIds.EffectSubscriptionNoData,
              [TypeIds.RootRef, 0, TypeIds.Plain, EffectProperty.VNODE],
            ],
          ],
        ]),
        true
      );
      source.value = 2;
      // An unhandled rejection here fails the run
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(source.value).toBe(2);
    });

    it('keeps the value of a computed signal', async () => {
      const computed = await restoreFromRequest(TypeIds.ComputedSignal, [
        ...missingQrl,
        TypeIds.Plain,
        null,
        TypeIds.Plain,
        42,
      ]);
      expect(computed.value).toBe(42);
    });
  });
});
