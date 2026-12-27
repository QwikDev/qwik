/**
 * Qwik Router Component
 *
 * This file contains the main Qwik Router component, which initializes the router and provides the
 * necessary context for it to work. It also contains the logic for handling navigation, including
 * updating the URL, managing scroll restoration, and resolving document head changes.
 *
 * Note: This component is designed to work both on the server and the client. During server-side
 * rendering (SSR), it initializes the router state based on the URL and route data provided by the
 * server environment. On the client, it handles navigation events and updates the router state
 * accordingly.
 *
 * SSR is _required_ for the initial load.
 *
 * The flow of navigation is as follows:
 *
 * 1. During SSR, the server environment parses the initial URL and collects the route data.
 * 2. It runs the middleware hooks (`onRequest`, `onGet`, `onPost`, etc.), and responds to q-loader,
 *    action$ and server$ requests.
 * 3. If SSR is deemed appropriate, the route data is provided via `useServerData` and this component
 *    uses it to initialize the router contexts, register Tasks, and render the Slot. This component
 *    will never render again.
 * 4. Then, slotted components like `<DocumentHeadTags />` and `<RouterOutlet />` can consume the route
 *    data to render the page.
 * 5. On the client, when a navigation event occurs, this calls `goto()`, which updates the URL in the
 *    same tick, loads the route data and adjusts the router context.
 * 6. The changed contexts trigger the slotted components to re-render with the new route data.
 *
 * Since the head data can depend on route loaders and they get their data asynchronously and can
 * update without navigation, the head is resolved in a separate Task that tracks the relevant
 * signals.
 */
import { ensureSlash } from '../../utils/pathname';
import {
  $,
  component$,
  createComputed$,
  getLocale,
  isBrowser,
  isDev,
  isServer,
  noSerialize,
  Slot,
  useConstant,
  useContextProvider,
  useServerData,
  useSignal,
  useStore,
  useTask$,
  untrack,
  type QRL,
} from '@qwik.dev/core';
import {
  _getContextContainer,
  _getDomContainer,
  _loadReaders,
  _openView,
  _waitOn,
  _waitUntilRendered,
  unwrapStore,
  type _ComputedSignalInternal,
  type _PendingView,
  type _SignalInternal,
  type ClientContainer,
  type ValueOrPromise,
} from '@qwik.dev/core/internal';
import { clientNavigate } from './client-navigate';
import { Q_ROUTE } from './constants';
import { fetchRouteData, prefetchRoute } from './prefetch-route';
import {
  ContentContext,
  ContentInternalContext,
  DocumentHeadContext,
  HttpStatusContext,
  RouteActionContext,
  RouteActionRunnerContext,
  RouteLoaderCtxContext,
  RouteLocationContext,
  RouteNavigateContext,
  RouteStateContext,
} from './contexts';
import { createDocumentHead, resolveHead } from './head';
import { refreshLinkPrefetchObserver } from './link-prefetch';
import { getRouterConfig } from './router-config';
import {
  internalState,
  pendingTarget,
  preventNav,
  REFRESH_HEAD,
  RUN_PENDING_ACTION,
} from './navigation-state';
import { loadRoute } from './routing';
import {
  callRestoreScrollOnDocument,
  currentScrollState,
  getScrollHistory,
  restoreScroll,
  saveScrollHistory,
} from './scroll-restoration';
import spaInit, { getHistoryIndex, isPlainPrimaryClick, patchHistory } from './spa-init';
import {
  commitPageLoaders,
  finalizePageLoaders,
  InvalidLoaderResponse,
  prepareRouteLoaders,
  refreshPageLoaders,
  type LoaderPage,
  type ClientRouteLoaderCtx,
  type RouteLoaderState,
  ensureRouteLoaderSignals,
  resumeLoaderPage,
  isImmutableLoader,
  setLoaderSignalValue,
  wrapWithAbort,
} from './route-loaders';
import type {
  Action,
  ActionInternal,
  ContentModule,
  ContentState,
  ContentStateInternal,
  DocumentHeadValue,
  Editable,
  EndpointResponse,
  HttpStatus,
  LoadedRoute,
  Loader,
  LoaderInternal,
  MutableRouteLocation,
  PageModule,
  ResolvedDocumentHead,
  RouteActionResolver,
  RouteActionValue,
  RouteNavigate,
  RouteStateInternal,
  ScrollState,
} from './types';
import { submitAction } from './use-endpoint';
import { useQwikRouterEnv } from './use-functions';
import { isPromise, isSameOrigin, isSamePath, toPath, toSafeRedirectUrl, toUrl } from './utils';
import {
  shouldStartViewTransition,
  startViewTransition,
  type ViewTransition,
} from './view-transition';

const LEFT_PAGE_PRIORITY = 0.6;

declare const window: ClientSPAWindow;

/**
 * @deprecated Use `QWIK_ROUTER_SCROLLER` instead (will be removed in V3)
 * @public
 */
export const QWIK_CITY_SCROLLER = '_qCityScroller';

/** @public */
export const QWIK_ROUTER_SCROLLER = '_qRouterScroller';

/** @public */
export interface QwikRouterProps {
  /**
   * Enable the ViewTransition API on SPA navigation. Opt-in: set to `true` to enable.
   *
   * Default: `false`
   *
   * @see https://github.com/WICG/view-transitions/blob/main/explainer.md
   * @see https://developer.mozilla.org/en-US/docs/Web/API/View_Transitions_API
   * @see https://caniuse.com/mdn_api_viewtransition
   */
  viewTransition?: boolean;
}

/**
 * @deprecated Use `QwikRouterProps` instead. Will be removed in v3.
 * @public
 */
export type QwikCityProps = QwikRouterProps;

type Navigate = (
  path?: string | number | URL,
  options?: Parameters<RouteNavigate>[1]
) => Promise<void>;

type NavigationPreparation = {
  prepared: Promise<void>;
  resolvePrepared: (value: void | PromiseLike<void>) => void;
};

export type Navigation = NavigationPreparation & {
  phase: 'preparing' | 'loading' | 'redirecting' | 'settling';
  target: {
    controller: AbortController;
    route: RouteStateInternal;
  };
  navCount: number;
  layoutCode?: Promise<unknown>;
  finished: Promise<void>;
  resolveFinished: () => void;
};

type PageResponse = Pick<EndpointResponse, 'status' | 'statusMessage' | 'action' | 'actionResult'>;

type Page = LoaderPage & {
  rewrittenTo?: string;
  prevUrl?: URL;
  route?: LoadedRoute;
  response?: PageResponse;
  historyIndex?: number;
};

