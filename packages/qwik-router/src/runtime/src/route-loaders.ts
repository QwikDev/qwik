import {
  createComputed$,
  noSerialize,
  implicit$FirstArg,
  isDev,
  isServer,
  untrack,
  useServerData,
  type ComputedSignal,
  type NoSerialize,
  type QRL,
} from '@qwik.dev/core';
import {
  _deserialize,
  _getContextContainer,
  _injectAsyncSignalValue,
  _invoke,
  _loadReaders,
  _resolveContextWithoutSequentialScope,
  _verifySerializable,
  SerializerSymbol,
  type _AsyncSignalImpl,
  type _ComputedSignalInternal,
  type _Container,
  type _PendingView,
  type SerializationStrategy,
} from '@qwik.dev/core/internal';
import type {
  RequestEvent as RequestEventBase,
  RequestEventLoader as ServerRequestEventLoader,
} from '@qwik.dev/router/middleware/request-handler';
// Import directly from leaf modules to avoid circular dependency:
// route-loaders.ts → middleware barrel → runtime/src/ (same module group)
import { _asyncRequestStore } from '../../middleware/request-handler/async-request-store';
import { normalizeETag, resolvePreETag } from '../../middleware/request-handler/etag-hash';
import { getLoaderName } from '../../middleware/request-handler/request-path';
import { RedirectMessage } from '../../middleware/request-handler/redirect-handler';
import {
  ServerError,
  throwIfControlFlowSignal,
} from '../../middleware/request-handler/server-error';
import { ensureSlash, toFetchPath } from '../../utils/pathname';
import { DEFAULT_LOADERS_SERIALIZATION_STRATEGY } from './constants';
import { RouteLoaderCtxContext, RouteStateContext } from './contexts';
import { pendingTarget, REFRESH_HEAD } from './navigation-state';
import type { Navigation } from './qwik-router-component';
import { getBasePathname } from './router-config';
import { toSafeRedirectUrl } from './utils';
import type {
  DataValidator,
  LoaderConstructor,
  LoaderConstructorQRL,
  LoaderInternal,
  LoaderOptions,
  PathParams,
  QwikRouterEnvData,
  RequestEvent,
  RequestEventLoader,
  RouteModule,
  RouteNavigate,
  ValidatorReturn,
} from './types';

/**
 * Route loaders read data before the route rendering starts, based on the route being navigated to.
 * They automatically update when the route changes on the client.
 *
 * They are represented by a ComputedSignal.
 */

const REQUEST_ROUTE_LOADER_STATE = '@routeLoaderState';
const REQUEST_LOADER_PATHS_STORE = '@loaderPathsStore';
const REQUEST_LOADER_PARAMS_STORE = '@loaderParamsStore';
const REQUEST_ROUTE_LOADERS = '@routeLoaders';
const REQUEST_ROUTE_LOADER_PROMISES = '@routeLoaderPromises';
const REQUEST_ROUTE_LOADER_EVENTS = '@routeLoaderEvents';
const REQUEST_ROUTE_LOADER_ROOT_EVENT = '@routeLoaderRootEvent';

/** Header name sent by client to tell the server the actual page URL for loader requests. */
export const FULLPATH_HEADER = 'X-Qwik-fullpath';
/** Dev route hint that preserves the loader URL. */
export const ROUTE_PATH_HEADER = 'X-Qwik-route-path';

/**
 * Response envelope for loader.json requests. Exactly one of `d`, `r`, or `e` is set.
 *
 * - `d` — data: the loader's return value (including a `fail()` result, which is plain data)
 * - `r` — redirect: URL to navigate to (from `throw redirect()`)
 * - `e` — error: a ServerError (from a thrown `ServerError` / `error()`)
 */
export type LoaderResponse = {
  d?: unknown;
  r?: string;
  e?: InstanceType<typeof ServerError>;
};

/**
 * Result of a loader fetch: the raw serialized envelope text, or a synthesized redirect for HTTP
 * 3xx responses.
 */
export type LoaderFetchResult = {
  raw?: string;
  r?: string;
  eTag?: string;
};

export const LOADER_REDIRECT_HEADER = 'X-Qwik-Redirect';

const noStoreLoaders = new Set<string>();
export const isNoStoreLoader = (id: string) => noStoreLoaders.has(id);

const isRedirectStatus = (status: number) => status >= 300 && status < 400;

/** Stop waiting without canceling a shared request or module import. */
export const wrapWithAbort = <T>(promise: Promise<T>, signal: AbortSignal): Promise<T> => {
  if (signal.aborted) {
    return Promise.reject(signal.reason);
  }
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    promise.finally(() => signal.removeEventListener('abort', abort)).then(resolve, reject);
  });
};

type LoaderNavigation = Pick<Navigation, 'prepared' | 'phase'> & {
  target: Pick<Navigation['target'], 'controller'>;
};

/** Shared SSR paths and client-only loader navigation state. */
export type RouteLoaderCtx = {
  loaderPaths: Record<string, string | undefined>;
  /** Resolves after navigation prepares loader requests, before their results. */
  prepareNavigation?: NoSerialize<
    (path: string, options: { replaceState: boolean }) => Promise<void>
  >;
  /** Router callback that re-resolves the document head after a loader gets a new value. */
  goto?: RouteNavigate;
  /** Client manifest hash for q-loader fetch URLs. */
  manifestHash?: string;
};

export type ClientRouteLoaderCtx = RouteLoaderCtx & {
  router?: NoSerialize<LoaderRouter>;
  resumed?: NoSerialize<LoaderPage>;
};

export type LoaderPrefetches = Map<LoaderInternal, ReturnType<typeof fetchRouteLoaderData>>;

export type RouteLoaderState = Map<string, ComputedSignal<unknown>>;
export type PageLoaders = Map<string, Promise<LoaderResponse>>;

