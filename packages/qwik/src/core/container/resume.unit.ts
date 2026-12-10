import { expect, test } from 'vitest';
import { escapeText } from './pause';
import { _deserializeData, _unescapeText } from './resume';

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

test.each([
  'plain text',
  '<script>alert(1)</script>',
  'a </SCRIPT and <script src=x>',
  // user data holding the literal characters that look like the marker
  String.raw`\x3Cscript`,
  String.raw`\\x3Cscript`,
  String.raw`a\x3C/script b`,
  // a real script tag right behind user backslashes
  String.raw`\<script`,
  String.raw`\\\x3Cscript`,
])('qwik/json payload with %p round-trips and keeps no literal tag', (user) => {
  const state = { _entry: '0', _objs: [user] };
  const wire = escapeText(JSON.stringify(state));

  // the payload must not contain a literal script tag to close the element
  expect(wire).not.toMatch(/<(\/?script)/i);

  const parsed = JSON.parse(_unescapeText(wire));
  expect(parsed).toEqual(state);
  expect(parsed._objs[0]).toBe(user);
});

test('payloads serialized before the fix still unescape', () => {
  // wire format is unchanged, so pages rendered by older versions,
  // including cached HTML, must keep resuming with the new reader
  const wire = '{"_entry":"0","_objs":["\\x3Cscript>\\x3C/script>"]}';

  expect(JSON.parse(_unescapeText(wire))).toEqual({
    _entry: '0',
    _objs: ['<script></script>'],
  });
});