type RouterState = {
  /** The visible page. */
  current: Page;
  /** Renders until it can replace the visible page, also when a newer navigation is pending. */
  next?: { page: Page; nav: Navigation; view: _PendingView; closed: Promise<void> };
  loaderSignals: RouteLoaderState;
  pending?: Navigation;
  /** Unlike `pending`, stays set after a failure, while history still steps back. */
  lastNavigation?: Navigation;
  guard?: { controller: AbortController; preparation?: NavigationPreparation; popstate: boolean };
};

type LoadedPage = Page & { route: LoadedRoute };

const loadModules = (pathname: string, signal: AbortSignal) =>
  wrapWithAbort(
    getRouterConfig().then(({ routes, cacheModules }) => {
      signal.throwIfAborted();
      return loadRoute(routes, cacheModules, pathname);
    }),
    signal
  );

const getRouterContainer = () => _getDomContainer(document.documentElement);

const checkGuards = (url: URL | number, signal: AbortSignal) =>
  wrapWithAbort(Promise.all([...(preventNav.$cbs$ ?? [])].map((cb) => cb(url))), signal);

const getServerHttpStatus = (
  notFound: boolean | undefined,
  response: EndpointResponse
): HttpStatus | undefined => {
  if (notFound) {
    return { status: 404, message: 'Not Found' };
  }
  const message = response.statusMessage ?? 'OK';
  return response.status === 200 && message === 'OK'
    ? undefined
    : { status: response.status, message };
};

/** Resolves once the loaders still fetching have settled and the renders they trigger have flushed. */
const whenRouteLoadersSettled = async (
  loaderSignals: RouteLoaderState,
  container: ClientContainer
): Promise<void> => {
  const pending: Promise<void>[] = [];
  for (const signal of loaderSignals.values()) {
    if ((signal as _ComputedSignalInternal<unknown>).untrackedPending) {
      // A failed loader shows its error state; the navigation itself is still over.
      pending.push(signal.promise().catch(() => {}));
    }
  }
  if (pending.length === 0) {
    return;
  }
  await Promise.all(pending);
  await _waitUntilRendered(container);
};

const whenReady = async <T,>(read: () => T): Promise<T> => {
  for (;;) {
    try {
      return untrack(read);
    } catch (error) {
      if (!isPromise(error)) {
        throw error;
      }
      await error.catch(() => {});
    }
  }
};

const getScroller = () => {
  let scroller = document.getElementById(QWIK_ROUTER_SCROLLER);
  if (!scroller) {
    scroller = document.getElementById(QWIK_CITY_SCROLLER);
    if (scroller && isDev) {
      console.warn(
        `Please update your scroller ID to "${QWIK_ROUTER_SCROLLER}" as "${QWIK_CITY_SCROLLER}" is deprecated and will be removed in V3`
      );
    }
  }
  return scroller ?? document.documentElement;
};

/**
 * @public
 * This hook initializes Qwik Router, providing the necessary context for it to work.
 *
 * This hook should be used once, at the root of your application.
 */
