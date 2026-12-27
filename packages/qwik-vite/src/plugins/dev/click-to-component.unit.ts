import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createDocument } from '@qwik.dev/core/testing';
import { describe, expect, test } from 'vitest';

const clickToComponentScript = readFileSync(
  new URL('./click-to-component.js', import.meta.url),
  'utf-8'
);

describe('click-to-component', () => {
  test('hides the Click-to-Source notice from screen readers: the notice gets the aria-hidden attribute', () => {
    const document = createDocument();
    runInNewContext(clickToComponentScript, {
      document,
      window: document.defaultView,
      console: { debug: () => {} },
      __HOTKEYS__: ['Alt'],
      __BASE__: '',
    });
    // domino rejects events it did not create
    const domContentLoaded = document.createEvent('Event');
    domContentLoaded.initEvent('DOMContentLoaded');
    document.dispatchEvent(domContentLoaded);

    const notice = document.getElementById('qwik-inspector-info-popup');
    expect(notice?.getAttribute('aria-hidden')).toBe('true');
  });
});
