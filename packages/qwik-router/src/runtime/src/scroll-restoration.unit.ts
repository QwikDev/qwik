import { afterEach, assert, test, vi } from 'vitest';
import { restoreScroll } from './scroll-restoration';

afterEach(() => vi.unstubAllGlobals());

test('prefers the literal fragment id when both encoded and decoded ids exist', () => {
  const literal = { scrollIntoView: vi.fn() };
  const decoded = { scrollIntoView: vi.fn() };
  vi.stubGlobal('document', {
    getElementById: (id: string) => (id === 'hello%20world' ? literal : decoded),
  });

  restoreScroll(
    'link',
    new URL('http://qwik.dev/page#hello%20world'),
    new URL('http://qwik.dev/page'),
    { scrollTo: vi.fn() } as unknown as Element
  );

  assert.equal(literal.scrollIntoView.mock.calls.length, 1);
  assert.equal(decoded.scrollIntoView.mock.calls.length, 0);
});

test('restores saved scroll coordinates on popstate instead of the fragment position', () => {
  const scrollTo = vi.fn();
  const getElementById = vi.fn();
  vi.stubGlobal('document', { getElementById });

  restoreScroll(
    'popstate',
    new URL('http://qwik.dev/page#target'),
    new URL('http://qwik.dev/page'),
    { scrollTo } as unknown as Element,
    { x: 12, y: 345, w: 500, h: 2000 }
  );

  assert.deepEqual(scrollTo.mock.calls, [[12, 345]]);
  assert.equal(getElementById.mock.calls.length, 0);
});

test.each(['ヘラクレス', 'hello world', 'literal%id'])(
  'scrolls to the decoded fragment id %s',
  (id) => {
    const scrollIntoView = vi.fn();
    const getElementById = vi.fn((value: string) => (value === id ? { scrollIntoView } : null));
    vi.stubGlobal('document', { getElementById });
    const scroller = { scrollTo: vi.fn() };

    restoreScroll(
      'link',
      new URL(`http://qwik.dev/page#${encodeURIComponent(id)}`),
      new URL('http://qwik.dev/previous'),
      scroller as unknown as Element
    );

    assert.equal(scrollIntoView.mock.calls.length, 1);
    assert.equal(scroller.scrollTo.mock.calls.length, 0);
  }
);

test('keeps malformed percent escapes usable as literal fragment ids', () => {
  const scrollIntoView = vi.fn();
  vi.stubGlobal('document', {
    getElementById: (id: string) => id === 'bad%id' && { scrollIntoView },
  });

  restoreScroll('link', new URL('http://qwik.dev/page#bad%id'), new URL('http://qwik.dev/page'), {
    scrollTo: vi.fn(),
  } as unknown as Element);

  assert.equal(scrollIntoView.mock.calls.length, 1);
});
