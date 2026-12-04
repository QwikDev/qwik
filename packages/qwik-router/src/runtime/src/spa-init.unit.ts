import { assert, test } from 'vitest';
import {
  createCurrentPathTracker,
  dispatchRouterPopstate,
  isPlainPrimaryClick,
  Q_ROUTER_POPSTATE_EVENT,
  shouldHandleAnchorClick,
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

test('handles a bare preventdefault:click anchor after the loader prevents its default', () => {
  const target = {
    hasAttribute: (name: string) => name === 'preventdefault:click',
  } as unknown as Element;

  assert.isTrue(shouldHandleAnchorClick({ defaultPrevented: true } as MouseEvent, target));
});

test('preserves preventdefault:click anchors with their own click handler', () => {
  const event = { defaultPrevented: true } as MouseEvent;
  const serialized = { hasAttribute: () => true } as unknown as Element;
  const resumed = {
    hasAttribute: (name: string) => name === 'preventdefault:click',
    _qDispatch: { 'e:click': () => {} },
  } as unknown as Element;

  assert.isFalse(shouldHandleAnchorClick(event, serialized));
  assert.isFalse(shouldHandleAnchorClick(event, resumed));
  assert.isFalse(
    shouldHandleAnchorClick(event, { hasAttribute: () => false } as unknown as Element)
  );
});