export type LoaderPage = {
  url: URL;
  headRedirect?: string;
  loaderPaths: Record<string, string | undefined>;
  loaders: PageLoaders;
  loaderUpdates?: Map<
    string,
    {
      loader: LoaderInternal;
      view?: _PendingView;
      response?: LoaderResponse;
      load?: () => Promise<LoaderResponse>;
    }
  >;
};

export type LoaderRouter = {
  /** The visible page. */
  current: LoaderPage;
  /** Renders until it can replace the visible page. */
  next?: { page: LoaderPage; closed: Promise<void> };
  loaderSignals: RouteLoaderState;
  pending?: LoaderNavigation;
};

export function resumeLoaderPage(ctx: ClientRouteLoaderCtx, url: URL): LoaderPage {
  return (ctx.resumed ??= noSerialize({
    url,
    loaders: new Map(),
    loaderPaths: { ...ctx.loaderPaths },
  }))!;
}

/** The next page while it renders without this request, so a cancel returns to the request. */
function nextPageWithout(ctx: ClientRouteLoaderCtx, id: string, request: Promise<LoaderResponse>) {
  const next = ctx.router?.next;
  return next && next.page.loaders.get(id) !== request ? next : undefined;
}

function pendingLoaderNavigation(
  ctx: ClientRouteLoaderCtx,
  id: string,
  request: Promise<LoaderResponse>
) {
  const nav = ctx.router?.pending;
  if (!nav) {
    return;
  }
  const wait = pendingTarget(nav) ? nav.prepared : nextPageWithout(ctx, id, request)?.closed;
  return wait && { nav, wait };
}

function assertCurrentLoaderRequest(
  ctx: ClientRouteLoaderCtx,
  id: string,
  request: Promise<LoaderResponse>,
  abortSignal: AbortSignal
) {
  abortSignal.throwIfAborted();
  const { current = ctx.resumed, next } = ctx.router ?? {};
  if (current?.loaders.get(id) !== request && next?.page.loaders.get(id) !== request) {
    throw new DOMException(isDev ? 'Route loader navigation was superseded' : '', 'AbortError');
  }
}

class ServerRouteLoaderCapture {
  constructor(
    readonly hash: string,
    readonly qrl: QRL<(event: RequestEventLoader) => unknown>,
    readonly validators: DataValidator[] | undefined,
    readonly blocking: boolean,
    readonly loader: LoaderInternal,
    readonly requestEv?: RequestEvent
  ) {}

  /** The eTag the q-loader endpoint will send for a value that isn't serialized. */
  eTag() {
    const option = this.loader.__eTag;
    if (
      this.requestEv &&
      option !== undefined &&
      this.loader.__serializationStrategy !== 'always'
    ) {
      return resolvePreETag(option, getLoaderRequestEvent(this.loader, this.requestEv));
    }
  }

  load() {
    const requestEv = this.requestEv;
    if (!requestEv) {
      throw new Error('Unable to determine the current RequestEvent.');
    }
    // Use pre-computed value from loadersMiddleware if available,
    // to avoid re-running the loader after the response stream is open.
    const values = getRouteLoaderValues(requestEv);
    if (this.hash in values) {
      return values[this.hash];
    }
    // A streamed loader must not touch the page response.
    const ev = this.blocking ? requestEv : detachResponseFromEvent(requestEv);
    return loadRouteLoaderByQrl(this.hash, this.qrl, this.validators, ev);
  }

  [SerializerSymbol]() {
    return this.blocking;
  }
}

const isRequestEvent = (value: unknown): value is RequestEvent =>
  !!value &&
  typeof value === 'object' &&
  Object.prototype.hasOwnProperty.call(value, 'sharedMap') &&
  Object.prototype.hasOwnProperty.call(value, 'cookie');

const isLoaderInternal = (value: unknown): value is LoaderInternal =>
  typeof value === 'function' && (value as LoaderInternal).__brand === 'server_loader';

export class InvalidLoaderResponse extends Error {}

function isLoaderResponse(value: LoaderResponse | undefined): value is LoaderResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }
  if ('d' in value) {
    return !('r' in value || 'e' in value);
  }
  if ('e' in value) {
    return !!value.e && !('r' in value);
  }
  return typeof value.r === 'string' && !!value.r.trim();
}

async function deserializeLoaderResponse(raw: string) {
  const response = await _deserialize<LoaderResponse>(raw).catch(() => undefined);
  if (!isLoaderResponse(response)) {
    throw new InvalidLoaderResponse('Invalid loader response');
  }
  return response;
}

/**
 * Fetch a single loader's raw JSON response from the server.
 *
 * URL pattern: `{basePath}{routePath}/q-loader-{loaderId}.{manifestHash}.json`
 */