export const useQwikRouter = (props?: QwikRouterProps) => {
  if (!isServer) {
    throw new Error(
      'useQwikRouter can only run during SSR on the server. If you are seeing this, it means you are re-rendering the root of your application. Fix that or use the <QwikRouterProvider> component around the root of your application.'
    );
  }
  const env = useQwikRouterEnv();
  if (!env?.params) {
    throw new Error(
      `Missing Qwik Router Env Data for help visit https://github.com/QwikDev/qwik/issues/6237`
    );
  }

  const urlEnv = useServerData<string>('url');
  if (!urlEnv) {
    throw new Error(`Missing Qwik URL Env Data`);
  }
  const serverHead = useServerData<DocumentHeadValue>('documentHead');
  const manifestHash =
    useServerData<Record<string, string>>('containerAttributes')?.['q:manifest-hash'];
  const locale = getLocale('');
  const viewTransition = props?.viewTransition;

  const url = new URL(urlEnv);
  const routeLocation = useStore<MutableRouteLocation>(
    {
      url,
      params: env.params,
      isNavigating: false,
      prevUrl: undefined,
    },
    { deep: false }
  );
  const state: { router?: RouterState } = {};
  const serverRewrite = env.ev.url.pathname !== url.pathname ? env.ev.url.pathname : undefined;
  // Rewritten loaders must go through the public URL again.
  const routeLoaderCtx: ClientRouteLoaderCtx = serverRewrite
    ? { loaderPaths: {} }
    : env.routeLoaderCtx;
  routeLoaderCtx.manifestHash = manifestHash;
  if (!serverRewrite) {
    Object.assign(routeLoaderCtx.loaderPaths, env.loadedRoute.$loaderPaths$);
  }
  // Inject middleware values without fetching.
  const loaderSignals: RouteLoaderState = new Map();
  const contentModulesForInit = env.loadedRoute.$mods$ as ContentModule[];
  const loaders = ensureRouteLoaderSignals(
    contentModulesForInit,
    loaderSignals,
    routeLoaderCtx,
    env.ev
  );
  for (const loader of loaders) {
    if (loader.__id in env.loaderValues) {
      const value = env.loaderValues[loader.__id];
      setLoaderSignalValue(loaderSignals.get(loader.__id)!, value);
    }
  }

  const documentHead = useStore<Editable<ResolvedDocumentHead>>(
    () => createDocumentHead(serverHead, manifestHash),
    { deep: false }
  );
  const pageModule = contentModulesForInit[contentModulesForInit.length - 1] as PageModule;
  const content = useStore<Editable<ContentState>>({
    headings: pageModule.headings,
    menu: env.loadedRoute.$menu$,
  });

  const contentInternal = useSignal<ContentStateInternal>(
    noSerialize(contentModulesForInit)
  ) as _SignalInternal<ContentStateInternal>;

  const httpStatus = useSignal(getServerHttpStatus(env.loadedRoute.$notFound$, env.response));

  const currentActionId = env.response.action;
  const currentAction = currentActionId ? env.response.actionResult : undefined;
  const actionState = useSignal<RouteActionValue>(
    currentActionId
      ? {
          id: currentActionId,
          data: env.response.formData,
          output: {
            result: currentAction,
            status: env.response.status,
          },
        }
      : undefined
  );
  const serverResponse: PageResponse | undefined =
    currentActionId || env.response.status !== 200 || env.response.statusMessage
      ? {
          action: currentActionId,
          actionResult: currentAction,
          status: env.response.status,
          statusMessage: env.response.statusMessage,
        }
      : undefined;

  _waitOn(
    whenReady(() => {
      for (const loader of loaders) {
        if (isImmutableLoader(loader.__id)) {
          continue;
        }
        const signal = loaderSignals.get(loader.__id)!;
        if (loader.__blocking) {
          (signal as _ComputedSignalInternal<unknown>).untrackedPending;
        } else {
          // A non-blocking loader starts here, and the render does not wait for it.
          signal.promise().catch(() => {});
        }
      }
    })
      .then(() =>
        whenReady(() =>
          resolveHead(
            serverResponse,
            loaderSignals,
            routeLocation,
            contentModulesForInit,
            locale,
            serverHead
          )
        )
      )
      .then((head) => Object.assign(documentHead, head))
  );

  /**
   * This is the `nav()` function that `useNavigation()` returns. It is also used internally for SPA
   * navigations and is provided in context for use in loaders and actions.
   *
   * Note: when goto is called, the address bar change must happen in the same tick for Safari to
   * treat it as a user-initiated navigation and allow scroll restoration to work. For this reason,
   * make sure to change the address bar before awaiting anything.
   */
  const goto: RouteNavigate = $((path, opt) => {
    if (!state.router) {
      // SSG may have used a different origin.
      const popstate = typeof opt === 'object' && opt.type === 'popstate';
      const url = isBrowser && !popstate ? new URL(location.href) : routeLocation.url;
      state.router = {
        loaderSignals,
        current: Object.assign(resumeLoaderPage(routeLoaderCtx, url), {
          rewrittenTo: serverRewrite,
          response: serverResponse,
          historyIndex: isBrowser
            ? popstate
              ? window._qRouterIndex
              : getHistoryIndex()
            : undefined,
        }),
      };
      if (url.href !== routeLocation.url.href) {
        routeLocation.url = url;
      }
    }
    const router = state.router;

    /** The page that the address bar belongs to. */
    const latestPage = () => router.next?.page ?? router.current;

    /** How the address bar got an entry for a page that is not visible yet. */
    const unseenEntry = (nav?: Navigation) =>
      pendingTarget(nav)?.route.historyEntry ??
      (router.next?.nav.target.route.historyEntry && 'replaced');

    const startNavigation: Navigate = async (path, opt) => {
      if ((path as unknown) === REFRESH_HEAD) {
        // Shared loader signals still belong to the visible page.
        if (router.next) {
          await router.next.closed;
        }
        return updateHead();
      }
      if ((path as unknown) === RUN_PENDING_ACTION) {
        // The form belongs to the visible page.
        router.next?.view.cancel();
        const action = untrack(actionState);
        return action && runAction(router.current, action);
      }
      return prepareNavigation(path, opt).finished;
    };

    const prepareNavigation = (path: Parameters<Navigate>[0], opt: Parameters<Navigate>[1]) => {
      let resolvePrepared!: NavigationPreparation['resolvePrepared'];
      let rejectPrepared!: (reason: unknown) => void;
      const prepared = new Promise<void>((resolve, reject) => {
        resolvePrepared = resolve;
        rejectPrepared = reject;
      });
      // Most navigations have no preparation listeners.
      prepared.catch(() => {});
      const preparation = { prepared, resolvePrepared };
      const finished = beginNavigation(path, opt, preparation);
      finished.catch(rejectPrepared);
      return { prepared, finished };
    };

    const cancelGuard = (replacement?: Promise<void>) => {
      const guard = router.guard;
      if (guard) {
        router.guard = undefined;
        guard.controller.abort();
        guard.preparation?.resolvePrepared(replacement);
      }
    };

    const beginNavigation = async (
      path: Parameters<Navigate>[0],
      opt: Parameters<Navigate>[1],
      preparation: NavigationPreparation
    ): Promise<void> => {
      const {
        type = 'link',
        forceReload = path === undefined, // Hack for nav() because this API is already set.
        replaceState = false,
        scroll = true,
      } = typeof opt === 'object' ? opt : { forceReload: opt };
      const popstate = type === 'popstate';
      const active = router.pending;
      const target =
        active && active.phase !== 'preparing' && active.phase !== 'settling'
          ? active.target.route
          : undefined;
      const current = latestPage();
      const lastDest = target?.dest ?? current.url;
      const dest =
        path === undefined
          ? lastDest
          : typeof path === 'number'
            ? path
            : toUrl(path, routeLocation.url);

      // A history step only takes over if popstate fires.
      if (typeof dest === 'number' && router.guard) {
        const guard = router.guard;
        const { signal } = guard.controller;
        const prevents = await checkGuards(dest, signal).catch((error) => {
          if (!signal.aborted) {
            throw error;
          }
        });
        if (isBrowser && router.guard === guard && prevents && !prevents.some(Boolean)) {
          history.go(dest);
        }
        return;
      }

      const samePage =
        !forceReload &&
        typeof dest !== 'number' &&
        isSameOrigin(dest, lastDest) &&
        isSamePath(dest, lastDest);
      const stay =
        samePage && (active?.phase !== 'preparing' || active.target.route.dest.href === dest.href);
      const changed = stay && dest.href !== lastDest.href;
      // Restoring a failed entry must not cancel a newer link.
      const keepsGuard =
        stay &&
        (active?.phase === 'redirecting' ||
          (!changed && (popstate ? !router.guard?.popstate : active)));
      if (!keepsGuard) {
        cancelGuard(preparation.prepared);
      }

      if (stay) {
        if (isBrowser && (!active || changed)) {
          const entry = unseenEntry(active);
          if (type === 'link' && dest.href !== location.href) {
            history[entry ? 'replaceState' : 'pushState'](null, '', dest);
          }
          (target ?? current).historyIndex = getHistoryIndex();
          restoreScroll(type, dest, new URL(location.href), getScroller(), getScrollHistory());
          if (popstate) {
            window._qRouterScrollEnabled = true;
          }
        }

        if (changed) {
          if (target) {
            target.dest = dest;
          }
          if (isSamePath(lastDest, current.url)) {
            current.url = dest;
            const updateLocation = () => {
              if (router.current === current) {
                routeLocation.url = current.url;
                updateHead();
              }
            };
            router.next ? router.next.closed.then(updateLocation) : updateLocation();
          }
        }

        preparation.resolvePrepared(active?.prepared);
        return active?.finished;
      }

      let url = dest;
      let pending: Navigation | undefined;
      let needsGuard = !samePage;
      for (let redirects = 0; ; redirects++) {
        const controller = new AbortController();
        const signal = controller.signal;
        if (preventNav.$cbs$ && needsGuard) {
          // A redirect shares its navigation's preparation.
          const guard = { controller, preparation: pending ? undefined : preparation, popstate };
          router.guard = guard;
          const interrupt = () => controller.abort();
          preventNav.$onChange$ = interrupt;
          window.addEventListener('beforeunload', interrupt);
          let prevents;
          let guardError: Error | undefined;
          try {
            prevents = await checkGuards(url, signal);
          } catch (error) {
            if (!signal.aborted) {
              guardError = error as Error;
            }
          } finally {
            window.removeEventListener('beforeunload', interrupt);
            if (preventNav.$onChange$ === interrupt) {
              preventNav.$onChange$ = undefined;
            }
          }
          if (router.guard !== guard) {
            return pending?.finished;
          }
          router.guard = undefined;
          if (signal.aborted || !prevents || prevents.some(Boolean)) {
            if (router.pending?.phase === 'redirecting') {
              noAnswer(router.pending, guardError);
            } else if (popstate) {
              if (guardError) {
                routeLocation.error = guardError;
              }
              // The earlier navigation may have failed while Back waited.
              const route = pendingTarget(router.pending)?.route;
              const page = latestPage();
              restoreHistory(route?.dest ?? page.url, route?.historyIndex ?? page.historyIndex);
            }
            if (!prevents && !signal.aborted && !pending && !popstate) {
              throw guardError;
            }
            return preparation.resolvePrepared(router.pending?.prepared);
          }
        }

        if (typeof url === 'number') {
          if (isBrowser) {
            history.go(url);
          }
          return;
        }
        if (!isSameOrigin(url, lastDest)) {
          if (isBrowser) {
            if (replaceState || popstate || unseenEntry(router.pending)) {
              location.replace(url.href);
            } else {
              location.href = url.href;
            }
          }
          return;
        }

        const from = pending?.target.route;
        const route: RouteStateInternal = from
          ? {
              ...from,
              dest: url,
              forceReload: false,
              // A form has no history entry yet, so its redirect must not take the visible page's.
              replaceState:
                from.replaceState || popstate || isSamePath(from.dest, latestPage().url),
            }
          : { type, dest: url, forceReload, replaceState, scroll };
        const target = { route, controller };
        if (pending) {
          pending.target = target;
        } else {
          const navCount = ++internalState.navCount;
          internalState.currentTransition?.skipTransition();

          let resolveFinished!: Navigation['resolveFinished'];
          const finished = new Promise<void>((resolve) => {
            resolveFinished = resolve;
          });
          pending = {
            ...preparation,
            phase: 'preparing',
            target,
            navCount,
            finished,
            resolveFinished,
          };
        }
        const next = await preparePageNavigation(pending);
        if (!next || signal.aborted) {
          return pending.finished;
        }
        if (redirects >= 20) {
          return noAnswer(pending, new Error('Too many redirects'));
        }
        pending.phase = 'redirecting';
        controller.abort();
        // A newer click is already asking for permission.
        if (router.guard) {
          return pending.finished;
        }
        needsGuard = !isSameOrigin(url, next) || !isSamePath(url, next);
        url = next;
      }
    };

    const preparePageNavigation = async (pending: Navigation) => {
      const { route, controller } = pending.target;
      const prevUrl = router.current.url;
      const { type, dest, forceReload, replaceState } = route;
      const previous = router.pending;
      if (previous !== pending) {
        previous?.resolvePrepared(pending.prepared);
        pendingTarget(previous)?.controller.abort();
        router.lastNavigation?.resolveFinished();
        router.pending = router.lastNavigation = pending;
      }
      // Asked before the first await, so the request leaves with the route's first chunks.
      const requests = isBrowser
        ? fetchRouteData(dest, manifestHash, controller.signal)
        : undefined;
      if (isBrowser && previous !== pending && type === 'link' && !forceReload) {
        // WebKit needs the first history change during the user gesture.
        const entry = unseenEntry(previous);
        window._qRouterScrollEnabled = false;
        clearTimeout(window._qRouterScrollDebounce);
        saveScrollHistory(currentScrollState(getScroller()));
        route.historyEntry = entry ?? (replaceState ? 'replaced' : 'pushed');
        clientNavigate(window, type, new URL(location.href), dest, !!entry || replaceState);
      }
      route.historyIndex = isBrowser ? getHistoryIndex() : undefined;

      const wasNavigating = routeLocation.isNavigating;
      routeLocation.isNavigating = true;
      const container = isBrowser ? _getContextContainer() : undefined;
      if (container && !wasNavigating) {
        // An interrupted render may itself be waiting for this navigation.
        await _waitUntilRendered(container);
        if (controller.signal.aborted) {
          return;
        }
      }

      pending.phase = 'loading';
      if (isBrowser) {
        // Prefetch bundles; loader signals fetch navigation data below.
        prefetchRoute(dest, false, 1, manifestHash, true, prevUrl);
        if (!isSamePath(dest, prevUrl)) {
          prefetchRoute(prevUrl, false, LEFT_PAGE_PRIORITY, manifestHash, true, dest);
          // The layouts that stay show the new location too.
          pending.layoutCode = _loadReaders(routeLocation, documentHead);
        }
      }

      return loadNavigation(
        pending,
        (container as ClientContainer | undefined) ?? getRouterContainer(),
        requests
      );
    };

    const endNavigation = (pending: Navigation, error?: Error) => {
      window._qRouterScrollEnabled = true;
      routeLocation.error = error;
      pendingTarget(pending)?.controller.abort();
      // An earlier page can still be rendering.
      router.pending = router.next?.nav;
      routeLocation.isNavigating = !!router.pending;
      pending.resolvePrepared();
    };

    const noAnswer = (pending: Navigation, error?: Error) => {
      if (router.pending !== pending) {
        return;
      }
      const { route } = pending.target;
      if (router.guard && !router.guard.preparation) {
        cancelGuard();
      }
      const { url: dest, historyIndex } = latestPage();
      let goesBack = false;
      if (
        route.type === 'popstate' ||
        pending.phase === 'redirecting' ||
        pending.phase === 'settling'
      ) {
        // A newer history traversal may have displaced the redirect.
        goesBack = restoreHistory(dest, historyIndex);
      } else if (route.historyEntry && route.historyIndex === getHistoryIndex()) {
        if (route.historyEntry === 'pushed' && historyIndex === undefined) {
          history.back();
          goesBack = true;
        } else {
          // The entry of a page that never showed can lie in between.
          goesBack = restoreHistory(dest, historyIndex);
        }
      }
      endNavigation(pending, error);
      if (goesBack) {
        // The step back is async and would undo a navigation started before it ends.
        window.addEventListener('popstate', () => pending.resolveFinished(), { once: true });
      } else {
        pending.resolveFinished();
      }
    };

    const startLoaders = async (
      loaders: LoaderInternal[],
      updates?: LoaderPage['loaderUpdates']
    ) => {
      const blocking: Promise<void>[] = [];
      await whenReady(() => {
        for (const loader of loaders) {
          const id = loader.__id;
          if (loader.__blocking || !isImmutableLoader(id)) {
            const signal = router.loaderSignals.get(id) as _ComputedSignalInternal<unknown>;
            const view = updates?.get(id)?.view;
            const start = () => {
              if (signal.untrackedPending && loader.__blocking) {
                blocking.push(signal.promise());
              }
            };
            if (!view) {
              start();
            } else if (router.next?.view === view) {
              view.run(start);
            }
          }
        }
      });
      await Promise.all(blocking);
    };

    const runAction = async (page: Page, action: NonNullable<RouteActionValue>) => {
      action.resolveDispatch?.();
      action.resolveDispatch = undefined;
      const pending = router.pending;
      if (pending && pending.phase !== 'settling') {
        internalState.navCount++;
        internalState.currentTransition?.skipTransition();
        noAnswer(pending);
      }
      routeLocation.isNavigating = true;
      // Let the interrupted Back guard restore history.
      router.guard?.controller.abort();
      let navCount = internalState.navCount;
      const isCurrent = () =>
        navCount === internalState.navCount && action === untrack(actionState);
      const staysCurrent = async () => {
        // A newer navigation can still fail and leave this page on screen.
        while (navCount !== internalState.navCount && page === router.current) {
          navCount = internalState.navCount;
          await router.lastNavigation?.finished;
          await router.next?.closed;
        }
        return isCurrent();
      };
      let result;
      try {
        result = await submitAction(action, page.url);
        // A superseded POST still owes its caller a result.
        action.resolve?.({ status: result.status, result: result.result });
      } catch (error) {
        action.reject?.(error);
        if (isCurrent()) {
          routeLocation.isNavigating = false;
        }
        return;
      } finally {
        action.resolve = undefined;
        action.reject = undefined;
      }

      if (!(await staysCurrent())) {
        return;
      }

      try {
        if (result.redirect) {
          const redirectUrl = toSafeRedirectUrl(result.redirect, page.url);
          if (result.redirect instanceof URL) {
            location.href = redirectUrl.href;
          } else {
            await startNavigation(redirectUrl, { replaceState: true });
          }
          return;
        }

        page.response = { status: result.status, action: action.id, actionResult: result.result };
        httpStatus.value = { status: result.status, message: 'OK' };
        // The server's modules are not serialized.
        if (!page.route) {
          try {
            const { routes, cacheModules } = await getRouterConfig();
            const pathname = page.rewrittenTo ?? page.url.pathname;
            page.route = await loadRoute(routes, cacheModules, pathname);
          } catch (error) {
            if (await staysCurrent()) {
              // The server answered the action, so this client's code is outdated.
              console.error(`Could not load route ${page.url.pathname}, reloading:`, error);
              location.reload();
            }
          }
          if (!page.route || !(await staysCurrent())) {
            return;
          }
        }
        const loaders = ensureRouteLoaderSignals(
          page.route.$mods$,
          router.loaderSignals,
          routeLoaderCtx
        );
        refreshPageLoaders(router, result.loaderHashes);
        await startLoaders(loaders);
        if (await staysCurrent()) {
          await updateHead();
          await whenRouteLoadersSettled(router.loaderSignals, getRouterContainer());
        }
      } finally {
        if (isCurrent()) {
          routeLocation.isNavigating = false;
        }
      }
    };

    const loadNavigation = async (
      pending: Navigation,
      container: ClientContainer,
      requests: ReturnType<typeof fetchRouteData> | undefined
    ) => {
      const {
        route: navigation,
        controller: { signal },
      } = pending.target;
      const prevUrl = router.current.url;
      let loadedRoute: LoadedRoute;
      const trackUrl = new URL(navigation.dest);

      // ensure correct trailing slash
      if (trackUrl.pathname.endsWith('/')) {
        if (globalThis.__NO_TRAILING_SLASH__) {
          trackUrl.pathname = trackUrl.pathname.slice(0, -1);
        }
      } else if (!globalThis.__NO_TRAILING_SLASH__) {
        trackUrl.pathname = ensureSlash(trackUrl.pathname);
      }
      // A download or a 204 keeps this page, so leave it usable at its own URL.
      const loadInBrowser = () => {
        const { replaceState, type, historyEntry } = navigation;
        // As written: the server we hand it to may treat a trailing slash differently.
        const { href } = navigation.dest;
        if (historyEntry) {
          history.replaceState(history.state, '', latestPage().url);
        }
        if (location.href === href) {
          // Going back or refreshing at a #hash URL would only scroll.
          location.reload();
        } else if (replaceState || type === 'popstate' || historyEntry) {
          location.replace(href);
        } else {
          location.assign(href);
        }
        endNavigation(pending);
        pending.resolveFinished();
      };
      const redirect = (target: string, source: 'route' | 'loader') => {
        try {
          return toSafeRedirectUrl(target, trackUrl);
        } catch (error) {
          noAnswer(pending, error as Error);
          if (source === 'loader') {
            throw error;
          }
        }
      };
      try {
        loadedRoute = await loadModules(trackUrl.pathname, signal);
      } catch (e) {
        // An answer to the check means the server is there and this client's code is outdated.
        if (signal.aborted) {
          return;
        }
        const answer = await requests?.check;
        if (signal.aborted) {
          return;
        }
        if (answer !== 'reload' && answer?.e) {
          noAnswer(pending, e as Error);
          return;
        }
        console.error(`Could not load route ${trackUrl.pathname}, reloading:`, e);
        return loadInBrowser();
      }
      if (signal.aborted) {
        return;
      }
      const prefetches = loadedRoute.$notFound$
        ? undefined
        : requests?.load(loadedRoute, trackUrl, prevUrl);

      const answer = await requests?.check;
      if (signal.aborted) {
        return;
      }
      if (answer === 'reload') {
        return loadInBrowser();
      }
      if (answer?.e) {
        return noAnswer(pending, answer.e);
      }
      if (answer?.r) {
        return redirect(answer.r, 'route');
      }

      const rewrittenTo = answer?.p !== trackUrl.pathname ? answer?.p : undefined;
      if (rewrittenTo) {
        try {
          loadedRoute = await loadModules(rewrittenTo, signal);
        } catch (error) {
          if (signal.aborted) {
            return;
          }
          console.error(`Could not load rewritten route ${rewrittenTo}, reloading:`, error);
          return loadInBrowser();
        }
        if (signal.aborted) {
          return;
        }
      } else if (answer && loadedRoute.$notFound$ && !isSamePath(trackUrl, prevUrl)) {
        // Only the server knows what it serves here; a nav() refresh of a 404 page stays.
        return loadInBrowser();
      }

      const prepared = prepareRouteLoaders(
        loadedRoute.$mods$,
        router,
        routeLoaderCtx,
        // After a rewrite, loaders are fetched via the visible URL so the server re-applies it.
        rewrittenTo ? undefined : loadedRoute.$loaderPaths$,
        trackUrl,
        navigation.forceReload,
        signal,
        rewrittenTo ? undefined : prefetches
      );
      if (prepared.blocking) {
        let response;
        try {
          response = await prepared.blocking;
        } catch (error) {
          if (signal.aborted) {
            return;
          }
          if (error instanceof InvalidLoaderResponse) {
            return loadInBrowser();
          }
          return noAnswer(pending, error as Error);
        }
        if (signal.aborted) {
          return;
        }
        if (response?.e) {
          return loadInBrowser();
        }
        if (response?.r) {
          return redirect(response.r, 'loader');
        }
      }

      trackUrl.hash = navigation.dest.hash;
      navigation.dest = trackUrl;
      const page = Object.assign(prepared.page, {
        route: loadedRoute,
        rewrittenTo,
        prevUrl: isSamePath(trackUrl, prevUrl) ? unwrapStore(routeLocation).prevUrl : prevUrl,
      });
      const head = await readHead(page, pending.navCount);
      if (signal.aborted || pending.navCount !== internalState.navCount) {
        return;
      }
      if (page.headRedirect) {
        return redirect(page.headRedirect, 'loader');
      }
      commitNavigation(pending, page, prepared.loaders, container, prevUrl, head);
    };

    const readHead = (
      page: Page,
      navCount: number
    ): ValueOrPromise<Required<DocumentHeadValue> | undefined> => {
      if (!page.route) {
        return;
      }
      try {
        return resolveHead(
          page.response,
          router.loaderSignals,
          page === router.current
            ? routeLocation
            : {
                ...routeLocation,
                url: page.url,
                params: page.route.$params$,
                prevUrl: page.prevUrl,
              },
          page.route.$mods$ as ContentModule[],
          locale,
          serverHead,
          page,
          router.current
        );
      } catch (error) {
        if (isPromise(error)) {
          const retry = () => {
            if (navCount === internalState.navCount && !page.headRedirect) {
              return readHead(page, navCount);
            }
          };
          return error.then(retry, (reason) => {
            console.error(reason);
            return undefined;
          });
        }
        // Preserve the current head after client-side calculation errors.
        console.error(error);
        return;
      }
    };

    const updateHead = async () => {
      const page = latestPage();
      const { navCount } = internalState;
      const head = await readHead(page, navCount);
      if (head && page === latestPage() && navCount === internalState.navCount) {
        Object.assign(documentHead, head);
      }
    };

    const commitNavigation = (
      nav: Navigation,
      page: LoadedPage,
      loaders: LoaderInternal[],
      container: ClientContainer,
      prevUrl: URL,
      head?: Required<DocumentHeadValue>
    ) => {
      const { route: navigation } = nav.target;
      const { type: navType, replaceState } = navigation;
      const trackUrl = page.url;

      const scroller = getScroller();
      // Scroll restore setup — must happen before navigation commits
      let scrollState: ScrollState | undefined;
      if (navType === 'popstate') {
        scrollState = getScrollHistory();
      }
      if (
        (navigation.scroll &&
          (!navigation.forceReload || !isSamePath(trackUrl, prevUrl)) &&
          (navType === 'link' || navType === 'popstate')) ||
        // Action might have responded with a redirect.
        (navType === 'form' && !isSamePath(trackUrl, prevUrl))
      ) {
        // Mark next DOM render to scroll.
        (document as any).__q_scroll_restore__ = () =>
          restoreScroll(navType, trackUrl, prevUrl, scroller, scrollState);
      }

      initializeSPA(startNavigation, scroller);

      if (navType !== 'popstate') {
        window._qRouterScrollEnabled = false;
        clearTimeout(window._qRouterScrollDebounce);

        if (!navigation.historyEntry) {
          // Save the final scroll state before pushing new state.
          // Upgrades/replaces state with scroll pos on nav as needed.
          const scrollState = currentScrollState(scroller);
          saveScrollHistory(scrollState);
        }
      }

      let didNavigate = false;
      let navigatePromise: Promise<void> | undefined;
      let currentTransition: ViewTransition | undefined;
      const render = async () => {
        if (nav.navCount !== internalState.navCount || router.pending !== nav) {
          return;
        }
        didNavigate = true;
        trackUrl.hash = navigation.dest.hash;
        if (navigation.historyEntry || (navType === 'popstate' && replaceState)) {
          const currentPath = location.pathname + location.search + location.hash;
          const nextPath = toPath(trackUrl);
          if (currentPath !== nextPath && navigation.historyIndex === getHistoryIndex()) {
            // Replace the original entry only after a successful redirect.
            history.replaceState(history.state, '', nextPath);
          }
        } else {
          clientNavigate(window, navType, prevUrl, trackUrl, replaceState);
        }
        nav.phase = 'settling';
        page.historyIndex =
          navigation.historyEntry || navType === 'popstate'
            ? navigation.historyIndex
            : getHistoryIndex();
        const { route } = page;
        const modules = route.$mods$ as ContentModule[];
        let close!: () => void;
        const closed = new Promise<void>((resolve) => (close = resolve));
        const view = _openView(container, (shown) => {
          router.next = undefined;
          if (shown) {
            router.current = page;
            container.element.setAttribute?.(Q_ROUTE, route.$routeName$);
          } else {
            nav.target.controller.abort();
            // The outlet still shows these modules.
            contentInternal.untrackedValue = previousModules;
            if (router.pending === nav) {
              internalState.currentTransition?.skipTransition();
              noAnswer(nav);
            }
          }
          finalizePageLoaders(router, routeLoaderCtx);
          close();
        });
        const previousModules = contentInternal.untrackedValue;
        router.next = { page, nav, view, closed };
        const updates = commitPageLoaders(router, routeLoaderCtx, page, view);
        // A redirecting loader can itself be waiting for preparation.
        nav.resolvePrepared();
        // A cached child can read its loaders immediately.
        await Promise.all([startLoaders(loaders, updates).catch(() => {}), nav.layoutCode]);
        if (router.next?.view !== view) {
          return;
        }
        if (head) {
          view.split(documentHead, head);
        }
        view.split(routeLocation, {
          prevUrl: page.prevUrl,
          url: page.url,
          params: route.$params$,
        });
        view.split(content, {
          headings: (modules[modules.length - 1] as PageModule).headings,
          menu: route.$menu$,
        });
        view.split(actionState, { value: undefined });
        view.split(httpStatus, {
          value: route.$notFound$
            ? { status: 404, message: 'Not Found' }
            : { status: 200, message: 'OK' },
        });
        contentInternal.value = noSerialize(modules);
        await _waitUntilRendered(container);
        // A custom shell can omit RouterOutlet.
        view.show();
      };
      const navigate = () => (navigatePromise ??= render());

      const _waitNextPage = () => {
        if (!shouldStartViewTransition(viewTransition)) {
          return navigate().then(() => undefined as ViewTransition | undefined);
        }
        const { ready, transition } = startViewTransition({
          update: navigate,
          types: ['qwik-navigation'],
        });
        currentTransition = transition;
        internalState.currentTransition = transition;
        return ready.then(
          () => transition,
          (reason) => {
            if (!didNavigate && nav.navCount === internalState.navCount) {
              return navigate().then(() => transition);
            }
            if ((reason as Error)?.name === 'AbortError') {
              return transition;
            }
            throw reason;
          }
        );
      };
      _waitNextPage().finally(() => {
        if (currentTransition && internalState.currentTransition === currentTransition) {
          internalState.currentTransition = undefined;
        }
        if (router.pending !== nav) {
          return;
        }
        const scrollState = currentScrollState(scroller);
        saveScrollHistory(scrollState);
        window._qRouterScrollEnabled = true;
        callRestoreScrollOnDocument();

        refreshLinkPrefetchObserver(manifestHash);
        if (routeLocation.error && nav.navCount === internalState.navCount) {
          routeLocation.error = undefined;
        }
        whenRouteLoadersSettled(router.loaderSignals, container).then(() => {
          if (router.pending !== nav) {
            return;
          }
          router.pending = undefined;
          // A form submitted during settling owns the navigation indicator.
          if (!untrack(actionState)) {
            routeLocation.isNavigating = false;
          }
          nav.resolveFinished();
        });
      });
    };

    if (isBrowser && !window._qRouterSPA) {
      // Init-mode popstate must not wait for another QRL once navigation has resumed.
      window._qRouterInitNavigate = startNavigation;
      patchHistory(() => currentScrollState(getScroller()));
    }
    if (!routeLoaderCtx.prepareNavigation) {
      routeLoaderCtx.router = noSerialize(router);
      routeLoaderCtx.prepareNavigation = noSerialize(
        (path, opt) => prepareNavigation(path, opt).prepared
      );
    }
    return startNavigation(path, opt);
  });

  routeLoaderCtx.goto = goto;

  useContextProvider(ContentContext, content);
  useContextProvider(ContentInternalContext, contentInternal);
  useContextProvider(DocumentHeadContext, documentHead);
  useContextProvider(HttpStatusContext, httpStatus);
  useContextProvider(RouteLocationContext, routeLocation);
  useContextProvider(RouteNavigateContext, goto);
  useContextProvider(RouteActionRunnerContext, goto);
  useContextProvider(RouteStateContext, loaderSignals);
  useContextProvider(RouteLoaderCtxContext, routeLoaderCtx);
  useContextProvider(RouteActionContext, actionState);
};

