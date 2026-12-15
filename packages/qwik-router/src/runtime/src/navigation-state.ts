import { isBrowser, type QRL } from '@qwik.dev/core';
import type { Navigation } from './qwik-router-component';
import type { PreventNavigateCallback } from './types';
import type { ViewTransition } from './view-transition';

/** Passed to the router's navigate function to run the action set on the action context. */
export const RUN_PENDING_ACTION = Symbol();

/** Passed to the router's navigate function to re-resolve the document head. */
export const REFRESH_HEAD = Symbol();

export const pendingTarget = <T>(nav?: { phase: Navigation['phase']; target: T }) =>
  nav?.phase === 'settling' ? undefined : nav?.target;

// Gets populated by registerPreventNav on the client
export const preventNav: {
  $cbs$?: Set<QRL<PreventNavigateCallback>> | undefined;
  $handler$?: (event: BeforeUnloadEvent) => void;
  $onChange$?: () => void;
} = {};

// We need to use an object so we can write into it from qrls.
export const internalState: {
  navCount: number;
  currentTransition?: ViewTransition;
} = { navCount: 0 };

export const registerPreventNav = (fn$: QRL<PreventNavigateCallback>) => {
  if (!isBrowser) {
    return;
  }
  preventNav.$handler$ ||= (event: BeforeUnloadEvent) => {
    if (!preventNav.$cbs$) {
      return;
    }
    const prevents = [...preventNav.$cbs$.values()].map((cb) =>
      cb.resolved ? cb.resolved() : cb()
    );
    // this catches both true and Promise<any>
    // we assume a Promise means to prevent the navigation
    if (prevents.some(Boolean)) {
      event.preventDefault();
      // legacy support
      event.returnValue = true;
    }
  };

  const callbacks = (preventNav.$cbs$ ||= new Set());
  if (!callbacks.has(fn$)) {
    callbacks.add(fn$);
    preventNav.$onChange$?.();
  }
  // we need the QRLs to be synchronous if possible, for the beforeunload event
  fn$.resolve();
  window.addEventListener('beforeunload', preventNav.$handler$);

  return () => {
    if (preventNav.$cbs$?.delete(fn$)) {
      preventNav.$onChange$?.();
      if (!preventNav.$cbs$.size) {
        preventNav.$cbs$ = undefined;
        // unregister the event listener if no more callbacks, to make older Firefox happy
        window.removeEventListener('beforeunload', preventNav.$handler$!);
      }
    }
  };
};