export const fetchRouteLoaderData = async (
  loaderId: string,
  routePath: string | undefined,
  manifestHash: string,
  opts?: {
    pageUrl?: URL;
    basePath?: string;
    ignoreCache?: boolean;
    signal?: AbortSignal;
  }
): Promise<LoaderFetchResult | undefined> => {
  if (!routePath) {
    return undefined;
  }
  // Ensure the route path includes the base path (root trie loaders get '/' but
  // need the full base path for fetching)
  let resolvedPath = routePath;
  const basePath = opts?.basePath ?? '/';
  if (basePath !== '/' && !resolvedPath.startsWith(basePath)) {
    resolvedPath = basePath + resolvedPath.slice(1);
  }
  const pathBase = ensureSlash(resolvedPath);
  const pageUrl = opts?.pageUrl;
  const search = pageUrl?.search ?? '';
  // TODO allowList search params + compat flag that allows search params
  const url = `${toFetchPath(pathBase)}${getLoaderName(loaderId, manifestHash)}${search}`;

  const headers: Record<string, string> = {};
  if (pageUrl && pageUrl.pathname !== pathBase) {
    if (!globalThis.__STRICT_LOADERS__) {
      headers[FULLPATH_HEADER] = pageUrl.pathname;
    } else if (isDev) {
      headers[ROUTE_PATH_HEADER] = pageUrl.pathname;
    }
  }

  opts?.signal?.throwIfAborted();
  const response = await fetch(url, {
    signal: opts?.signal,
    cache: opts?.ignoreCache ? 'reload' : 'default',
    headers,
  });
  opts?.signal?.throwIfAborted();
  // Middleware redirects produce HTTP 3xx — convert to a redirect result
  if (response.redirected) {
    return { r: response.url };
  }
  if (isRedirectStatus(response.status)) {
    const location = response.headers.get('Location');
    if (location) {
      return { r: location };
    }
  }
  if (!response.ok) {
    return undefined;
  }
  if (/(?:^|,)\s*no-store\s*(?:,|$)/i.test(response.headers.get('Cache-Control') ?? '')) {
    noStoreLoaders.add(loaderId);
  } else {
    noStoreLoaders.delete(loaderId);
  }
  const raw = await response.text();
  opts?.signal?.throwIfAborted();
  if (response.headers.get(LOADER_REDIRECT_HEADER) === '1') {
    const { r } = await deserializeLoaderResponse(raw);
    opts?.signal?.throwIfAborted();
    return r ? { r } : undefined;
  }
  return { raw, eTag: response.headers.get('ETag') ?? undefined };
};

/** The page URL a loader is asked with: only its listed search params. */
export const withListedSearch = (pageUrl: URL, search: string[] | undefined) => {
  if (!search) {
    return pageUrl;
  }
  const url = new URL(pageUrl.href);
  url.search = filterSearchParams(pageUrl.searchParams, search);
  return url;
};

async function fetchLoaderRequest(
  id: string,
  page: LoaderPage,
  ctx: ClientRouteLoaderCtx,
  search: string[] | undefined,
  signal: AbortSignal,
  ignoreCache = false,
  prefetch?: ReturnType<typeof fetchRouteLoaderData>
): Promise<LoaderResponse & LoaderFetchResult> {
  const result = await (prefetch ??
    fetchRouteLoaderData(id, page.loaderPaths[id] || page.url.pathname, ctx.manifestHash || 'dev', {
      pageUrl: withListedSearch(page.url, search),
      basePath: getBasePathname(),
      ignoreCache,
      signal,
    }));
  signal.throwIfAborted();
  if (!result) {
    throw new InvalidLoaderResponse(`Loader ${id} returned empty response`);
  }
  if (result.raw === undefined) {
    return result;
  }
  const response = await deserializeLoaderResponse(result.raw);
  return { ...response, raw: result.raw, eTag: result.eTag };
}

function valueAfterRedirect(signal: ComputedSignal<unknown>) {
  // Reading the stored value distinguishes undefined from missing data.
  try {
    return untrack(signal);
  } catch {
    throw new Error('Route loader redirect completed without data.');
  }
}

/** Requests that got no answer, so the next navigation asks again. */
const failedRequests = new WeakSet<Promise<LoaderResponse>>();

const createRouteLoaderSignal = (
  loader: LoaderInternal,
  routeLoaderCtx: ClientRouteLoaderCtx,
  requestEv: RequestEvent | undefined,
  container: _Container | undefined
) => {
  const id = loader.__id;
  const capture = isServer
    ? new ServerRouteLoaderCapture(
        id,
        loader.__qrl,
        loader.__validators,
        loader.__blocking,
        loader,
        requestEv
      )
    : loader.__blocking;
  const searchFilter = loader.__search;
  const loaderHash = loader.__qrl.getHash();
  // Raw text and value of the last successful fetch, to keep object identity (no rerenders)
  // when a refetch returns unchanged data.
  // `e`: eTag of the SSR value, so the first client fetch can match it.
  const lastFetch: { raw?: string; value?: unknown; e?: string } = {};
  const self = {} as { signal: ComputedSignal<unknown> };
  self.signal = createComputed$(
    async (ctx) => {
      const { info, previous, abortSignal } = ctx;
      const hasInjectedValue = !!info && typeof info === 'object' && '__v' in (info as object);
      const eTag = isServer && (capture as ServerRouteLoaderCapture).eTag();
      if (eTag) {
        lastFetch.e = eTag;
      }
      if (hasInjectedValue) {
        return (info as { __v: unknown }).__v;
      }
      if (isServer) {
        return (capture as ServerRouteLoaderCapture).load();
      }
      const blocking = capture as boolean;
      const current = self.signal;
      const router = routeLoaderCtx.router;
      const update = info as { request?: Promise<LoaderResponse>; page?: LoaderPage } | undefined;
      const owner =
        update?.page ??
        // A loader that the visible page does not have belongs to the next one.
        (router?.next && !router.current.loaderPaths[id] ? router.next.page : router?.current) ??
        untrack(() => resumeLoaderPage(routeLoaderCtx, new URL(location.href)));
      owner.loaderPaths[id] =
        owner.loaderPaths[loaderHash] || owner.loaderPaths[id] || owner.url.pathname;
      const request =
        update?.request ??
        fetchLoaderRequest(id, owner, routeLoaderCtx, searchFilter, abortSignal, info === true);
      owner.loaders.set(id, request);
      request.catch(() => failedRequests.add(request));
      const response: LoaderResponse & LoaderFetchResult = await wrapWithAbort(
        request,
        abortSignal
      );
      assertCurrentLoaderRequest(routeLoaderCtx, id, request, abortSignal);
      if (response.raw !== undefined && response.raw === lastFetch.raw) {
        return lastFetch.value;
      }
      // The next page is the pending navigation, so it has nothing to wait for.
      let pending =
        (response.r || response.e) && (!router || owner === router.current)
          ? pendingLoaderNavigation(routeLoaderCtx, id, request)
          : undefined;
      if (pending && blocking) {
        // A redirect belongs only to the navigation that retained it.
        const forget = () => {
          if (owner.loaders.get(id) === request) {
            owner.loaders.delete(id);
          }
        };
        const target = pending.nav.target.controller.signal;
        if (target.aborted) {
          forget();
        } else {
          target.addEventListener('abort', forget, { once: true });
        }
        throw new DOMException('Navigation superseded', 'AbortError');
      }
      if (response.r) {
        while (pending) {
          const navigationSignal = pending.nav.target.controller.signal;
          try {
            await wrapWithAbort(wrapWithAbort(pending.wait, navigationSignal), abortSignal);
          } catch (error) {
            if (!navigationSignal.aborted) {
              throw error;
            }
          }
          assertCurrentLoaderRequest(routeLoaderCtx, id, request, abortSignal);
          if (pending.nav.phase === 'redirecting') {
            return valueAfterRedirect(current);
          }
          pending = pendingLoaderNavigation(routeLoaderCtx, id, request);
        }
        const redirectUrl = toSafeRedirectUrl(response.r, owner.url);
        const { prepareNavigation } = routeLoaderCtx;
        if (!prepareNavigation) {
          location.href = redirectUrl.href;
          return new Promise<void>(() => {});
        }
        await wrapWithAbort(
          prepareNavigation(redirectUrl.href, { replaceState: true }),
          abortSignal
        );
        await wrapWithAbort(
          Promise.resolve(nextPageWithout(routeLoaderCtx, id, request)?.closed),
          abortSignal
        );
        assertCurrentLoaderRequest(routeLoaderCtx, id, request, abortSignal);
        return valueAfterRedirect(current);
      }
      if (response.e) {
        // Error — throw so signal enters error state
        throw response.e;
      }
      lastFetch.raw = response.raw;
      lastFetch.value = response.d;
      // Same eTag as during SSR: subscribers already rendered this data.
      if (
        previous === undefined &&
        lastFetch.e &&
        lastFetch.e === normalizeETag(response.eTag || '')
      ) {
        (current as _ComputedSignalInternal<unknown>).untrackedValue = response.d;
      }
      lastFetch.e = undefined;
      const { goto } = routeLoaderCtx;
      if (goto) {
        Promise.resolve()
          .then(() => current.promise())
          .then(() => goto(REFRESH_HEAD as unknown as string));
      }
      return response.d;
    },

    {
      serializationStrategy: loader.__serializationStrategy,
      container,
    }
  );
  return self.signal;
};