/** @public This is a wrapper around the `useQwikRouter()` hook. We recommend using the hook instead of this component, unless you have a good reason to make your root component reactive. */
export const QwikRouterProvider = component$<QwikRouterProps>((props) => {
  // Initialize Qwik Router; since this component is not reactive, the hook only runs once.
  useQwikRouter(props);
  return <Slot />;
});

/**
 * @deprecated Use `useQwikRouter()` instead. Will be removed in v3.
 * @public
 */
export const QwikCityProvider = QwikRouterProvider;

/** @public */
export interface QwikRouterMockLoaderProp<T = any> {
  /** The loader function to mock. */
  loader: Loader<T>;

  /** The data to return when the loader is called. */
  data: T;
}

/** @public */
export interface QwikRouterMockActionProp<T = any> {
  /** The action function to mock. */
  action: Action<T>;

  /** The QRL function that will be called when the action is submitted. */
  handler: QRL<(data: T) => ValueOrPromise<RouteActionResolver>>;
}

/** @public */
export interface QwikRouterMockProps {
  /**
   * Allow mocking the url returned by `useLocation` hook.
   *
   * Default: `http://localhost/`
   */
  url?: string;

  /** Allow mocking the route params returned by `useLocation` hook. */
  params?: Record<string, string>;

  /** Allow mocking the `goto` function returned by `useNavigate` hook. */
  goto?: RouteNavigate;

