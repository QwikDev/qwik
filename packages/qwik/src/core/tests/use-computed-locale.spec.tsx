import { component$, getLocale, useComputed$ } from '@qwik.dev/core';
import { renderToString } from '@qwik.dev/core/server';
import { describe, expect, it } from 'vitest';

const Cmp = component$(() => {
  const computed = useComputed$(() => getLocale('none'));
  return (
    <p>
      component: {getLocale('none')}, computed: {computed.value}
    </p>
  );
});

describe('getLocale() in useComputed$ during SSR', () => {
  it('returns the locale of the request', async () => {
    const { html } = await renderToString(<Cmp />, {
      containerTagName: 'div',
      qwikLoader: 'never',
      locale: 'fr',
    });
    const text = html.replace(/<!--[^>]*-->|<[^>]+>/g, '');
    expect(text).toContain('component: fr, computed: fr');
  });
});