/** Build a sorted, stable search string from only the allowed param names. */
export const filterSearchParams = (params: URLSearchParams, allowed: string[]): string => {
  const filtered = new URLSearchParams();
  for (let i = 0; i < allowed.length; i++) {
    const name = allowed[i];
    const values = params.getAll(name);
    for (let j = 0; j < values.length; j++) {
      filtered.append(name, values[j]);
    }
  }
  filtered.sort();
  return filtered.toString() ? `?${filtered.toString()}` : '';
};

// Hoisted function: called from `routeLoaderQrl` during the config cycle,
// before this module's own consts are initialized.
function getLoaderOptions(rest: (LoaderOptions | DataValidator)[]) {
  let id: string | undefined;
  let serializationStrategy: SerializationStrategy = DEFAULT_LOADERS_SERIALIZATION_STRATEGY();
  let cacheControl: LoaderOptions['cacheControl'] | undefined;
  let eTag: LoaderOptions['eTag'] | undefined;
  let cacheKey: LoaderOptions['cacheKey'] | undefined;
  let search: string[] | undefined;
  let blocking = !__EXPERIMENTAL__.streamedLoaders;
  const validators: DataValidator[] = [];

  if (rest.length === 1) {
    const options = rest[0];
    if (options && typeof options === 'object') {
      if ('validate' in options) {
        validators.push(options);
      } else {
        if (options.id) {
          id = options.id;
        }
        if (options.serializationStrategy) {
          serializationStrategy = options.serializationStrategy;
        }
        if (options.validation) {
          validators.push(...options.validation);
        }
        if ('cacheControl' in options) {
          cacheControl = options.cacheControl;
        }
        if ('eTag' in options) {
          eTag = options.eTag;
        }
        if ('cacheKey' in options) {
          cacheKey = options.cacheKey;
        }
        if (options.search) {
          search = options.search;
        } else if (globalThis.__STRICT_LOADERS__) {
          search = [];
        }
        if (options.blocking === false && !__EXPERIMENTAL__.streamedLoaders) {
          throw new Error(
            '`blocking: false` is an experimental feature and is not enabled. Please enable the feature flag by adding `experimental: ["streamedLoaders"]` to your qwikVite plugin options.'
          );
        }
        blocking = options.blocking ?? blocking;
      }
    }
  } else if (rest.length > 1) {
    validators.push(...(rest.filter(Boolean) as DataValidator[]));
  }

  return {
    id,
    validators: validators.reverse(),
    serializationStrategy,
    cacheControl,
    eTag,
    cacheKey,
    search,
    blocking,
  };
}

/**
 * Returns the current RequestEvent if possible. Only usable on the server, and only during request
 * processing.
 *
 * @public
 */
export const getRequestEvent = (thisArg?: unknown): RequestEvent | undefined => {
  if (!isServer) {
    throw new Error('getRequestEvent() can only be used on the server.');
  }
  return _asyncRequestStore?.getStore() ?? (isRequestEvent(thisArg) ? thisArg : undefined);
};

const REQUEST_ROUTE_LOADER_VALUES = '@routeLoaderValues';

export function getRouteLoaderState(requestEv: RequestEventBase): RouteLoaderState {
  let state = requestEv.sharedMap.get(REQUEST_ROUTE_LOADER_STATE) as RouteLoaderState | undefined;
  if (!state) {
    state = new Map();
    requestEv.sharedMap.set(REQUEST_ROUTE_LOADER_STATE, state);
  }
  return state;
}

