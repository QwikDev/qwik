import { createDocument } from '@qwik.dev/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createLinkPrefetchObserver,
  linkPrefetchInit,
  markCurrentPage,
  refreshLinkPrefetchObserver,
  resetLinkPrefetchState,
} from './link-prefetch';

const { prefetchRouteMock, preloadRouteBundlesMock } = vi.hoisted(() => ({
  prefetchRouteMock: vi.fn(),
  preloadRouteBundlesMock: vi.fn(),
}));

vi.mock('./prefetch-route', () => ({
  prefetchRoute: prefetchRouteMock,
}));

vi.mock('./client-navigate', () => ({
  preloadRouteBundles: preloadRouteBundlesMock,
}));

class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = [];

  readonly callback: IntersectionObserverCallback;
  readonly observed: Element[] = [];
  readonly unobserve = vi.fn((element: Element) => {
    const index = this.observed.indexOf(element);
    if (index !== -1) {
      this.observed.splice(index, 1);
    }
  });
  readonly disconnect = vi.fn(() => {
    this.observed.length = 0;
  });

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    MockIntersectionObserver.instances.push(this);
  }

  observe(element: Element) {
    this.observed.push(element);
  }

  trigger(element: Element, isIntersecting = true) {
    this.callback([{ target: element, isIntersecting } as IntersectionObserverEntry], this as any);
  }
}

const createAnchor = (href: string, mode: string, routeName?: string) => {
  const anchor = document.createElement('a') as HTMLAnchorElement;
  anchor.setAttribute('q:link', '');
  anchor.setAttribute('data-q-prefetch', mode);
  if (routeName) {
    anchor.setAttribute('data-q-route', routeName);
  }
  anchor.setAttribute('href', href);
  anchor.href = href;
  document.body.appendChild(anchor);
  return anchor;
};

const createPlainLink = (href: string) => {
  const link = document.createElement('a') as HTMLAnchorElement;
  link.setAttribute('href', href);
  link.href = new URL(href, location.href).href;
  document.body.appendChild(link);
  return link;
};

// The server DOM only dispatches its own events.
const fire = (target: Element, type: string) => {
  const event = document.createEvent('Event');
  event.initEvent(type, true, true);
  target.dispatchEvent(event);
};

const interceptLinks = () => {
  const script = document.createElement('script');
  script.setAttribute('data-q-intercept-links', '');
  document.body.appendChild(script);
};

const manifestHash = 'test-manifest';

const createObserver = () => createLinkPrefetchObserver(manifestHash);

const expectPrefetchRouteCall = (
  callIndex: number,
  pathname: string,
  ...expectedArgs: unknown[]
) => {
  const [url, ...args] = prefetchRouteMock.mock.calls[callIndex];
  expect(url).toBeInstanceOf(URL);
  expect((url as URL).pathname).toBe(pathname);
  expect(args).toEqual(expectedArgs);
};