  /**
   * Allow mocking data for loaders defined with `routeLoader$` function.
   *
   * ```
   * [
   *   {
   *     loader: useProductData,
   *     data: { product: { name: 'Test Product' } },
   *   },
   * ];
   * ```
   */
  loaders?: Array<QwikRouterMockLoaderProp<any>>;

  /**
   * Allow mocking actions defined with `routeAction$` function.
   *
   * ```
   * [
   *   {
   *     action: useAddUser,
   *     handler: $(async (data) => {
   *       console.log('useAddUser action called with data:', data);
   *     }),
   *   },
   * ];
   * ```
   */
  actions?: Array<QwikRouterMockActionProp<any>>;
}

/**
 * @deprecated Use `QwikRouterMockProps` instead. will be removed in V3
 * @public
 */
export type QwikCityMockProps = QwikRouterMockProps;

/** @public */
const useQwikMockRouter = (props: QwikRouterMockProps) => {
  const urlEnv = props.url ?? 'http://localhost/';
  const url = new URL(urlEnv);
  const routeLocation = useStore<MutableRouteLocation>(
    {
      url,
      params: props.params ?? {},
      isNavigating: false,
      prevUrl: undefined,
    },
    { deep: false }
  );

  const loaderSignals = useConstant(() => {
    const signals: RouteLoaderState = new Map();
    for (const { loader, data } of props.loaders ?? []) {
      signals.set(
        (loader as LoaderInternal).__id,
        createComputed$(() => data)
      );
    }
    return signals;
  });

  const goto: RouteNavigate =
    props.goto ??
    $(async () => {
      console.warn('QwikRouterMockProvider: goto not provided');
    });

  const documentHead = useStore(createDocumentHead, { deep: false });

  const content = useStore<ContentState>(
    {
      headings: undefined,
      menu: undefined,
    },
    { deep: false }
  );

  const contentInternal = useSignal<ContentStateInternal>();

  const actionState = useSignal<RouteActionValue>();

  const httpStatus = useSignal({ status: 200, message: '' });

  useContextProvider(ContentContext, content);
  useContextProvider(ContentInternalContext, contentInternal);
  useContextProvider(DocumentHeadContext, documentHead);
  useContextProvider(HttpStatusContext, httpStatus);
  useContextProvider(RouteLocationContext, routeLocation);
  useContextProvider(RouteNavigateContext, goto);
  useContextProvider(RouteStateContext, loaderSignals);
  useContextProvider(RouteActionContext, actionState);

  const actionsMocks = props.actions?.reduce(
    (acc, { action, handler }) => {
      acc[(action as ActionInternal).__id] = handler;
      return acc;
    },
    {} as Record<string, QwikRouterMockActionProp['handler']>
  );

  useTask$(async ({ track }) => {
    const action = track(actionState);
    action?.resolveDispatch?.();
    if (action) {
      action.resolveDispatch = undefined;
    }
    if (!action?.resolve) {
      return;
    }

    const mock = actionsMocks?.[action.id];
    if (mock) {
      const actionResult = await mock(action.data);
      action.resolve(actionResult);
    }
  });
};

