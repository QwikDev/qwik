import { inlinedQrl, isDev, type QRL } from '@qwik.dev/core';
import { _verifySerializable } from '@qwik.dev/core/internal';
import { _serialize } from '@qwik.dev/core/internal/serializer';
import type { Render, RenderToStreamResult, RenderToStringResult } from '@qwik.dev/core/server';
import type {
  ActionInternal,
  ContentModule,
  DataValidator,
  DocumentHeadProps,
  JSONObject,
  LoadedRoute,
  LoaderInternal,
  PageModule,
  ResolveSyncValue,
  RouteModule,
  ValidatorReturn,
} from '../../runtime/src/types';
import {
  clearRouteLoaderData,
  getRouteLoaderValues,
  loadRouteLoader,
  matchesRouteLoaderId,
} from '../../runtime/src/route-loaders';
import { ensureSlash } from '../../utils/pathname';
import { performETagMatch, hash, normalizeETag, setETagHeader } from './etag-hash';
import {
  getRequestMode,
  RequestEvCaughtError,
  RequestEvETagCacheKey,
  RequestEvHttpStatusMessage,
  RequestEvManifestHash,
  RequestEvShareServerTiming,
  RequestEvSharedActionFormData,
  RequestEvSharedActionId,
  RequestRouteName,
  type RequestEventInternal,
} from './request-event-core';
import { loaderHandler, setRouteLoaderData } from './handlers/loader-handler';
import { jsonRequestWrapper, resolveLoaderPagePathname } from './handlers/json-request-wrapper';
import { actionHandler } from './handlers/action-handler';
import { routeResolveHandler } from './handlers/route-resolve-handler';
import { IsQLoader, IsQRoute, QLoaderId } from './request-path';
import { isStaticPath } from './static-paths';
import type { ErrorCodes, RequestEvent, RequestEventBase, RequestHandler } from './types';
import { QACTION_KEY, QFN_KEY } from '../../runtime/src/constants';
import { resolveRouteConfig } from '../../runtime/src/head';
import {
  defaultSsrCacheKey,
  getCachedSsr,
  MAX_CACHE_SIZE,
  resolveCacheKey,
  resolveETag,
  setCachedSsr,
} from './etag';
import { HttpStatus } from './http-status-codes';
import { getQwikRouterServerData } from './response-page';
import { encoder } from './request-utils';
import { ServerError, throwIfControlFlowSignal } from './server-error';

const loadHttpError = () => import('../../runtime/src/http-error');

