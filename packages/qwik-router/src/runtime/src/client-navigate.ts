import { isBrowser } from '@qwik.dev/core';
import { _requestPreload as preload } from '@qwik.dev/core/internal';
import { getRouteGraphKey } from '../../utils/pathname';
import type { NavigationType, ScrollState } from './types';
import { isSamePath, toPath } from './utils';

export const clientNavigate = (
  win: Window,
  navType: NavigationType,
  fromURL: URL,
  toURL: URL,
  replaceState = false
) => {
  if (navType !== 'popstate') {
    const samePath = isSamePath(fromURL, toURL);
    const sameHash = fromURL.hash === toURL.hash;

    // TODO Refactor, some of this is redundant now.

    if (!samePath || !sameHash) {
      const newState = {
        _qRouterScroll: newScrollState(),
      };

      if (replaceState) {
        win.history.replaceState(newState, '', toPath(toURL));
      } else {
        // push to history for path or hash changes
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

/** Adds the bundle graph keys of a linked route and its new layouts, which SSR lists. */
export const recordRouteGraph = (
  graphKeys: Set<string>,
  routeName: string,
  newLayoutKeys: string[] = []
) => {
  for (const layoutKey of newLayoutKeys) {
    graphKeys.add(layoutKey);
  }
  graphKeys.add(getRouteGraphKey(routeName));
};

/** Fetches the bundle graph of a route and its new layouts, without preloading any bundle. */
export const discoverRouteGraph = (routeName: string, newLayoutKeys: string[] = []) => {
  if (isBrowser) {
    preload([...newLayoutKeys, getRouteGraphKey(routeName)], 0);
  }
};

export const preloadRouteBundles = (
  routeName: string,
  priority: number = 0.8,
  newLayoutKeys: string[] = []
) => {
  if (isBrowser) {
    preload([...newLayoutKeys, getRouteGraphKey(routeName)], priority, true);
  }
};