/** @public */
export const QwikRouterMockProvider = component$<QwikRouterMockProps>((props) => {
  useQwikMockRouter(props);
  return <Slot />;
});

/**
 * @deprecated Use `useQwikMockRouter()` instead. Will be removed in V3
 * @public
 */
export const QwikCityMockProvider = QwikRouterMockProvider;

export interface ClientSPAWindow extends Window {
  /** @internal */
  _qRouterHistoryPatch?: boolean;
  /** @internal History position of the page on screen. */
  _qRouterIndex?: number;
  /** @internal */
  _qRouterSPA?: boolean;
  /** @internal */
  _qRouterScrollEnabled?: boolean;
  /** @internal */
  _qRouterScrollDebounce?: ReturnType<typeof setTimeout>;
  /** @internal */
  _qRouterInitPopstate?: () => void;
  /** @internal */
  _qRouterInitNavigate?: Navigate;
  /** @internal */
  _qRouterInitAnchors?: (event: MouseEvent) => void;
  /** @internal */
  _qRouterInitVisibility?: () => void;
  /** @internal */
  _qRouterInitScroll?: () => void;
  /** @internal */
  _qcs?: boolean;
  /** @internal The path this document was rendered for. */
  _qcp?: string;
}

function restoreHistory(url: URL, previous: number | undefined) {
  const current = getHistoryIndex();
  const delta = previous === undefined || current === undefined ? 0 : previous - current;
  if (delta && Math.abs(delta) < history.length) {
    history.go(delta);
    return true;
  }
  if (location.href !== url.href) {
    // Older entries may have no router position.
    history.replaceState(history.state, '', url);
  }
  return false;
}