function createResolveRequestHandlers() {
  const resolveRequestHandlers = (
    serverPlugins: RouteModule[] | undefined,
    route: LoadedRoute,
    method: string,
    checkOrigin: boolean | 'lax-proto',
    renderHandler: RequestHandler
  ) => {
    const routeLoaders: LoaderInternal[] = [];
    const routeActions: ActionInternal[] = [];

    const requestHandlers: RequestHandler[] = [];

    const isPageRoute = !!isLastModulePageRoute(route.$mods$);

    if (isPageRoute) {
      /**
       * JSON request wrapper must be before all middleware so it can rewrite the URL and catch
       * redirects/errors from plugin/route middleware via try/catch on next()
       */
      requestHandlers.push(jsonRequestWrapper());
      requestHandlers.push(serverErrorMiddleware(route, renderHandler));
    }

    if (!isPageRoute) {
      const notFoundLoaderHandler = loaderHandler([]);
      const loaderJsonWrapper = jsonRequestWrapper();
      requestHandlers.push(
        // A loader request whose page path header names an endpoint is never the client's.
        (requestEv) =>
          resolveLoaderPagePathname(requestEv.request, requestEv.url.pathname)
            ? notFoundLoaderHandler(requestEv)
            : undefined,
        // Layout loaders can live at an endpoint's path, e.g. when `/` redirects.
        (requestEv) =>
          requestEv.sharedMap.has(IsQLoader) ? loaderJsonWrapper(requestEv) : undefined
      );
    }

    if (serverPlugins) {
      _resolveRequestHandlers(
        routeLoaders,
        routeActions,
        requestHandlers,
        serverPlugins,
        isPageRoute,
        method
      );
    }

    if (!route.$notFound$ && isPageRoute && (method === 'POST' || method === 'GET')) {
      requestHandlers.push(runServerFunction);
    }

    if (isPageRoute) {
      // Route middleware must not run for a URL that gets redirected.
      requestHandlers.push(route.$notFound$ ? fixStaticTrailingSlash : fixTrailingSlash);
    }

    const routeModules = route.$mods$;
    const pluginLoaderCount = routeLoaders.length;
    const routeLoaderEnds: number[] = [];
    _resolveRequestHandlers(
      routeLoaders,
      routeActions,
      requestHandlers,
      routeModules,
      // An endpoint route also collects its layouts' loaders.
      true,
      method,
      isPageRoute ? 'page' : 'endpoint',
      routeLoaderEnds
    );

    if (!isPageRoute) {
      // After middleware, so its rewrites and guards apply.
      requestHandlers.push(routeResolveHandler(true), loaderHandler(routeLoaders, route));
    }
    const routeName = route.$routeName$;
    if (
      checkOrigin &&
      (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE')
    ) {
      if (checkOrigin === 'lax-proto') {
        requestHandlers.unshift(csrfLaxProtoCheckMiddleware);
      } else {
        requestHandlers.unshift(csrfCheckMiddleware);
      }
    }

    if (isPageRoute) {
      // Per-loader handler: returns JSON with metadata and exits if IsQLoader is set
      requestHandlers.push(routeResolveHandler());
      requestHandlers.push(loaderHandler(routeLoaders, route, pluginLoaderCount, routeLoaderEnds));
      // Per-action handler: returns JSON and exits if IsQAction + Accept: json
      requestHandlers.push(actionHandler(routeActions));
    }

    if (isPageRoute) {
      requestHandlers.push((ev) => {
        ev.sharedMap.set(RequestRouteName, routeName);
      });
      requestHandlers.push(actionsMiddleware(routeActions));
      requestHandlers.push(loadersMiddleware(routeLoaders, route));
      requestHandlers.push(eTagMiddleware(route));
      requestHandlers.push(renderHandler);
    }

    return requestHandlers;
  };

  function _resolveRequestHandlers(
    routeLoaders: LoaderInternal[],
    routeActions: ActionInternal[],
    requestHandlers: RequestHandler[],
    routeModules: RouteModule[],
    collectActions: boolean,
    method: string,
    lastModule?: 'page' | 'endpoint',
    routeLoaderEnds?: number[]
  ) {
    for (let i = 0; i < routeModules.length; i++) {
      const routeModule = routeModules[i];
      const isLast = i === routeModules.length - 1;
      const moduleHandlers = getModuleRequestHandlers(
        routeModule,
        method,
        lastModule === 'endpoint' && isLast
      );
      // In a page route, the last route module is the exact page/index module.
      const shouldGuardPageHandlers = lastModule === 'page' && isLast;
      requestHandlers.push(
        ...(shouldGuardPageHandlers
          ? moduleHandlers.map((handler) => guardPageHandlerForLoader(routeModule, handler))
          : moduleHandlers)
      );

      if (collectActions) {
        for (const module of Object.values(routeModule)) {
          if (typeof module === 'function') {
            if (module.__brand === 'server_loader') {
              routeLoaders.push(module as LoaderInternal);
            } else if (module.__brand === 'server_action') {
              routeActions.push(module as ActionInternal);
            }
          }
        }
        routeLoaderEnds?.push(routeLoaders.length);
      }
    }
  }

  function getModuleRequestHandlers(
    routeModule: RouteModule,
    method: string,
    skipRouteAndLoaderRequests = false
  ): RequestHandler[] {
    const handlers: RequestHandler[] = [];
    addRequestHandlers(handlers, routeModule.onRequest);

    let methodReqHandler: RequestHandler | RequestHandler[] | undefined;
    switch (method) {
      case 'GET': {
        methodReqHandler = routeModule.onGet;
        break;
      }
      case 'POST': {
        methodReqHandler = routeModule.onPost;
        break;
      }
      case 'PUT': {
        methodReqHandler = routeModule.onPut;
        break;
      }
      case 'PATCH': {
        methodReqHandler = routeModule.onPatch;
        break;
      }
      case 'DELETE': {
        methodReqHandler = routeModule.onDelete;
        break;
      }
      case 'OPTIONS': {
        methodReqHandler = routeModule.onOptions;
        break;
      }
      case 'HEAD': {
        methodReqHandler = routeModule.onHead;
        break;
      }
    }

    if (!skipRouteAndLoaderRequests) {
      addRequestHandlers(handlers, methodReqHandler);
      return handlers;
    }
    // Route and loader requests must not run an endpoint, e.g. a GET /logout/ on hover.
    const methodHandlers: RequestHandler[] = [];
    addRequestHandlers(methodHandlers, methodReqHandler);
    for (const handler of methodHandlers) {
      handlers.push((requestEv) =>
        requestEv.sharedMap.has(IsQRoute) || requestEv.sharedMap.has(IsQLoader)
          ? undefined
          : handler(requestEv)
      );
    }
    return handlers;
  }

  function addRequestHandlers(
    handlers: RequestHandler[],
    handler: RequestHandler | RequestHandler[] | undefined
  ) {
    if (typeof handler === 'function') {
      handlers.push(handler);
    } else if (Array.isArray(handler)) {
      handlers.push(...handler);
    }
  }

  function guardPageHandlerForLoader(
    routeModule: RouteModule,
    handler: RequestHandler
  ): RequestHandler {
    return (requestEv) => {
      if (requestEv.sharedMap.has(IsQLoader)) {
        const loaderId = requestEv.sharedMap.get(QLoaderId);
        if (!moduleHasLoader(routeModule, loaderId)) {
          return;
        }
      }
      return handler(requestEv);
    };
  }

  function moduleHasLoader(routeModule: RouteModule, loaderId: unknown): boolean {
    if (typeof loaderId !== 'string') {
      return false;
    }
    for (const value of Object.values(routeModule)) {
      if (
        checkBrand(value, 'server_loader') &&
        matchesRouteLoaderId(value as LoaderInternal, loaderId)
      ) {
        return true;
      }
    }
    return false;
  }

  const checkBrand = (obj: any, brand: string) => {
    return obj && typeof obj === 'function' && obj.__brand === brand;
  };

  function actionsMiddleware(routeActions: ActionInternal[]): RequestHandler {
    return async (requestEvent: RequestEvent) => {
      const requestEv = requestEvent as RequestEventInternal;
      if (requestEv.headersSent) {
        requestEv.exit();
        return;
      }
      const { method } = requestEv;
      if (isDev && method === 'GET') {
        if (requestEv.query.has(QACTION_KEY)) {
          console.warn(
            'Seems like you are submitting a Qwik Action via GET request. Qwik Actions should be submitted via POST request.\nMake sure your <form> has method="POST" attribute, like this: <form method="POST">'
          );
        }
      }
      if (method === 'POST') {
        const selectedActionId = requestEv.query.get(QACTION_KEY);
        if (selectedActionId) {
          const serverActionsMap = globalThis._qwikActionsMap as
            | Map<string, ActionInternal>
            | undefined;
          const action =
            routeActions.find((action) => action.__id === selectedActionId) ??
            serverActionsMap?.get(selectedActionId);
          if (action) {
            requestEv.sharedMap.set(RequestEvSharedActionId, selectedActionId);
            const data = await requestEv.parseBody();
            if (!data || typeof data !== 'object') {
              throw new Error(
                `Expected request data for the action id ${selectedActionId} to be an object`
              );
            }
            const result = await runValidators(requestEv, action.__validators, data);
            let actionResult: unknown;
            if (!result.success) {
              actionResult = requestEv.fail(result.status ?? 500, result.error);
            } else {
              const actionResolved = isDev
                ? await measure(requestEv, action.__qrl.getHash(), () =>
                    action.__qrl.call(requestEv, result.data as JSONObject, requestEv)
                  )
                : await action.__qrl.call(requestEv, result.data as JSONObject, requestEv);
              throwIfControlFlowSignal(actionResolved);
              if (isDev) {
                verifySerializable(actionResolved, action.__qrl);
              }
              actionResult = actionResolved;
            }
            requestEv.sharedMap.set('@actionResult', actionResult);
          }
        }
      }
    };
  }

  function loadersMiddleware(routeLoaders: LoaderInternal[], route: LoadedRoute): RequestHandler {
    return (requestEvent: RequestEvent) => {
      const requestEv = requestEvent as RequestEventInternal;
      if (requestEv.headersSent) {
        requestEv.exit();
        return;
      }
      if (routeLoaders.length === 0) {
        return;
      }
      setRouteLoaderData(requestEv, routeLoaders, route);

      // Start every loader concurrently. Blocking loaders are awaited before SSR so a
      // redirect/error short-circuits the response; the first one in route order wins. Streamed
      // loaders resolve in the background and only surface when their `.value` is read.
      let allBlockingLoaders: Promise<void> | undefined;
      for (let i = 0; i < routeLoaders.length; i++) {
        const loader = routeLoaders[i];
        const promise = loadRouteLoader(loader, requestEv);
        // Handle every rejection so a background loader can't crash the request.
        promise.catch(() => {});
        if (loader.__blocking) {
          // Chain the promises so a thrown error is handled in route order
          // Note: status changes are last-writer wins, but that's fine
          allBlockingLoaders = (
            allBlockingLoaders ? allBlockingLoaders.then(() => promise) : promise
          ) as Promise<void>;
        }
      }
      return allBlockingLoaders;
    };
  }

  function eTagMiddleware(route: LoadedRoute): RequestHandler {
    return (requestEv: RequestEvent) => {
      if (requestEv.headersSent) {
        return;
      }
      if (requestEv.method !== 'GET') {
        return;
      }

      const mods = route.$mods$ as ContentModule[];
      const hasCachingConfig = mods.some((m) => {
        if (!m) {
          return false;
        }
        if (m.routeConfig) {
          return (
            typeof m.routeConfig === 'function' ||
            m.routeConfig.eTag !== undefined ||
            m.routeConfig.cacheKey !== undefined
          );
        }
        const page = m as PageModule;
        return page.eTag !== undefined || page.cacheKey !== undefined;
      });
      if (!hasCachingConfig) {
        return;
      }

      const loaderValues = getRouteLoaderValues(requestEv);
      const getData = ((loaderOrAction: any) => {
        const id = loaderOrAction.__id;
        if (loaderOrAction.__brand === 'server_loader') {
          if (!(id in loaderValues)) {
            throw new Error('Loader not executed for this request.');
          }
          return loaderValues[id];
        }
        return requestEv.sharedMap.get(RequestEvSharedActionId) === id
          ? requestEv.sharedMap.get('@actionResult')
          : undefined;
      }) as ResolveSyncValue;

      const routeLocation = {
        params: requestEv.params,
        url: requestEv.url,
        isNavigating: false as const,
        prevUrl: undefined,
      };

      const status = requestEv.status();
      const config = resolveRouteConfig(getData, routeLocation, mods, '', status);

      const headProps: DocumentHeadProps = {
        head: config.head,
        status,
        withLocale: (fn) => fn(),
        resolveValue: getData,
        ...routeLocation,
      };

      const resolvedETag = resolveETag(config.eTag, headProps);
      const normalizedETag = resolvedETag !== null ? normalizeETag(resolvedETag) : '';
      if (normalizedETag && performETagMatch(requestEv as RequestEventInternal, normalizedETag)) {
        return;
      }

      if (MAX_CACHE_SIZE <= 0) {
        return;
      }
      const cacheKey = resolveCacheKey(
        config.cacheKey,
        defaultSsrCacheKey,
        requestEv,
        normalizedETag
      );
      if (!cacheKey) {
        return;
      }

      const cached = getCachedSsr(cacheKey);
      if (cached) {
        requestEv.headers.set('Content-Type', 'text/html; charset=utf-8');
        requestEv.headers.set('X-SSR-Cache', 'HIT');
        // Serve the eTag stored with the cache entry; only check If-None-Match if pre-render
        // didn't already (a pre-render eTag was checked above; here it's the cached one).
        if (!normalizedETag) {
          if (performETagMatch(requestEv as RequestEventInternal, cached.eTag)) {
            return;
          }
        } else {
          // Pre-render eTag was set; either it differs from the cached one (re-set to match cache)
          // or they match (idempotent).
          setETagHeader(requestEv as RequestEventInternal, cached.eTag);
        }
        requestEv.send(status as any, cached.body);
        return;
      }

      requestEv.sharedMap.set(RequestEvETagCacheKey, { key: cacheKey, eTag: normalizedETag });
    };
  }

  function serverErrorMiddleware(
    route: LoadedRoute,
    renderHandler: RequestHandler
  ): RequestHandler {
    return async (requestEv: RequestEvent) => {
      try {
        await requestEv.next();
      } catch (e) {
        if (!(e instanceof ServerError) || requestEv.headersSent) {
          throw e;
        }

        const accept = requestEv.request.headers.get('Accept');
        if (accept && !accept.includes('text/html')) {
          throw e;
        }

        const status = e.status as number;
        requestEv.status(status);
        requestEv.headers.set('Cache-Control', 'no-store');

        // $errorLoader$ is the error boundary's chain, rendered as-is — a bare error.tsx in its
        // layouts, `error!.tsx` standalone. Undefined → built-in fallback.
        const errorLoader = route.$errorLoader$;
        route.$mods$ = errorLoader
          ? ((await Promise.all(errorLoader.map((load) => load()))) as RouteModule[])
          : [(await loadHttpError()) as RouteModule];

        requestEv.sharedMap.set(
          RequestEvHttpStatusMessage,
          typeof e.data === 'string' ? e.data : 'Server Error'
        );
        clearErrorResponseData(requestEv);

        await renderHandler(requestEv);
      }
    };
  }

  function clearErrorResponseData(requestEv: RequestEvent) {
    clearRouteLoaderData(requestEv);
    requestEv.sharedMap.delete(RequestEvSharedActionId);
    requestEv.sharedMap.delete(RequestEvSharedActionFormData);
    requestEv.sharedMap.delete('@actionResult');
    // The error document must never read or write the page's SSR cache entry.
    requestEv.sharedMap.delete(RequestEvETagCacheKey);
  }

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
      for (const validator of validators) {
        if (isDev) {
          lastResult = await measure(requestEv, `validator$`, () =>
            validator.validate(requestEv, data)
          );
        } else {
          lastResult = await validator.validate(requestEv, data);
        }
        if (!lastResult.success) {
          return lastResult;
        } else {
          data = lastResult.data;
        }
      }
    }
    return lastResult;
  }

  function isAsyncIterator(obj: unknown): obj is AsyncIterable<unknown> {
    return obj ? typeof obj === 'object' && Symbol.asyncIterator in obj : false;
  }

  async function runServerFunction(ev: RequestEvent) {
    const serverFnHash = ev.query.get(QFN_KEY);
    if (
      serverFnHash &&
      ev.request.headers.get('X-QRL') === serverFnHash &&
      ev.request.headers.get('Content-Type') === 'application/qwik-json'
    ) {
      ev.exit();
      try {
        await inlinedQrl(null, serverFnHash).resolve();
      } catch {
        throw ev.error(500, 'Invalid request');
      }
      const data = (await ev.parseBody()) as
        | [args?: unknown[] | undefined, ...captured: unknown[]]
        | undefined;
      if (!Array.isArray(data) || !(Array.isArray(data[0]) || data[0] === undefined)) {
        throw ev.error(500, 'Invalid request');
      }
      const qrl = inlinedQrl(null, serverFnHash, data.slice(1));
      let result: unknown;
      try {
        if (isDev) {
          result = await measure(ev, `server_${serverFnHash}`, () =>
            (qrl as Function).apply(ev, data[0])
          );
        } else {
          result = await (qrl as Function).apply(ev, data[0]);
        }
      } catch (err) {
        if (err instanceof ServerError) {
          throw ev.error(err.status as ErrorCodes, err.data);
        }
        console.error(`Server function ${serverFnHash} failed:`, err);
        throw ev.error(500, 'Invalid request');
      }
      throwIfControlFlowSignal(result);
      if (isAsyncIterator(result)) {
        await streamServerFunctionResult(ev, result, qrl);
      } else {
        verifySerializable(result, qrl);
        ev.headers.set('Content-Type', 'application/qwik-json');
        const message = await _serialize(result);
        ev.send(200, message);
      }
      return;
    }
  }

  async function streamServerFunctionResult(
    ev: RequestEvent,
    result: AsyncIterable<unknown>,
    qrl: QRL
  ) {
    ev.headers.set('Content-Type', 'text/qwik-json-stream');
    const writable = ev.getWritableStream();
    const stream = writable.getWriter();
    for await (const item of result) {
      if (isDev) {
        verifySerializable(item, qrl);
      }
      const message = await _serialize(item);
      if (ev.signal.aborted) {
        break;
      }
      // Swallow rejection: writable may be errored by a client disconnect.
      await stream.write(encoder.encode(`${message}\n`)).catch((err) => {
        if (isDev) {
          console.error(`Server function ${qrl.getSymbol()} stream write failed:`, err);
        }
      });
    }
    await stream.close().catch((err) => {
      if (isDev) {
        console.error(`Server function ${qrl.getSymbol()} stream close failed:`, err);
      }
    });
  }

  function fixTrailingSlash(ev: RequestEvent) {
    // Loader and action requests stay on the path the client sent.
    if (ev.internalRequest) {
      return;
    }
    const { basePathname, originalUrl } = ev;
    const { pathname, search } = originalUrl;

    if (!pathname.startsWith('/') || pathname.startsWith('//')) {
      return;
    }

    if (pathname !== basePathname && !pathname.endsWith('.html')) {
      if (!globalThis.__NO_TRAILING_SLASH__) {
        if (!pathname.endsWith('/')) {
          throw ev.redirect(HttpStatus.MovedPermanently, ensureSlash(pathname) + search);
        }
      } else {
        if (pathname.endsWith('/')) {
          throw ev.redirect(
            HttpStatus.MovedPermanently,
            pathname.slice(0, pathname.length - 1) + search
          );
        }
      }
    }
  }

  /**
   * Prerendered pages are pruned from the production server route plan, so a request missing the
   * canonical trailing slash lands here as not found. Redirect it when the canonical path was
   * prerendered, and leave a genuine 404 alone.
   */
  function fixStaticTrailingSlash(ev: RequestEvent) {
    const canonicalUrl = new URL(ev.originalUrl);
    canonicalUrl.pathname = globalThis.__NO_TRAILING_SLASH__
      ? canonicalUrl.pathname.replace(/\/$/, '')
      : ensureSlash(canonicalUrl.pathname);
    if (isStaticPath(ev.request.method, canonicalUrl)) {
      fixTrailingSlash(ev);
    }
  }

  function verifySerializable(data: any, qrl: QRL) {
    try {
      _verifySerializable(data, undefined);
    } catch (e: any) {
      if (e instanceof Error && qrl.dev) {
        (e as any).loc = qrl.dev;
      }
      throw e;
    }
  }

  const isQrl = (value: any): value is QRL => {
    return typeof value === 'function' && typeof value.getSymbol === 'function';
  };

  function isLastModulePageRoute(routeModules: RouteModule[]) {
    const lastRouteModule = routeModules[routeModules.length - 1];
    return lastRouteModule && typeof (lastRouteModule as PageModule).default === 'function';
  }

  function getPathname(url: URL) {
    url = new URL(url);
    if (!globalThis.__NO_TRAILING_SLASH__) {
      if (!url.pathname.endsWith('/')) {
        url.pathname = ensureSlash(url.pathname);
      }
    } else {
      if (url.pathname.endsWith('/')) {
        url.pathname = url.pathname.slice(0, -1);
      }
    }
    const search = url.search.slice(1).replaceAll(/&?q(action|data|func|loaders)=[^&]+/g, '');
    return `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
  }

  function csrfLaxProtoCheckMiddleware(requestEv: RequestEvent) {
    checkCSRF(requestEv, 'lax-proto');
  }

  function csrfCheckMiddleware(requestEv: RequestEvent) {
    checkCSRF(requestEv);
  }

  function checkCSRF(requestEv: RequestEvent, laxProto?: 'lax-proto') {
    const inputOrigin = requestEv.request.headers.get('origin');
    const origin = requestEv.url.origin;
    let forbidden = inputOrigin !== origin;

    if (
      forbidden &&
      laxProto &&
      inputOrigin?.replace(/^http(s)?/g, '') === origin.replace(/^http(s)?/g, '')
    ) {
      forbidden = false;
    }

    if (forbidden) {
      throw requestEv.error(
        403,
        `CSRF check failed. Cross-site ${requestEv.method} requests are forbidden.
The request origin "${inputOrigin}" does not match the server origin "${origin}".`
      );
    }
  }

  function renderQwikMiddleware(render: Render, trustForwardedHeaders = false) {
    return async (requestEv: RequestEvent) => {
      if (requestEv.headersSent) {
        return;
      }

      const responseHeaders = requestEv.headers;
      if (!responseHeaders.has('Content-Type')) {
        responseHeaders.set('Content-Type', 'text/html; charset=utf-8');
      }

      const cachePlan = requestEv.sharedMap.get(RequestEvETagCacheKey) as
        | { key: string; eTag: string }
        | undefined;

      const { readable, writable } = new TextEncoderStream();
      // Headers commit when the response stream is created, so defer it to the first rendered
      // chunk — onBeforeFirstFlush can still change them.
      let responseWriter: WritableStreamDefaultWriter<Uint8Array> | undefined;
      const lazyResponseSink = new WritableStream<Uint8Array>({
        write(chunk) {
          if (requestEv.signal.aborted) {
            return;
          }
          responseWriter ||= requestEv.getWritableStream().getWriter();
          return responseWriter.write(chunk).catch((error) => {
            if (!requestEv.signal.aborted) {
              throw error;
            }
          });
        },
      });

      let cacheChunks: Uint8Array[] | undefined;
      let pipeSource: ReadableStream<Uint8Array> = readable;
      if (cachePlan) {
        cacheChunks = [];
        const capture = new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            cacheChunks!.push(chunk);
            controller.enqueue(chunk);
          },
        });
        pipeSource = readable.pipeThrough(capture);
      }

      let pipeError: unknown;
      let hasPipeError = false;
      let boundaryErrored = false;
      let noStoreSent = false;
      let overrodeCacheControl = false;
      const pipe = pipeSource.pipeTo(lazyResponseSink, { preventClose: true }).catch((error) => {
        if (!requestEv.signal.aborted) {
          hasPipeError = true;
          pipeError = error;
        }
      });
      const stream = writable.getWriter();
      try {
        const isStatic = getRequestMode(requestEv) === 'static';
        const serverData = getQwikRouterServerData(requestEv, trustForwardedHeaders);
        const result = await render({
          base: requestEv.basePathname + 'build/',
          stream,
          streaming: isStatic
            ? {
                outOfOrder: false,
              }
            : undefined,
          serverData,
          containerAttributes: {
            ['q:render']: isStatic ? 'static' : '',
            ...serverData.containerAttributes,
          },
          onBeforeFirstFlush: (info: { hasCaughtError: boolean }) => {
            if (info.hasCaughtError) {
              boundaryErrored = true;
              noStoreSent = true;
              overrodeCacheControl = responseHeaders.has('Cache-Control');
              responseHeaders.set('Cache-Control', 'no-store');
            }
          },
        });
        if (isStatic) {
          const renderedAttributes = serverData.containerAttributes as Record<string, string>;
          requestEv.sharedMap.set(
            RequestEvManifestHash,
            renderedAttributes['q:manifest-hash'] ?? result.manifest?.manifestHash
          );
        }
        if (typeof (result as any as RenderToStringResult).html === 'string') {
          await stream.write((result as any as RenderToStringResult).html);
        }
        boundaryErrored ||= (result as RenderToStreamResult).hasCaughtError === true;
        if (boundaryErrored) {
          requestEv.sharedMap.set(RequestEvCaughtError, true);
        }
      } finally {
        try {
          await stream.ready;
          await stream.close();
        } catch (error) {
          if (!requestEv.signal.aborted) {
            // eslint-disable-next-line no-unsafe-finally
            throw error;
          }
        } finally {
          await pipe;
          responseWriter?.releaseLock();
        }
      }
      if (hasPipeError) {
        throw pipeError;
      }
      if (requestEv.signal.aborted) {
        return;
      }

      // Only worth a log when the developer configured caching and the error disabled it.
      if (boundaryErrored && (noStoreSent ? cachePlan || overrodeCacheControl : !!cachePlan)) {
        console.warn(
          `A <Catch> caught during SSR of ${requestEv.url.pathname} — configured caching disabled: ` +
            (noStoreSent
              ? 'the response was sent with Cache-Control: no-store.'
              : 'the SSR cache was skipped (response headers were already sent).')
        );
      }

      if (cachePlan && cacheChunks && cacheChunks.length > 0 && !boundaryErrored) {
        const totalLength = cacheChunks.reduce((sum, chunk) => sum + chunk.length, 0);
        const combined = new Uint8Array(totalLength);
        let offset = 0;
        for (const chunk of cacheChunks) {
          combined.set(chunk, offset);
          offset += chunk.length;
        }
        const html = new TextDecoder().decode(combined);
        // Use the pre-resolved eTag when set; otherwise auto-hash the rendered HTML so future cache
        // hits can serve a stable validator and short-circuit with 304.
        const cachedETag = cachePlan.eTag || hash(html);
        setCachedSsr(cachePlan.key, { eTag: cachedETag, body: html });
      }

      if (responseWriter) {
        try {
          await requestEv.getWritableStream().close();
        } catch (error) {
          if (!requestEv.signal.aborted) {
            throw error;
          }
        }
      }
    };
  }

  function now() {
    return typeof performance !== 'undefined' ? performance.now() : 0;
  }

  async function measure<T>(
    requestEv: RequestEventBase,
    name: string,
    fn: () => T
  ): Promise<Awaited<T>> {
    const start = now();
    try {
      return await fn();
    } finally {
      const duration = now() - start;
      let measurements = requestEv.sharedMap.get(RequestEvShareServerTiming);
      if (!measurements) {
        requestEv.sharedMap.set(RequestEvShareServerTiming, (measurements = []));
      }
      measurements.push([name, duration]);
    }
  }

  return {
    actionsMiddleware,
    checkBrand,
    checkCSRF,
    fixStaticTrailingSlash,
    fixTrailingSlash,
    getPathname,
    isLastModulePageRoute,
    isQrl,
    loadersMiddleware,
    measure,
    renderQwikMiddleware,
    resolveRequestHandlers,
    streamServerFunctionResult,
    verifySerializable,
  };
}

export const {
  actionsMiddleware,
  checkBrand,
  checkCSRF,
  fixStaticTrailingSlash,
  fixTrailingSlash,
  getPathname,
  isLastModulePageRoute,
  isQrl,
  loadersMiddleware,
  measure,
  renderQwikMiddleware,
  resolveRequestHandlers,
  streamServerFunctionResult,
  verifySerializable,
} = createResolveRequestHandlers();