/** Get/create the record of pre-loaded loader values (used by middleware before component). */
export function getRouteLoaderValues(requestEv: RequestEventBase): Record<string, unknown> {
  let values = requestEv.sharedMap.get(REQUEST_ROUTE_LOADER_VALUES) as
    | Record<string, unknown>
    | undefined;
  if (!values) {
    values = {};
    requestEv.sharedMap.set(REQUEST_ROUTE_LOADER_VALUES, values);
  }
  return values;
}

function getRouteLoaderPromises(requestEv: RequestEventBase): Record<string, Promise<unknown>> {
  let promises = requestEv.sharedMap.get(REQUEST_ROUTE_LOADER_PROMISES) as
    | Record<string, Promise<unknown>>
    | undefined;
  if (!promises) {
    promises = {};
    requestEv.sharedMap.set(REQUEST_ROUTE_LOADER_PROMISES, promises);
  }
  return promises;
}

/** Clear loader state before rendering a route-independent error boundary. */
export function clearRouteLoaderData(requestEv: RequestEventBase) {
  requestEv.sharedMap.delete(REQUEST_ROUTE_LOADER_STATE);
  requestEv.sharedMap.delete(REQUEST_ROUTE_LOADER_VALUES);
  requestEv.sharedMap.delete(REQUEST_ROUTE_LOADER_PROMISES);
  requestEv.sharedMap.delete(REQUEST_ROUTE_LOADER_EVENTS);
  requestEv.sharedMap.delete(REQUEST_ROUTE_LOADER_ROOT_EVENT);
  requestEv.sharedMap.delete(REQUEST_ROUTE_LOADERS);
}

/** Store the route loader internals on the request for SSG to read. */
export function setRouteLoaders(requestEv: RequestEventBase, loaders: LoaderInternal[]) {
  requestEv.sharedMap.set(REQUEST_ROUTE_LOADERS, loaders);
}

/** Get the route loader internals stored on the request. */
export function getRouteLoaders(requestEv: RequestEventBase): LoaderInternal[] {
  return requestEv.sharedMap.get(REQUEST_ROUTE_LOADERS) ?? [];
}

export function getRouteLoaderCtx(requestEv: RequestEventBase): RouteLoaderCtx {
  let ctx = requestEv.sharedMap.get(REQUEST_LOADER_PATHS_STORE) as RouteLoaderCtx | undefined;
  if (!ctx) {
    ctx = {
      loaderPaths: {},
    };
    requestEv.sharedMap.set(REQUEST_LOADER_PATHS_STORE, ctx);
  }
  return ctx;
}

/** Server-only loader ID → params matched at its loader path; never serialized to the client. */
export function getRouteLoaderParams(
  requestEv: RequestEventBase
): Record<string, PathParams | undefined> {
  let params = requestEv.sharedMap.get(REQUEST_LOADER_PARAMS_STORE);
  if (!params) {
    params = {};
    requestEv.sharedMap.set(REQUEST_LOADER_PARAMS_STORE, params);
  }
  return params;
}

export const getModuleRouteLoaders = (mods: readonly (RouteModule | undefined)[]) => {
  const routeLoaders: LoaderInternal[] = [];
  const seen = new Map<string, LoaderInternal>();
  for (let i = 0; i < mods.length; i++) {
    const mod = mods[i];
    if (!mod) {
      continue;
    }
    for (const key in mod) {
      const value = mod[key as keyof typeof mod];
      if (isLoaderInternal(value)) {
        const existing = seen.get(value.__id);
        if (existing) {
          if (isDev && existing !== value) {
            console.warn(
              `Two route loaders share the same id "${value.__id}". Only the first will run; ` +
                `the others are ignored. If they are created by a shared wrapper around ` +
                `routeLoader$, give each loader a distinct \`id\` option.`
            );
          }
          continue;
        }
        seen.set(value.__id, value);
        routeLoaders.push(value);
      }
    }
  }
  return routeLoaders;
};

/**
 * Loader ids declared `cacheControl: 'immutable'`. Their data cannot change until a rebuild, so
 * navigation skips them unless their request inputs change. Registered on every nav via
 * ensureRouteLoaderSignal, so resumed signals are covered too.
 */
const immutableLoaderIds = new Set<string>();

export const isImmutableLoader = (loaderId: string) => immutableLoaderIds.has(loaderId);

/** Search-filtered loaders ignore changes to unlisted params. */
export function hasSameListedSearch(previous: URL, next: URL, search: string[] | undefined) {
  return (
    !!search &&
    previous.pathname === next.pathname &&
    filterSearchParams(previous.searchParams, search) ===
      filterSearchParams(next.searchParams, search)
  );
}

