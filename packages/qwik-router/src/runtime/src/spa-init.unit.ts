import { assert, test } from 'vitest';
import {
  createCurrentPathTracker,
  dispatchRouterPopstate,
  getInterceptedHref,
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

test('getInterceptedHref only returns same-origin links to other pages', () => {
  const current = new URL('http://localhost/docs/');
  const clickOn = (href: string) =>
    ({
      button: 0,
      target: {
        closest: () => ({
          getAttribute: (name: string) => (name === 'href' ? href : null),
          hasAttribute: () => false,
        }),
      },
    }) as unknown as MouseEvent;

  assert.equal(getInterceptedHref(clickOn('/blog/'), current), 'http://localhost/blog/');
  assert.equal(
    getInterceptedHref(clickOn('guide/?q=1'), current),
    'http://localhost/docs/guide/?q=1'
  );
  assert.isUndefined(getInterceptedHref(clickOn('https://example.com/'), current), 'other origin');
  assert.isUndefined(getInterceptedHref(clickOn('#intro'), current), 'same page');
  assert.isUndefined(
    getInterceptedHref(clickOn('/docs/?#top'), current),
    'same page, empty search'
  );
  assert.isUndefined(getInterceptedHref(clickOn('/report.pdf'), current), 'file');
  assert.isUndefined(getInterceptedHref(clickOn('http://[::1'), current), 'invalid href');
});
