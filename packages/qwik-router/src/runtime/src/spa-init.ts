import type { ClientSPAWindow } from './qwik-router-component';
import type { ScrollHistoryState } from './scroll-restoration';
import type { ScrollState } from './types';

import { event$, isDev } from '@qwik.dev/core';

declare const window: ClientSPAWindow;

export const Q_ROUTER_POPSTATE_EVENT = 'qrouterpopstate';
export const Q_ROUTER_NAVIGATE_EVENT = 'qrouternavigate';
export interface RouterPopstateEventDetail {
  href: string;
}

export const createCurrentPathTracker = (initialPath: string) => {
  let currentPath = initialPath;

  return (nextPath: string) => {
    if (currentPath !== nextPath) {
      currentPath = nextPath;
      return true;
    }

    return false;
  };
};

export const dispatchRouterPopstate = (document: Document, href: string) => {
  document.dispatchEvent(
    new CustomEvent<RouterPopstateEventDetail>(Q_ROUTER_POPSTATE_EVENT, {
      detail: { href },
    })
  );
};

// Modifier and non-primary clicks open a tab, window or download natively.
export const isPlainPrimaryClick = (event: MouseEvent) =>
  event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

/** The page shown, whose URL a navigation may have pushed past already. */
export const getShownUrl = () => new URL(window._qRouterUrl ?? location.href);

/** Where a link points, as the browser resolves it on the page shown. */
export const resolveLink = (link: Element, current: URL): URL | undefined => {
  try {
    const base = link.ownerDocument?.querySelector('base[href]') ? link.baseURI : current;
    return new URL(link.getAttribute('href')!, base);
  } catch {
    return;
  }
};

/** The destination of a plain link the router can navigate to, if any. */
export const getInterceptableHref = (
  link: Element | null | undefined,
  current: URL
): string | undefined => {
  const target =
    link?.getAttribute('target') ??
    // As in the browser, `<base target>` is the default.
    link?.ownerDocument?.querySelector('base[target]')?.getAttribute('target');
  if (
    !link?.hasAttribute('href') ||
    (target && target !== '_self') ||
    link.hasAttribute('download') ||
    /(^|\s)external(\s|$)/i.test(link.getAttribute('rel') || '') ||
    // Editors don't follow links.
    (link as HTMLElement).isContentEditable
  ) {
    return;
  }
  const dest = resolveLink(link, current);
  if (
    !dest ||
    dest.origin !== current.origin ||
    // `blob:` URLs share the page's origin.
    dest.protocol !== current.protocol ||
    // Read as a path, `//host/` leaves the origin.
    dest.pathname.startsWith('//') ||
    // Links to a section of the page are handled by the hash link listeners.
    (dest.pathname + dest.search === current.pathname + current.search &&
      dest.href.includes('#')) ||
    // A file is never a page.
    /\.[^/]*$/.test(dest.pathname)
  ) {
    return;
  }
  return dest.href;
};

// TODO Dedupe handler code from here and QwikRouterProvider?
// TODO Navigation API; check for support & simplify.

// SPA init script:
// - Pre-cached when upgrading to SPA.
// - Reasonable expectation this file is already cached for history revisits.
// - Robust, fully relies only on history. (scrollRestoration = 'manual')

