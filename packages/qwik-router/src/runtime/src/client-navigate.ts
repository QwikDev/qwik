import { isBrowser } from '@qwik.dev/core';
import { _requestPreload as preload } from '@qwik.dev/core/internal';
import { ensureSlash } from '../../utils/pathname';
import type { NavigationType, ScrollState } from './types';
import { toPath } from './utils';

export const clientNavigate = (
  win: Window,
  navType: NavigationType,
  fromURL: URL,
  toURL: URL,
  replaceState = false
) => {
  if (navType !== 'popstate') {
    const samePath = fromURL.pathname === toURL.pathname && fromURL.search === toURL.search;
    const sameHash =
      fromURL.hash === toURL.hash && fromURL.href.endsWith('#') === toURL.href.endsWith('#');

    // TODO Refactor, some of this is redundant now.

    if (!samePath || !sameHash) {
      const newState = {
        _qRouterScroll: newScrollState(),
      };

      if (samePath) {
        if (replaceState) {
          win.location.replace(toURL.hash || '#');
        } else {
          win.location.assign(toURL.hash || '#');
        }
        // Native fragment navigation creates an entry without router scroll state.
        win.history.replaceState(newState, '', toURL.href);
      } else if (replaceState) {
        win.history.replaceState(newState, '', toPath(toURL));
      } else {
        // push to history for path changes
        win.history.pushState(newState, '', toPath(toURL));
      }
    }
  }
};

export const newScrollState = (): ScrollState => {
  return {
    x: 0,
    y: 0,
    w: 0,
    h: 0,
  };
};

export const preloadRouteBundles = (
  routeName: string,
  priority: number = 0.8,
  newLayoutKeys: string[] = []
) => {
  if (isBrowser) {
    routeName = ensureSlash(routeName);
    routeName = routeName.length > 1 && routeName.startsWith('/') ? routeName.slice(1) : routeName;
    preload([...newLayoutKeys, routeName], priority, true);
  }
};
