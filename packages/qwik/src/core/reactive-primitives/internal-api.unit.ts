import { getDomContainer } from '@qwik.dev/core';
import { createDocument } from '@qwik.dev/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JSXNodeImpl } from '../shared/jsx/jsx-node';
import { PropsProxyHandler } from '../shared/jsx/props-proxy';
import { inlinedQrl } from '../shared/qrl/qrl';
import type { Container } from '../shared/types';
import { _wrapProp } from './internal-api';
import { createComputedQrl, createSignal, isSignal } from './signal.public';
import { scheduleEffects } from './utils';

describe('_wrapProp', () => {
  let container: Container;

  beforeEach(() => {
    const document = createDocument({ html: '<html><body q:container="paused"></body></html>' });
    container = getDomContainer(document.body);
  });

  afterEach(async () => {
    await container.$renderPromise$;
  });

  describe.each([
    { name: 'default value property', explicit: false },
    { name: 'explicit value property', explicit: true },
  ])('$name', ({ explicit }) => {
    const wrapValueProp = (props: { value: unknown }) =>
      explicit ? _wrapProp(props, 'value') : _wrapProp(props);

    it('updates a computed when the forwarded prop changes', () => {
      const values = { value: 1 };
      const handler = new PropsProxyHandler(
        new JSXNodeImpl('div', values, null, null, 0, 0, false)
      );
      const props = new Proxy({}, handler) as typeof values;
      const forwarded = wrapValueProp(props);
      const computed = createComputedQrl(
        inlinedQrl(() => (isSignal(forwarded) ? forwarded.value : forwarded), 'forwarded'),
        { container }
      );

      expect(computed.value).toBe(1);

      values.value = 2;
      scheduleEffects(container, props, handler.$effects$?.get('value'));

      expect(computed.value).toBe(2);
    });

    it('forwards a signal prop without another wrapper', () => {
      const value = createSignal(1);
      const props = new Proxy(
        {},
        new PropsProxyHandler(new JSXNodeImpl('div', { value }, null, null, 0, 0, false))
      ) as { value: typeof value };

      expect(wrapValueProp(props)).toBe(value);
    });

    it('returns a constant value prop directly', () => {
      const props = new Proxy(
        {},
        new PropsProxyHandler(new JSXNodeImpl('div', null, { value: 1 }, null, 0, 0, false))
      ) as { value: number };

      expect(wrapValueProp(props)).toBe(1);
    });
  });
});