export function prepareRouteLoaders(
  mods: readonly (RouteModule | undefined)[],
  router: LoaderRouter,
  ctx: ClientRouteLoaderCtx,
  paths: Record<string, string> | undefined,
  pageUrl: URL,
  forceReload?: boolean,
  signal?: AbortSignal,
  prefetches?: LoaderPrefetches
) {
  const { current, loaderSignals } = router;
  // Either one can be visible when this page is ready.
  const next = router.next?.page;
  const loaders = getModuleRouteLoaders(mods);
  const page: LoaderPage = { url: pageUrl, loaders: new Map(), loaderPaths: { ...paths } };
  const { url: from } = next ?? current;
  const reload =
    from.origin === pageUrl.origin &&
    from.pathname === pageUrl.pathname &&
    from.search === pageUrl.search;
  const blocking: [id: string, source: LoaderPage][] = [];
  for (const loader of loaders) {
    const id = loader.__id;
    const hash = loader.__qrl.getHash();
    const path = (page.loaderPaths[id] = paths?.[id] || paths?.[hash] || pageUrl.pathname);
    const shared = loaderSignals.get(id);
    const isLoadedFor = (source: LoaderPage) =>
      !failedRequests.has(source.loaders.get(id)!) &&
      (source.loaderPaths[hash] ||
        source.loaderPaths[id] ||
        (source === ctx.resumed && source.url.pathname)) === path &&
      (reload
        ? loader.__cacheControl === 'immutable'
        : !forceReload && hasSameListedSearch(source.url, pageUrl, loader.__search));
    const keep = shared && isLoadedFor(current) && (!next || isLoadedFor(next));
    const prefetch = prefetches?.get(loader);
    let request = current.loaders.get(id);
    if (!keep) {
      if (shared && signal) {
        _loadReaders(shared);
      }
      const load =
        signal &&
        (() => fetchLoaderRequest(id, page, ctx, loader.__search, signal, false, prefetch));
      (page.loaderUpdates ??= new Map()).set(id, { loader, load });
      request =
        loader.__blocking || prefetch || (shared && loader.__cacheControl !== 'immutable')
          ? load?.()
          : undefined;
    }
    if (request) {
      page.loaders.set(id, request);
    }
    if (signal && loader.__blocking) {
      blocking.push([id, keep ? current : page]);
    } else {
      request?.catch(() => {});
    }
  }

  const waitForLoaders = async (signal: AbortSignal) => {
    for (;;) {
      const requests = blocking.map(([id]) => page.loaders.get(id));
      let responses;
      let failure: unknown;
      try {
        responses = await wrapWithAbort(Promise.all(requests), signal);
      } catch (error) {
        signal.throwIfAborted();
        failure = error;
      }
      // A retained loader may refresh while another loader is pending.
      let refreshed = false;
      for (const [id, source] of blocking) {
        const latest = source.loaders.get(id);
        if (latest !== page.loaders.get(id)) {
          refreshed = true;
          if (latest) {
            page.loaders.set(id, latest);
          } else {
            page.loaders.delete(id);
          }
        }
      }
      if (!refreshed) {
        if (!responses) {
          throw failure;
        }
        for (let i = 0; i < blocking.length; i++) {
          const update = page.loaderUpdates?.get(blocking[i][0]);
          if (update) {
            update.response = responses[i];
          }
        }
        return responses.find((response) => response?.r || response?.e);
      }
    }
  };

  return {
    page,
    loaders,
    blocking: signal && blocking.length ? waitForLoaders(signal) : undefined,
  };
}

/** The visible page keeps its values until the view shows. */
export function commitPageLoaders(
  router: LoaderRouter,
  ctx: ClientRouteLoaderCtx,
  page: LoaderPage,
  view?: _PendingView
) {
  const updates = page.loaderUpdates;
  for (const [id, update] of updates ?? []) {
    const current = router.loaderSignals.get(id);
    const info = { request: page.loaders.get(id), page };
    if (current && view) {
      update.view = view;
      view.run(() => current.invalidate(info));
    } else {
      ensureRouteLoaderSignal(update.loader, router.loaderSignals, ctx).invalidate(info);
    }
  }
  page.loaderUpdates = undefined;
  return updates;
}

/** Drops the loaders of the page that was replaced or cancelled. */
export function finalizePageLoaders(router: LoaderRouter, ctx: ClientRouteLoaderCtx) {
  const { current, loaderSignals } = router;
  if (ctx.resumed !== current) {
    ctx.resumed = undefined;
  }
  for (const [id, signal] of loaderSignals) {
    if (!current.loaderPaths[id]) {
      (signal as _AsyncSignalImpl<unknown>).$dispose();
      loaderSignals.delete(id);
    }
  }
  ctx.loaderPaths = Object.fromEntries(
    [...loaderSignals.keys()].map((id) => [id, current.loaderPaths[id]])
  );
}

export function refreshPageLoaders(router: LoaderRouter, forceIds?: readonly string[]) {
  for (const [id, signal] of router.loaderSignals) {
    if (router.pending?.phase === 'settling' && !router.current.loaderPaths[id]) {
      continue;
    }
    if (!forceIds || forceIds.includes(id)) {
      signal.invalidate(true);
    } else if (!isImmutableLoader(id)) {
      signal.invalidate();
    }
  }
}

export const ensureRouteLoaderSignal = (
  loader: LoaderInternal,
  loaderSignals: RouteLoaderState,
  routeLoaderCtx: ClientRouteLoaderCtx,
  requestEv?: RequestEvent
) => {
  if (loader.__cacheControl === 'immutable') {
    immutableLoaderIds.add(loader.__id);
  }
  const id = loader.__id;
  let signal = loaderSignals.get(id);
  if (!signal) {
    const ev =
      requestEv ?? (isServer ? useServerData<QwikRouterEnvData>('qwikrouter')?.ev : undefined);
    // No component owns a shared loader signal.
    signal = _invoke(
      undefined,
      createRouteLoaderSignal,
      loader,
      routeLoaderCtx,
      ev,
      _getContextContainer()
    );
    loaderSignals.set(id, signal);
  }
  return signal;
};

export const ensureRouteLoaderSignals = (
  mods: readonly (RouteModule | undefined)[],
  loaderSignals: RouteLoaderState,
  routeLoaderCtx: ClientRouteLoaderCtx,
  requestEv?: RequestEvent
) => {
  const loaders = getModuleRouteLoaders(mods);
  for (let i = 0; i < loaders.length; i++) {
    ensureRouteLoaderSignal(loaders[i], loaderSignals, routeLoaderCtx, requestEv);
  }
  return loaders;
};

/**
 * Inject a pre-loaded value into a ComputedSignal while preserving subscriptions. Delegates to the
 * core helper which calls `invalidate({__v})` + `$computeIfNeeded$()` so the compute function runs
 * synchronously and returns the pre-loaded value without fetching. Must go through the core helper
 * because `$computeIfNeeded$` is mangled in core builds and not directly callable from this
 * package.
 */
export const setLoaderSignalValue = (signal: ComputedSignal<unknown>, value: unknown) => {
  _injectAsyncSignalValue(signal, value);
};

