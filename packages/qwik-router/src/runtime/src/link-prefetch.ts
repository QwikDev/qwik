import { event$ } from '@qwik.dev/core';
import { preloadRouteBundles } from './client-navigate';
import { prefetchRoute } from './prefetch-route';
import { getInterceptableHref, resolveLink } from './spa-init';
import { isSameOrigin, shouldPreload, toPath } from './utils';

const VISIBLE_LINK_PRIORITY = 0.5;
const INTENT_PRIORITY = 0.9;

let prefetchedLinks = new WeakSet<HTMLAnchorElement>();
let intentLinks = new WeakSet<Element>();
let cleanupPrefetchObserver: (() => void) | undefined;
let markedUrl: URL | undefined;

export const resetLinkPrefetchState = () => {
  prefetchedLinks = new WeakSet();
  intentLinks = new WeakSet();
};

export const refreshLinkPrefetchObserver = (manifestHash?: string) => {
  resetLinkPrefetchState();
  cleanupPrefetchObserver?.();
  const cleanupObserver = createLinkPrefetchObserver(manifestHash);
  if (!document.querySelector('[data-q-intercept-links]')) {
    cleanupPrefetchObserver = cleanupObserver;
    return;
  }
  const cleanupIntent = prefetchPlainLinksOnIntent(manifestHash);
  cleanupPrefetchObserver = () => {
    cleanupObserver();
    cleanupIntent();
  };
  const current = new URL(location.href);
  markCurrentLinks(current, markedUrl);
  markedUrl = current;
};

const withoutTrailingSlash = (pathname: string) => pathname.replace(/\/+$/, '');

/** Whether a link points at a page itself, not a section of it or another query. */
const isLinkTo = (link: Element, page: URL) => {
  const dest = resolveLink(link, page);
  return (
    !!dest &&
    !dest.hash &&
    dest.origin === page.origin &&
    dest.search === page.search &&
    withoutTrailingSlash(dest.pathname) === withoutTrailingSlash(page.pathname)
  );
};

// Lets menus show the current page without rendering per location.
const markCurrentLinks = (current: URL, previous: URL | undefined) => {
  document.querySelectorAll('a[href]').forEach((link) => {
    if (isLinkTo(link, current)) {
      link.setAttribute('aria-current', 'page');
    } else if (
      // Only undo marks for the page we left, so marks the app manages stay.
      previous &&
      link.getAttribute('aria-current') === 'page' &&
      isLinkTo(link, previous)
    ) {
      link.removeAttribute('aria-current');
    }
  });
};

// Like a Link's default `prefetchData="intent"`. Links marked nofollow or ugc are not followed.
const prefetchPlainLinksOnIntent = (manifestHash: string | undefined) => {
  const prefetch = (event: Event) => {
    const link = (event.target as Element | null)?.closest?.('a[href]:not([q\\:link])');
    if (
      !link ||
      intentLinks.has(link) ||
      /\b(nofollow|ugc)\b/.test(link.getAttribute('rel') || '') ||
      (navigator as any).connection?.saveData
    ) {
      return;
    }
    const href = getInterceptableHref(link, new URL(location.href));
    if (href) {
      intentLinks.add(link);
      prefetchRoute(new URL(href), true, INTENT_PRIORITY, manifestHash);
    }
  };
  document.addEventListener('pointerover', prefetch);
  document.addEventListener('focusin', prefetch);
  return () => {
    document.removeEventListener('pointerover', prefetch);
    document.removeEventListener('focusin', prefetch);
  };
};

export const linkPrefetchInit = event$((_: Event, element: Element) => {
  const manifestHash =
    element.closest('[q\\:manifest-hash]')?.getAttribute('q:manifest-hash') || undefined;
  refreshLinkPrefetchObserver(manifestHash);
});

export const createLinkPrefetchObserver = (manifestHash?: string): (() => void) => {
  const anchors = document.querySelectorAll<HTMLAnchorElement>('a[q\\:link][data-q-prefetch]');

  const prefetchAnchor = (anchor: HTMLAnchorElement, observer?: IntersectionObserver) => {
    if (prefetchedLinks.has(anchor)) {
      return;
    }

    prefetchedLinks.add(anchor);
    observer?.unobserve(anchor);

    if ((navigator as any).connection?.saveData || !anchor.href) {
      return;
    }

    let url: URL;
    try {
      url = new URL(anchor.href);
    } catch {
      return;
    }

    const currentUrl = new URL(location.href);
    if (!isSameOrigin(url, currentUrl) || !shouldPreload(toPath(url), { url: currentUrl })) {
      return;
    }

    const mode = anchor.getAttribute('data-q-prefetch') || '';
    const routeName = anchor.getAttribute('data-q-route');
    if (mode.includes('b') && routeName) {
      const newLayoutKeys = anchor.getAttribute('data-q-layouts')?.split(' ');
      preloadRouteBundles(routeName, VISIBLE_LINK_PRIORITY, newLayoutKeys);
    }
    if (mode.includes('d')) {
      prefetchRoute(url, true, 0.8, manifestHash, false);
    }
  };

  if (typeof IntersectionObserver === 'undefined') {
    anchors.forEach((anchor) => prefetchAnchor(anchor));
    return () => {};
  }

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        prefetchAnchor(entry.target as HTMLAnchorElement, observer);
      }
    }
  });

  anchors.forEach((anchor) => observer.observe(anchor));

  return () => {
    observer.disconnect();
  };
};