// See also spa-init.ts
function initializeSPA(goto: Navigate, scroller: HTMLElement) {
  if (!window._qRouterSPA) {
    // only add event listener once
    window._qRouterSPA = true;
    history.scrollRestoration = 'manual';

    window.addEventListener('popstate', () => {
      // Disable scroll handler eagerly to prevent overwriting history.state.
      window._qRouterScrollEnabled = false;
      clearTimeout(window._qRouterScrollDebounce);

      goto(location.href, {
        type: 'popstate',
      });
    });

    window.removeEventListener('popstate', window._qRouterInitPopstate!);
    window._qRouterInitPopstate = undefined;
    window._qRouterInitNavigate = undefined;

    // Chromium and WebKit fire popstate+hashchange for all #anchor clicks,
    // ... even if the URL is already on the #hash.
    // Firefox only does it once and no more, but will still scroll. It also sets state to null.
    // Any <a> tags w/ #hash href will break SPA state in Firefox.
    // We patch these events and direct them to Link pipeline during SPA.
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented || !isPlainPrimaryClick(event)) {
        return;
      }

      const target = (event.target as HTMLElement).closest('a[href]');

      if (target && !target.hasAttribute('preventdefault:click')) {
        const href = target.getAttribute('href')!;
        const prev = new URL(location.href);
        const dest = new URL(href, prev);
        // Patch only same-page anchors.
        if (isSameOrigin(dest, prev) && isSamePath(dest, prev)) {
          event.preventDefault();

          // Simulate same-page (no hash) anchor reload.
          // history.scrollRestoration = 'manual' makes these not scroll.
          if (!dest.hash && !dest.href.endsWith('#')) {
            if (dest.href !== prev.href) {
              history.pushState(null, '', dest);
            }

            window._qRouterScrollEnabled = false;
            clearTimeout(window._qRouterScrollDebounce);
            saveScrollHistory({
              ...currentScrollState(scroller),
              x: 0,
              y: 0,
            });
            location.reload();
            return;
          }

          goto(target.getAttribute('href')!);
        }
      }
    });

    document.removeEventListener('click', window._qRouterInitAnchors!);
    window._qRouterInitAnchors = undefined;

    // TODO Remove block after Navigation API PR.
    // Calling `history.replaceState` during `visibilitychange` in Chromium will nuke BFCache.
    // Only Chromium 96 - 101 have BFCache without Navigation API. (<1% of users)
    if (!(window as any).navigation) {
      // Commit scrollState on refresh, cross-origin navigation, mobile view changes, etc.
      document.addEventListener(
        'visibilitychange',
        () => {
          if (window._qRouterScrollEnabled && document.visibilityState === 'hidden') {
            // Last & most reliable point to commit state.
            // Do not clear timeout here in case debounce gets to run later.
            const scrollState = currentScrollState(scroller);
            saveScrollHistory(scrollState);
          }
        },
        { passive: true }
      );

      document.removeEventListener('visibilitychange', window._qRouterInitVisibility!);
      window._qRouterInitVisibility = undefined;
    }

    window.addEventListener(
      'scroll',
      () => {
        if (!window._qRouterScrollEnabled) {
          return;
        }

        clearTimeout(window._qRouterScrollDebounce);
        window._qRouterScrollDebounce = setTimeout(() => {
          const scrollState = currentScrollState(scroller);
          saveScrollHistory(scrollState);
          // Needed for e2e debounceDetector.
          window._qRouterScrollDebounce = undefined;
        }, 200);
      },
      { passive: true }
    );

    removeEventListener('scroll', window._qRouterInitScroll!);
    window._qRouterInitScroll = undefined;

    // Cache SPA recovery script.
    spaInit.resolve();
  }
}