// ! DO NOT IMPORT OR USE ANY EXTERNAL REFERENCES IN THIS SCRIPT.
export default event$((_: Event, el: Element) => {
  // Stays installed after the router takes over, for the life of the page.
  if (el.hasAttribute('data-q-intercept-links') && !window._qRouterLinks) {
    window._qRouterLinks = true;
    document.addEventListener('click', (event) => {
      if (
        event.defaultPrevented ||
        !isPlainPrimaryClick(event) ||
        // Nothing would handle the navigation once the router outlet is gone.
        !document.querySelector('script[data-q-intercept-links]')
      ) {
        return;
      }
      const link = (event.target as Element | null)?.closest?.('a[href]');
      // Clicked again while its navigation runs.
      if (link?.hasAttribute('data-navigating')) {
        event.preventDefault();
        return;
      }
      const href = getInterceptableHref(link, getShownUrl());
      if (href) {
        event.preventDefault();
        // Mid-navigation the URL already shows the destination: let that navigation finish.
        if (href === location.href && document.querySelector('a[data-navigating]')) {
          return;
        }
        // Sent from the link, so the router can mark it while navigating.
        link!.dispatchEvent(
          new CustomEvent<RouterPopstateEventDetail>(Q_ROUTER_NAVIGATE_EVENT, {
            bubbles: true,
            detail: { href },
          })
        );
      }
    });
  }
  // This complements qwik-router-component.ts
  // only run once, when router didn't init yet
  if (!window._qRouterSPA && !window._qRouterInitPopstate) {
    const currentPath = location.pathname + location.search;
    const renderedPath = window._qcp ?? currentPath;
    const hasPathChanged = createCurrentPathTracker(renderedPath);

    const checkAndScroll = (scrollState: ScrollState | undefined) => {
      if (scrollState) {
        window.scrollTo(scrollState.x, scrollState.y);
      }
    };

    const currentScrollState = (): ScrollState => {
      const elm = document.documentElement;
      return {
        x: elm.scrollLeft,
        y: elm.scrollTop,
        w: Math.max(elm.scrollWidth, elm.clientWidth),
        h: Math.max(elm.scrollHeight, elm.clientHeight),
      };
    };

    const saveScrollState = (scrollState?: ScrollState) => {
      const state: ScrollHistoryState = history.state || {};
      state._qRouterScroll = scrollState || currentScrollState();
      history.replaceState(state, '');
    };

    // After a missed history move the entry holds its own scroll, not this document's.
    if (renderedPath === currentPath) {
      saveScrollState();
    }

    window._qRouterInitPopstate = () => {
      if (window._qRouterSPA) {
        return;
      }

      // Disable scroll handler eagerly to prevent overwriting history.state.
      window._qRouterScrollEnabled = false;
      clearTimeout(window._qRouterScrollDebounce);

      if (hasPathChanged(location.pathname + location.search)) {
        if (window._qRouterInitNavigate) {
          window._qRouterInitNavigate(location.href, { type: 'popstate' });
        } else {
          dispatchRouterPopstate(document, location.href);
        }
      } else {
        if (history.scrollRestoration === 'manual') {
          const scrollState = (history.state as ScrollHistoryState)?._qRouterScroll;
          checkAndScroll(scrollState);
          window._qRouterScrollEnabled = true;
        }
      }
    };

    if (!window._qRouterHistoryPatch) {
      window._qRouterHistoryPatch = true;
      const pushState = history.pushState;
      const replaceState = history.replaceState;

      const prepareState = (state: any) => {
        if (state === null || typeof state === 'undefined') {
          state = {};
        } else if (state?.constructor !== Object) {
          state = { _data: state };

          if (isDev) {
            console.warn(
              'In a Qwik SPA context, `history.state` is used to store scroll state. ' +
                'Direct calls to `pushState()` and `replaceState()` must supply an actual Object type. ' +
                'We need to be able to automatically attach the scroll state to your state object. ' +
                'A new state object has been created, your data has been moved to: `history.state._data`'
            );
          }
        }

        state._qRouterScroll = state._qRouterScroll || currentScrollState();
        return state;
      };

      history.pushState = (state, title, url) => {
        state = prepareState(state);
        const result = pushState.call(history, state, title, url);
        // Keep the init tracker in sync with the router's own history moves.
        hasPathChanged(location.pathname + location.search);
        return result;
      };

      history.replaceState = (state, title, url) => {
        state = prepareState(state);
        const result = replaceState.call(history, state, title, url);
        hasPathChanged(location.pathname + location.search);
        return result;
      };
    }

    // We need this handler in init because Firefox destroys states w/ anchor tags.
    window._qRouterInitAnchors = (event: MouseEvent) => {
      if (window._qRouterSPA || event.defaultPrevented || !isPlainPrimaryClick(event)) {
        return;
      }

      const target = (event.target as HTMLElement).closest('a[href]');

      if (target && !target.hasAttribute('preventdefault:click')) {
        const href = target.getAttribute('href')!;
        const prev = new URL(location.href);
        const dest = new URL(href, prev);
        const sameOrigin = dest.origin === prev.origin;
        const samePath = dest.pathname + dest.search === prev.pathname + prev.search;
        // Patch only same-page anchors.
        if (sameOrigin && samePath) {
          event.preventDefault();

          // Check href because empty hashes don't register.
          if (dest.href !== prev.href) {
            history.pushState(null, '', dest);
          }

          if (!dest.hash) {
            if (dest.href.endsWith('#')) {
              window.scrollTo(0, 0);
            } else {
              // Simulate same-page (no hash) anchor reload.
              // history.scrollRestoration = 'manual' makes these not scroll.
              window._qRouterScrollEnabled = false;
              clearTimeout(window._qRouterScrollDebounce);
              saveScrollState({ ...currentScrollState(), x: 0, y: 0 });
              location.reload();
            }
          } else {
            const elmId = dest.hash.slice(1);
            const elm = document.getElementById(elmId);
            if (elm) {
              elm.scrollIntoView();
            }
          }
        }
      }
    };

    window._qRouterInitVisibility = () => {
      if (
        !window._qRouterSPA &&
        window._qRouterScrollEnabled &&
        document.visibilityState === 'hidden'
      ) {
        saveScrollState();
      }
    };

    window._qRouterInitScroll = () => {
      if (window._qRouterSPA || !window._qRouterScrollEnabled) {
        return;
      }

      clearTimeout(window._qRouterScrollDebounce);
      window._qRouterScrollDebounce = setTimeout(() => {
        saveScrollState();
        // Needed for e2e debounceDetector.
        window._qRouterScrollDebounce = undefined;
      }, 200);
    };

    window._qRouterScrollEnabled = true;

    window.addEventListener('popstate', window._qRouterInitPopstate!);
    // A history move before this script loaded had no listener, so follow it now.
    if (renderedPath !== currentPath) {
      window._qRouterInitPopstate();
    }
    window.addEventListener('scroll', window._qRouterInitScroll!, { passive: true });
    document.addEventListener('click', window._qRouterInitAnchors!);

    if (!(window as any).navigation) {
      document.addEventListener('visibilitychange', window._qRouterInitVisibility!, {
        passive: true,
      });
    }
  }
});