export const resolveRouteLoaderByHash = (
  routeLoaders: readonly LoaderInternal[],
  loaderId: string
) => {
  return routeLoaders.find((loader) => matchesRouteLoaderId(loader, loaderId));
};

export const matchesRouteLoaderId = (loader: LoaderInternal, loaderId: unknown): boolean => {
  return (
    typeof loaderId === 'string' &&
    (loader.__id === loaderId || (isDev && loader.__qrl.getHash() === loaderId))
  );
};

/** Run a loader and return its raw value. Errors/redirects propagate as exceptions. */
export const getRouteLoaderData = async (
  loaderQrl: QRL<(event: RequestEventLoader) => unknown>,
  validators: DataValidator[] | undefined,
  requestEv: RequestEvent
) => {
  const loaderRequestEv = requestEv as unknown as RequestEventLoader;

  const result = await runValidators(requestEv, validators, undefined);
  if (!result.success) {
    return loaderRequestEv.fail(result.status ?? 500, result.error);
  }
  const resolved = await loaderQrl.call(
    loaderRequestEv as unknown as ServerRequestEventLoader,
    loaderRequestEv
  );
  const value = typeof resolved === 'function' ? resolved() : resolved;
  throwIfControlFlowSignal(value);
  if (isDev) {
    verifySerializable(value, loaderQrl);
  }
  return value;
};

export const loadRouteLoaderByQrl = (
  loaderId: string,
  loaderQrl: QRL<(event: RequestEventLoader) => unknown>,
  validators: DataValidator[] | undefined,
  requestEv: RequestEvent
) => {
  const values = getRouteLoaderValues(requestEv);
  if (loaderId in values) {
    return Promise.resolve(values[loaderId]);
  }

  const promises = getRouteLoaderPromises(requestEv);
  let promise = promises[loaderId];
  if (!promise) {
    promise = getRouteLoaderData(loaderQrl, validators, requestEv).then(
      (value) => {
        values[loaderId] = value;
        return value;
      },
      (err) => {
        delete promises[loaderId];
        throw err;
      }
    );
    promises[loaderId] = promise;
  }
  return promise;
};

/** @internal */
export const getLoaderRequestEvent = (
  loader: LoaderInternal,
  requestEv: RequestEvent
): RequestEvent => {
  let rootRequestEv: RequestEvent = requestEv.sharedMap.get(REQUEST_ROUTE_LOADER_ROOT_EVENT);
  if (!rootRequestEv) {
    // Store the original request for child loaders
    rootRequestEv = requestEv;
    requestEv.sharedMap.set(REQUEST_ROUTE_LOADER_ROOT_EVENT, rootRequestEv);
  }

  const url = new URL(rootRequestEv.url);
  const pathname = globalThis.__STRICT_LOADERS__
    ? getRouteLoaderCtx(rootRequestEv).loaderPaths[loader.__id] || rootRequestEv.url.pathname
    : rootRequestEv.url.pathname;
  const filteredSearch = loader.__search
    ? filterSearchParams(url.searchParams, loader.__search)
    : rootRequestEv.url.search;
  const isSameUrl =
    pathname === rootRequestEv.url.pathname && filteredSearch === rootRequestEv.url.search;
  const params = globalThis.__STRICT_LOADERS__
    ? (getRouteLoaderParams(rootRequestEv)[loader.__id] ??
      (pathname === rootRequestEv.url.pathname ? rootRequestEv.params : {}))
    : rootRequestEv.params;
  if (isSameUrl && params === rootRequestEv.params) {
    return rootRequestEv;
  }

  let events: Map<string, RequestEvent> = rootRequestEv.sharedMap.get(REQUEST_ROUTE_LOADER_EVENTS);
  if (!events) {
    events = new Map();
    rootRequestEv.sharedMap.set(REQUEST_ROUTE_LOADER_EVENTS, events);
  }

  // Layouts sharing an endpoint can have different params.
  const eventKey = `${pathname}\n${filteredSearch}\n${params === rootRequestEv.params ? '' : loader.__id}`;
  let loaderRequestEv = events.get(eventKey);
  if (!loaderRequestEv) {
    url.pathname = pathname;
    url.search = filteredSearch;
    // Actions may have already consumed the original request body.
    const request = new Request(url, {
      method: rootRequestEv.request.method,
      headers: rootRequestEv.request.headers,
      signal: rootRequestEv.request.signal,
    });
    loaderRequestEv = Object.create(rootRequestEv, {
      originalUrl: {
        value: isSameUrl ? rootRequestEv.originalUrl : new URL(url),
        enumerable: true,
      },
      params: {
        value: params,
        enumerable: true,
      },
      pathname: {
        get: () => url.pathname,
        enumerable: true,
      },
      query: {
        get: () => url.searchParams,
        enumerable: true,
      },
      request: {
        value: request,
        enumerable: true,
      },
      url: {
        value: url,
        enumerable: true,
      },
    }) as RequestEvent;
    events.set(eventKey, loaderRequestEv);
  }
  return loaderRequestEv;
};

/**
 * View of a request event whose response controls (status/headers/redirect/error/fail/cacheControl)
 * are captured locally, so a streamed loader's status/redirect/error surfaces on its own signal
 * instead of mutating the page response. The originals also call `check()`, which throws once SSR
 * streaming has started — a streamed loader must fail on its signal, not crash. The methods that
 * answer the request throw, for the same reason.
 */
