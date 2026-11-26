import { expect, test } from 'vitest';
import { _deserializeData } from './resume';

test.each(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'toJSON', 'then'])(
  'does not revive a callable %s property',
  (key) => {
    const data = JSON.stringify({
      _entry: '0',
      _objs: [{ [key]: '1', safe: '2' }, '\u0002_#s_doesNotExist', 'value'],
    });

    const result = _deserializeData(data);
    expect(Object.keys(result)).toEqual(['safe']);
    expect(result.safe).toBe('value');
  }
);

test('preserves ordinary properties, including non-callable names', () => {
  const data = JSON.stringify({
    _entry: '0',
    _objs: [{ then: '1', constructor: '2', callback: '3' }, 'value', 'value', '\u0002_#s_callback'],
  });
  const result = _deserializeData(data);

  expect(result.then).toBe('value');
  expect(result.constructor).toBe('value');
  expect(typeof result.callback).toBe('function');
});

test('drops a non-callable __proto__ property', () => {
  const data = JSON.stringify({
    _entry: '0',
    _objs: [{ ['__proto__']: '1', safe: '1' }, 'value'],
  });
  const result = _deserializeData(data);

  expect(Object.keys(result)).toEqual(['safe']);
  expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  expect(result.safe).toBe('value');
});
