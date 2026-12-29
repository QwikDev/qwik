import { assert, test } from 'vitest';
import {
  createCurrentPathTracker,
  dispatchRouterPopstate,
  getInterceptableHref,
  resolveLink,
  isPlainPrimaryClick,
  Q_ROUTER_POPSTATE_EVENT,
} from './spa-init';

test('createCurrentPathTracker treats back then forward as two path changes', () => {
  const hasPathChanged = createCurrentPathTracker('/scroll-restoration/page-short');

  assert.equal(hasPathChanged('/scroll-restoration/page-short'), false);
  assert.equal(hasPathChanged('/scroll-restoration/page-long'), true);
  assert.equal(hasPathChanged('/scroll-restoration/page-short'), true);
});

test('createCurrentPathTracker ignores repeated visits to the same path', () => {
  const hasPathChanged = createCurrentPathTracker('/scroll-restoration/page-short');

  assert.equal(hasPathChanged('/scroll-restoration/page-long'), true);
  assert.equal(hasPathChanged('/scroll-restoration/page-long'), false);
});

test('dispatchRouterPopstate sends the current href through the recovery bridge', () => {
  let dispatchedEvent: Event | undefined;
  const document = {
    dispatchEvent: (event: Event) => {
      dispatchedEvent = event;
      return true;
    },
  } as Document;

  dispatchRouterPopstate(document, 'http://localhost/scroll-restoration/page-short/');

  assert.equal(dispatchedEvent?.type, Q_ROUTER_POPSTATE_EVENT);
  assert.deepEqual((dispatchedEvent as CustomEvent).detail, {
    href: 'http://localhost/scroll-restoration/page-short/',
  });
});

test('isPlainPrimaryClick rejects modifier keys and non-primary buttons', () => {
  const click = (init: MouseEventInit = {}) => ({ button: 0, ...init }) as MouseEvent;

  assert.isTrue(isPlainPrimaryClick(click()));
  for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey'] as const) {
    assert.isFalse(isPlainPrimaryClick(click({ [modifier]: true })), modifier);
  }
  assert.isFalse(isPlainPrimaryClick(click({ button: 1 })), 'middle button');
  assert.isFalse(isPlainPrimaryClick(click({ button: 2 })), 'secondary button');
});

test('getInterceptableHref only returns same-origin links to pages', () => {
  const current = new URL('http://localhost/docs/');
  const link = (href: string) =>
    ({
      getAttribute: (name: string) => (name === 'href' ? href : null),
      hasAttribute: (name: string) => name === 'href',
    }) as unknown as Element;
  const check = (href: string) => getInterceptableHref(link(href), current);

  assert.equal(check('/blog/'), 'http://localhost/blog/');
  assert.equal(check('guide/?q=1'), 'http://localhost/docs/guide/?q=1');
  assert.equal(check('/docs/'), 'http://localhost/docs/', 'current page');
  assert.isUndefined(check('https://example.com/'), 'other origin');
  assert.isUndefined(check('#intro'), 'same page section');
  assert.isUndefined(check('/docs/?#top'), 'same page section, empty search');
  assert.isUndefined(check('/report.pdf'), 'file');
  assert.isUndefined(check('http://[::1'), 'invalid href');
  assert.isUndefined(check('blob:http://localhost/0d1c'), 'blob URL');
  assert.isUndefined(check('/.//evil.com/'), 'path that reads as another host');
  assert.isUndefined(getInterceptableHref(null, current), 'no link');
  assert.isUndefined(
    getInterceptableHref({ ...link('/blog/'), isContentEditable: true } as Element, current),
    'link in an editor'
  );
  const inNewTabPage = {
    ...link('/blog/'),
    ownerDocument: { querySelector: () => ({ getAttribute: () => '_blank' }) },
  } as unknown as Element;
  assert.isUndefined(getInterceptableHref(inNewTabPage, current), '<base target="_blank">');
  const shoutedExternal = {
    getAttribute: (name: string) => ({ href: '/blog/', rel: 'nofollow EXTERNAL' })[name] ?? null,
    hasAttribute: (name: string) => name === 'href',
  } as unknown as Element;
  assert.isUndefined(getInterceptableHref(shoutedExternal, current), 'rel="EXTERNAL", in any case');
});

test('resolveLink resolves like the browser, against the base URL: blog/ under <base href="/app/">', () => {
  const link = {
    getAttribute: () => 'blog/',
    baseURI: 'http://localhost/app/',
    ownerDocument: { querySelector: (selector: string) => selector === 'base[href]' },
  } as unknown as Element;

  assert.equal(
    resolveLink(link, new URL('http://localhost/docs/'))?.href,
    'http://localhost/app/blog/'
  );
});

test('resolveLink resolves against the shown page, not a URL pushed for its navigation: second/ on /docs/ while /docs/first/ loads', () => {
  const link = {
    getAttribute: () => 'second/',
    href: 'http://localhost/docs/first/second/',
    ownerDocument: { querySelector: () => null },
  } as unknown as Element;

  assert.equal(
    resolveLink(link, new URL('http://localhost/docs/'))?.href,
    'http://localhost/docs/second/'
  );
});