const detachResponseFromEvent = (requestEv: RequestEvent): RequestEvent => {
  let status = 200;
  const headers = new Headers();
  const cannotAnswer = {
    value: () => {
      throw new Error(
        'A streamed loader cannot answer the page request. Set `blocking: true` on it.'
      );
    },
    enumerable: true,
  };
  return Object.create(requestEv, {
    json: cannotAnswer,
    html: cannotAnswer,
    text: cannotAnswer,
    send: cannotAnswer,
    getWritableStream: cannotAnswer,
    exit: cannotAnswer,
    rewrite: cannotAnswer,
    headers: { value: headers, enumerable: true },
    status: {
      value: (statusCode?: number) => {
        if (typeof statusCode === 'number') {
          status = statusCode;
        }
        return status;
      },
      enumerable: true,
    },
    error: {
      value: (statusCode: number, message: unknown) => {
        status = statusCode;
        return new ServerError(statusCode, message);
      },
      enumerable: true,
    },
    redirect: {
      value: (statusCode: number, url: string) => {
        status = statusCode;
        if (url) {
          headers.set('Location', url);
        }
        return new RedirectMessage();
      },
      enumerable: true,
    },
    fail: {
      value: (statusCode: number, data: Record<string, unknown>) => {
        status = statusCode;
        return { failed: true, ...data };
      },
      enumerable: true,
    },
    // A background loader cannot set the page's cache headers.
    cacheControl: { value: () => {}, enumerable: true },
  }) as RequestEvent;
};

export const loadRouteLoader = (loader: LoaderInternal, requestEv: RequestEvent) => {
  const loaderEv = getLoaderRequestEvent(loader, requestEv);
  return loadRouteLoaderByQrl(
    loader.__id,
    loader.__qrl,
    loader.__validators,
    // A streamed loader must not touch the page response.
    loader.__blocking ? loaderEv : detachResponseFromEvent(loaderEv)
  );
};

/** Run a loader and wrap the result in a LoaderResponse envelope. Catches redirects/errors. */
export const getRouteLoaderResponse = async (
  loaderQrl: QRL<(event: RequestEventLoader) => unknown>,
  validators: DataValidator[] | undefined,
  requestEv: RequestEvent
): Promise<LoaderResponse> => {
  try {
    // A fail() result is plain data ({ failed: true, ... }); only thrown errors use `e`.
    const value = await getRouteLoaderData(loaderQrl, validators, requestEv);
    return { d: value };
  } catch (err) {
    if (err instanceof RedirectMessage) {
      const location = requestEv.headers.get('Location') || '/';
      requestEv.headers.delete('Location');
      return { r: location };
    }
    if (err instanceof ServerError) {
      return { e: err };
    }
    throw err;
  }
};

/**
 * A hoisted function declaration on purpose: the app's route modules call `routeLoaderQrl` at their
 * own eval, and a bundle may execute them before this module, where a `const` binding would throw a
 * TDZ ReferenceError.
 *
 * @internal
 */
export function routeLoaderQrl(
  loaderQrl: QRL<(event: RequestEventLoader) => unknown>,
  ...rest: (LoaderOptions | DataValidator)[]
): LoaderInternal {
  const { id, validators, serializationStrategy, cacheControl, eTag, cacheKey, search, blocking } =
    getLoaderOptions(rest);

  function loader() {
    const routeLoaderCtx = _resolveContextWithoutSequentialScope(RouteLoaderCtxContext)!;
    const loaderSignals = _resolveContextWithoutSequentialScope(RouteStateContext)!;
    const signal = ensureRouteLoaderSignal(loader, loaderSignals, routeLoaderCtx);
    void signal.promise();
    return signal;
  }

  loader.__brand = 'server_loader' as const;
  loader.__qrl = loaderQrl;
  loader.__validators = validators;
  loader.__id = id ?? loaderQrl.getHash();
  loader.__serializationStrategy = serializationStrategy;
  loader.__cacheControl = cacheControl;
  loader.__eTag = eTag;
  loader.__cacheKey = cacheKey;
  loader.__search = search;
  loader.__blocking = blocking;
  Object.freeze(loader);
  return loader;
}

/**
 * Define a route loader that fetches data before the route renders.
 *
 * Route loaders run on the server during SSR and return data as a `ComputedSignal`. On the client,
 * loaders automatically re-fetch when the route changes (SPA navigation). Each loader gets its own
 * JSON endpoint (`q-loader-{id}.{hash}.json`), so only the loaders present on the target route are
 * fetched.
 *
 * **Important:** Route loader data uses Qwik's custom serialization format, not standard JSON. This
 * means the data supports features like circular references, Dates, and other non-JSON types, but
 * it cannot be consumed by external clients expecting plain JSON.
 *
 * ## Options
 *
 * - `search: string[]`: Allowlist of URL search params the loader depends on. Only listed params are
 *   sent in the request and changes to other params are ignored. During SSR and loader JSON
 *   requests, the loader's request event is filtered to those params too. `search: []` means no
 *   search params are sent and only route path changes trigger a re-fetch.
 * - `eTag`: Enable ETag-based caching. Can be `true` (auto-hash), a string, or a function.
 * - `cacheControl`: Cache-Control for loader JSON responses; the browser HTTP cache controls
 *   client-side freshness. `'immutable'` additionally lets SSG write the loader file.
 *
 * The `strictLoaders` Vite plugin option applies `search: []` globally for all loaders that don't
 * specify an explicit `search` option.
 *
 * @public
 */
export const routeLoader$: LoaderConstructor = /*#__PURE__*/ implicit$FirstArg(
  routeLoaderQrl as LoaderConstructorQRL
);

async function runValidators(
  requestEv: RequestEvent,
  validators: DataValidator[] | undefined,
  data: unknown
) {
  let lastResult: ValidatorReturn = {
    success: true,
    data,
  };
  if (validators) {
    for (let i = 0; i < validators.length; i++) {
      const validator = validators[i];
      lastResult = await validator.validate(requestEv, data);
      if (!lastResult.success) {
        return lastResult;
      }
      data = lastResult.data;
    }
  }
  return lastResult;
}

function verifySerializable(data: any, qrl: QRL) {
  try {
    _verifySerializable(data, undefined);
  } catch (error: any) {
    if (error instanceof Error && qrl.dev) {
      (error as any).loc = qrl.dev;
    }
    throw error;
  }
}
