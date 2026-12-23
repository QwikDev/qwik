import { describe, expect, it, vi } from 'vitest';
import { createQRL } from '../qrl/qrl-class';
import { getPlatform } from '../platform/platform';
import { allocate } from './allocate';
import { inflateRestored } from './inflate';
import { TypeIds } from './constants';
import { _deserialize } from './serdes.public';
import type { DeserializeContainer } from '../types';

describe('QRL payload validation', () => {
  it.each([null, {}, [], 42, true])('rejects a non-string chunk or symbol: %j', (value) => {
    for (const roots of [
      [value, 'symbol'],
      ['chunk', value],
    ]) {
      const container = { $getObjectById$: (id: number) => roots[id] } as DeserializeContainer;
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
    'does not resolve function references while restoring data of type %s',
    (type) => {
      const qrl = createQRL('chunk.js', 'symbol', null);
      const resolve = vi.spyOn(qrl, 'resolve');
      const container = { $isData$: true } as DeserializeContainer;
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
      const computed = await _deserialize<any>(JSON.stringify(payload));
      expect(computed.$untrackedValue$).toBe(42);
      expect(computed.$computeQrl$.resolved).toBeUndefined();
      expect(importSymbol).not.toHaveBeenCalled();
    } finally {
      importSymbol.mockRestore();
    }
  });
});