describe('link prefetch observer', () => {
  beforeEach(() => {
    const document = createDocument();
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', { href: 'http://localhost/current/' });
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { connection: { saveData: false } });
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    MockIntersectionObserver.instances = [];
    resetLinkPrefetchState();
    prefetchRouteMock.mockClear();
    preloadRouteBundlesMock.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('initializes from the container manifest without captures', async () => {
    const anchor = createAnchor('http://localhost/next/', 'd');
    document.documentElement.setAttribute('q:manifest-hash', manifestHash);

    expect(linkPrefetchInit.getCaptured()).toBeUndefined();
    const init = await linkPrefetchInit.resolve();
    init(new Event('qcinit'), anchor);
    MockIntersectionObserver.instances[0].trigger(anchor);

    expectPrefetchRouteCall(0, '/next/', true, 0.8, manifestHash, false);
  });

  it('prefetches route bundles and visible route data according to the mode', () => {
    const anchor = createAnchor('http://localhost/next/', 'bd', '/next');

    const cleanup = createObserver();
    const observer = MockIntersectionObserver.instances[0];
    observer.trigger(anchor);

    expect(preloadRouteBundlesMock).toHaveBeenCalledTimes(1);
    expect(preloadRouteBundlesMock).toHaveBeenCalledWith('/next', 0.5, undefined);
    expect(prefetchRouteMock).toHaveBeenCalledTimes(1);
    expectPrefetchRouteCall(0, '/next/', true, 0.8, manifestHash, false);
    cleanup();
  });

  it('preloads bundles by the route name the link rendered', () => {
    const dynamic = createAnchor('http://localhost/product/hoodie-01/', 'b', '/product/[id]');
    const unmatched = createAnchor('http://localhost/missing/', 'b');

    const cleanup = createObserver();
    MockIntersectionObserver.instances[0].trigger(dynamic);
    MockIntersectionObserver.instances[0].trigger(unmatched);

    expect(preloadRouteBundlesMock).toHaveBeenCalledTimes(1);
    expect(preloadRouteBundlesMock).toHaveBeenCalledWith('/product/[id]', 0.5, undefined);
    cleanup();
  });

  it('a visible link hints its route and every layout its attribute lists', () => {
    const underNewLayouts = createAnchor('http://localhost/docs/intro/', 'b', '/docs/intro');
    underNewLayouts.setAttribute('data-q-layouts', 'DocsLayout GuideLayout');
    const underTheSameLayouts = createAnchor('http://localhost/next/', 'b', '/next');

    const cleanup = createObserver();
    MockIntersectionObserver.instances[0].trigger(underNewLayouts);
    MockIntersectionObserver.instances[0].trigger(underTheSameLayouts);

    expect(preloadRouteBundlesMock).toHaveBeenCalledWith('/docs/intro', 0.5, [
      'DocsLayout',
      'GuideLayout',
    ]);
    expect(preloadRouteBundlesMock).toHaveBeenCalledWith('/next', 0.5, undefined);
    cleanup();
  });

  it('does not prefetch the same anchor twice before reset', () => {
    const anchor = createAnchor('http://localhost/next/', 'b', '/next');

    const cleanup = createObserver();
    const observer = MockIntersectionObserver.instances[0];
    observer.trigger(anchor);
    observer.trigger(anchor);

    expect(preloadRouteBundlesMock).toHaveBeenCalledTimes(1);
    expect(observer.unobserve).toHaveBeenCalledWith(anchor);
    cleanup();
  });

  it('allows the same anchor to prefetch again after reset', () => {
    const anchor = createAnchor('http://localhost/next/', 'b', '/next');

    const cleanup = createObserver();
    MockIntersectionObserver.instances[0].trigger(anchor);
    cleanup();

    resetLinkPrefetchState();
    const cleanupAfterReset = createObserver();
    MockIntersectionObserver.instances[1].trigger(anchor);

    expect(preloadRouteBundlesMock).toHaveBeenCalledTimes(2);
    cleanupAfterReset();
  });

  it('disconnects the observer on cleanup', () => {
    createAnchor('http://localhost/next/', 'b');

    const cleanup = createObserver();
    const observer = MockIntersectionObserver.instances[0];
    cleanup();

    expect(observer.disconnect).toHaveBeenCalledTimes(1);
  });

  it('skips current path, cross-origin links, and data saver mode', () => {
    const current = createAnchor('http://localhost/current/?q=1', 'bd');
    const crossOrigin = createAnchor('https://example.com/next/', 'bd');

    const cleanup = createObserver();
    const observer = MockIntersectionObserver.instances[0];
    observer.trigger(current);
    observer.trigger(crossOrigin);

    vi.stubGlobal('navigator', { connection: { saveData: true } });
    const saveData = createAnchor('http://localhost/save-data/', 'bd');
    const cleanupSaveData = createObserver();
    MockIntersectionObserver.instances[1].trigger(saveData);

    expect(preloadRouteBundlesMock).not.toHaveBeenCalled();
    expect(prefetchRouteMock).not.toHaveBeenCalled();
    cleanup();
    cleanupSaveData();
  });
  describe('with interceptLinks', () => {
    beforeEach(interceptLinks);

    const navigateTo = (href: string) => {
      vi.stubGlobal('location', { href });
      refreshLinkPrefetchObserver(manifestHash);
    };

    it('prefetches plain links only on intent, not when visible: hovering /next/ prefetches it once', () => {
      const link = createPlainLink('/next/');
      const label = document.createElement('span');
      link.appendChild(label);

      refreshLinkPrefetchObserver(manifestHash);
      expect(MockIntersectionObserver.instances[0].observed).toEqual([]);
      fire(label, 'pointerover');
      fire(link, 'focusin');

      expect(prefetchRouteMock).toHaveBeenCalledTimes(1);
      expectPrefetchRouteCall(0, '/next/', true, 0.9, manifestHash);
    });

    it('does not prefetch a link to the current page: hovering /current/ on /current/', () => {
      const self = createPlainLink('/current/');

      refreshLinkPrefetchObserver(manifestHash);
      fire(self, 'pointerover');

      expect(prefetchRouteMock).not.toHaveBeenCalled();
    });

    it('does not prefetch links marked nofollow or ugc, in any case: a comment link is left alone', () => {
      const comment = createPlainLink('/settings/unsubscribe/');
      comment.setAttribute('rel', 'nofollow ugc');
      const shouting = createPlainLink('/settings/delete/');
      shouting.setAttribute('rel', 'UGC');

      refreshLinkPrefetchObserver(manifestHash);
      fire(comment, 'pointerover');
      fire(shouting, 'pointerover');

      expect(prefetchRouteMock).not.toHaveBeenCalled();
    });

    it('stops prefetching plain links once the router outlet is gone: hovering /next/ after it left', () => {
      const link = createPlainLink('/next/');

      refreshLinkPrefetchObserver(manifestHash);
      document.querySelector('script[data-q-intercept-links]')!.remove();
      fire(link, 'pointerover');

      expect(prefetchRouteMock).not.toHaveBeenCalled();
    });

    describe('aria-current', () => {
      it('marks the links to the current page: /current and /current/ on /current/', () => {
        const withSlash = createPlainLink('/current/');
        const withoutSlash = createPlainLink('/current');
        const other = createPlainLink('/next/');

        refreshLinkPrefetchObserver(manifestHash);

        expect(withSlash.getAttribute('aria-current')).toBe('page');
        expect(withoutSlash.getAttribute('aria-current')).toBe('page');
        expect(other.hasAttribute('aria-current')).toBe(false);
      });

      it('skips links to a section or another query of the current page: #intro, #, ?page=2', () => {
        const section = createPlainLink('#intro');
        const top = createPlainLink('#');
        const query = createPlainLink('?page=2');

        refreshLinkPrefetchObserver(manifestHash);

        expect(section.hasAttribute('aria-current')).toBe(false);
        expect(top.hasAttribute('aria-current')).toBe(false);
        expect(query.hasAttribute('aria-current')).toBe(false);
      });

      it('moves the mark after a navigation: /current/ to /next/', () => {
        const current = createPlainLink('/current/');
        current.setAttribute('aria-current', 'page');
        const next = createPlainLink('/next/');
        refreshLinkPrefetchObserver(manifestHash);

        navigateTo('http://localhost/next/');

        expect(current.hasAttribute('aria-current')).toBe(false);
        expect(next.getAttribute('aria-current')).toBe('page');
      });

      it('skips the link without a query on another query of the page: /list/ on /list/?page=3', () => {
        vi.stubGlobal('location', { href: 'http://localhost/list/?page=3' });
        const first = createPlainLink('/list/');

        refreshLinkPrefetchObserver(manifestHash);

        expect(first.hasAttribute('aria-current')).toBe(false);
      });

      it('removes the server mark of a page opened with a query: /current/ after /current/?utm_source=x', () => {
        vi.stubGlobal('location', { href: 'http://localhost/current/?utm_source=x' });
        const current = createPlainLink('/current/');
        current.setAttribute('aria-current', 'page');
        refreshLinkPrefetchObserver(manifestHash);

        navigateTo('http://localhost/next/');

        expect(current.hasAttribute('aria-current')).toBe(false);
      });

      it('unmarks a link whose href the page changed: next post /b/ becomes /c/ on /b/', () => {
        vi.stubGlobal('location', { href: 'http://localhost/a/' });
        const next = createPlainLink('/b/');
        refreshLinkPrefetchObserver(manifestHash);
        navigateTo('http://localhost/b/');
        expect(next.getAttribute('aria-current')).toBe('page');

        // The reused page renders its new data after its loaders settle.
        next.setAttribute('href', '/c/');
        markCurrentPage();

        expect(next.hasAttribute('aria-current')).toBe(false);
      });

      it('keeps marks the app manages: a /docs/ section mark and aria-current="step"', () => {
        refreshLinkPrefetchObserver(manifestHash);
        const section = createPlainLink('/docs/');
        section.setAttribute('aria-current', 'page');
        const step = createPlainLink('/step/');
        step.setAttribute('aria-current', 'step');

        navigateTo('http://localhost/docs/intro/');

        expect(section.getAttribute('aria-current')).toBe('page');
        expect(step.getAttribute('aria-current')).toBe('step');
      });
    });
  });

  it('leaves plain links alone when only user content has the interceptLinks attribute', () => {
    const content = document.createElement('span');
    content.setAttribute('data-q-intercept-links', '');
    document.body.appendChild(content);
    const link = createPlainLink('/next/');

    refreshLinkPrefetchObserver(manifestHash);
    fire(link, 'pointerover');

    expect(prefetchRouteMock).not.toHaveBeenCalled();
  });

  it('leaves plain links alone without interceptLinks', () => {
    const link = createPlainLink('/next/');
    const current = createPlainLink('/current/');

    refreshLinkPrefetchObserver(manifestHash);
    fire(link, 'pointerover');

    expect(MockIntersectionObserver.instances[0].observed).toEqual([]);
    expect(prefetchRouteMock).not.toHaveBeenCalled();
    expect(current.hasAttribute('aria-current')).toBe(false);
  });
});
