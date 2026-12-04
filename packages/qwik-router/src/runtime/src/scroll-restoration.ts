import type { NavigationType, ScrollState } from './types';
import { isSamePath } from './utils';

export function callRestoreScrollOnDocument() {
  if ((document as any).__q_scroll_restore__) {
    (document as any).__q_scroll_restore__();
    (document as any).__q_scroll_restore__ = undefined;
  }
}

export const restoreScroll = (
  type: NavigationType,
  toUrl: URL,
  fromUrl: URL,
  scroller: Element,
  scrollState?: ScrollState
) => {
  if (type === 'popstate' && scrollState) {
    scroller.scrollTo(scrollState.x, scrollState.y);
  } else if (type === 'link' || type === 'form') {
    if (!hashScroll(toUrl, fromUrl)) {
      scroller.scrollTo(0, 0);
    }
  }
};

const hashScroll = (toUrl: URL, fromUrl: URL) => {
  const elmId = toUrl.hash.slice(1);
  // Firefox complains about empty ids.
  let elm = elmId && document.getElementById(elmId);
  if (!elm && elmId) {
    try {
      elm = document.getElementById(decodeURIComponent(elmId));
    } catch {
      // Malformed percent escapes may not identify an element.
    }
  }

  if (elm) {
    elm.scrollIntoView();
    return true;
  } else if (!elm && toUrl.hash && isSamePath(toUrl, fromUrl)) {
    // Non-existent (but non-empty) hashes will not scroll in browsers.
    // However, cross-page non-existent hashes will scroll to top.
    return true;
  }

  return false;
};

export const currentScrollState = (elm: Element): ScrollState => {
  return {
    x: elm.scrollLeft,
    y: elm.scrollTop,
    w: Math.max(elm.scrollWidth, elm.clientWidth),
    h: Math.max(elm.scrollHeight, elm.clientHeight),
  };
};

export const getScrollHistory = () => {
  const state = history.state as ScrollHistoryState;
  return state?._qRouterScroll;
};

export const saveScrollHistory = (scrollState: ScrollState) => {
  const state: ScrollHistoryState = history.state || {};
  state._qRouterScroll = scrollState;
  history.replaceState(state, '');
};

export interface ScrollHistoryState {
  /** @deprecated Use "_qRouterScroll" instead. Will be removed in V3 */
  _qCityScroll?: ScrollState;
  _qRouterScroll?: ScrollState;
}
