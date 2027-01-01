import { _deserialize, isDev } from '@qwik.dev/core/internal';
import type {
  ActionInternal,
  FailReturn,
  JSONValue,
  LoadedRoute,
  LoaderInternal,
  QwikRouterConfig,
} from '../../runtime/src/types';
import { getRouteLoaderValues, loadRouteLoader } from '../../runtime/src/route-loaders';
import { QACTION_KEY, QDATA_KEY } from '../../runtime/src/constants';
import { isPromise } from '../../runtime/src/utils';
import { RequestEvRouterConfig } from './async-request-store';
import { createCacheControl } from './cache-control';
import { Cookie } from './cookie';
import {
  IsQAction,
  IsQLoader,
  IsQRoute,
  QActionId,
  QLoaderId,
  recognizeRequest,
  trimRecognizedInternalPathname,
} from './request-path';
import { AbortMessage, RedirectMessage } from './redirect-handler';
import { RewriteMessage } from './rewrite-handler';
import { ServerError, throwIfControlFlowSignal } from './server-error';
import { encoder, getContentType } from './request-utils';
import type {
  CacheControl,
  CacheControlTarget,
  RequestEvent,
  RequestEventCommon,
  RequestEventLoader,
  RequestHandler,
  ResolveValue,
  ServerRequestEvent,
  ServerRequestMode,
} from './types';

const RequestEvMode = Symbol('RequestEvMode');
const RequestEvRoute = Symbol('RequestEvRoute');
export const RequestRouteName = '@routeName';
export const RequestEvSharedActionId = '@actionId';
export const RequestEvSharedActionFormData = '@actionFormData';
export const RequestEvSharedNonce = '@nonce';
export const RequestEvIsRewrite = '@rewrite';
export const RequestEvShareServerTiming = '@serverTiming';
export const RequestEvETagCacheKey = '@eTagCacheKey';
export const RequestEvCaughtError = '@caughtError';
export const RequestEvSentServerError = '@sentServerError';
export const RequestEvHttpStatusMessage = '@httpStatusMessage';
export const RequestEvManifestHash = '@manifestHash';

/** Builds shared request state and controls route handler execution. */
export function createRequestEvent(
  serverRequestEv: ServerRequestEvent,
  loadedRoute: LoadedRoute,
  requestHandlers: RequestHandler<any>[],
  basePathname: string,
  resolved: (response: any) => void,
  routerConfig?: QwikRouterConfig
) {
  const { request, platform, env } = serverRequestEv;

  const sharedMap = new Map();
  const cookie = new Cookie(request.headers.get('cookie'));
  const headers = new Headers();
  const url = new URL(request.url);
  let internalRequest: RequestEvent['internalRequest'] = false;
  // Recognize internal request types (q-loader-*.json)
  const recognized = recognizeRequest(url.pathname);
  if (recognized) {
    url.pathname = trimRecognizedInternalPathname(url.pathname, recognized);
    sharedMap.set(recognized.type, true);
    // A route-resolve request is a navigation, so middleware (e.g. rewrites) must treat it as one.
    if (recognized.type === IsQLoader) {
      internalRequest = 'loader';
    }
    if (recognized.data?.loaderId) {
      sharedMap.set(QLoaderId, recognized.data.loaderId);
    }
  }

  // Detect action requests via ?qaction= query parameter
  const actionId = url.searchParams.get(QACTION_KEY);
  if (actionId) {
    sharedMap.set(IsQAction, true);
    sharedMap.set(QActionId, actionId);
    if (request.method === 'POST' && request.headers.get('accept')?.includes('application/json')) {
      internalRequest = 'action';
    }
  }

  let routeModuleIndex = -1;
  let writableStream: WritableStream<Uint8Array> | null = null;
  let requestData: Promise<JSONValue | undefined> | undefined = undefined;
  let locale = serverRequestEv.locale;
  let status = loadedRoute?.$notFound$ ? 404 : 200;

  const next = async () => {
    routeModuleIndex++;

    while (routeModuleIndex < requestHandlers.length) {
      const moduleRequestHandler = requestHandlers[routeModuleIndex];
      const result = moduleRequestHandler(requestEv);
      throwIfControlFlowSignal(isPromise(result) ? await result : result);
      routeModuleIndex++;
    }
  };

  const resetRoute = (
    _loadedRoute: LoadedRoute,
    _requestHandlers: RequestHandler<any>[],
    _url = url
  ) => {
    loadedRoute = _loadedRoute;
    status = loadedRoute?.$notFound$ ? 404 : 200;
    requestHandlers = _requestHandlers;
    url.pathname = _url.pathname;
    url.search = _url.search;
    routeModuleIndex = -1;
  };

  const check = () => {
    if (writableStream !== null) {
      throw new Error('Response already sent');
    }
  };

  /** Exits the route synchronously while handling stream failures asynchronously. */
  const send = (statusOrResponse: number | Response, body: string | Uint8Array) => {
    check();
    let responseWrite: Promise<unknown>;
    if (typeof statusOrResponse === 'number') {
      status = statusOrResponse;
      const writableStream = requestEv.getWritableStream();
      const writer = writableStream.getWriter();
      responseWrite = Promise.all([
        writer.write(typeof body === 'string' ? encoder.encode(body) : body),
        writer.close(),
      ]);
    } else {
      status = statusOrResponse.status;
      statusOrResponse.headers.forEach((value, key) => {
        if (key.toLowerCase() === 'set-cookie') {
          return;
        }
        headers.append(key, value);
      });
      statusOrResponse.headers.getSetCookie().forEach((ck) => {
        const index = ck.indexOf('=');
        if (index === -1) {
          return;
        }
        const key = ck.slice(0, index).trim();
        const value = ck.slice(index + 1).trim();
        cookie.set(key, value);
      });
      if (statusOrResponse.body) {
        const writableStream = requestEv.getWritableStream();
        responseWrite = statusOrResponse.body.pipeTo(writableStream);
      } else {
        responseWrite = requestEv.getWritableStream().getWriter().close();
      }
    }
    void responseWrite.catch((error) => {
      const signal = request.signal;
      if (
        signal.aborted &&
        ((error instanceof Error && error.name === 'AbortError') || error === signal.reason)
      ) {
        return;
      }
      console.error('Response stream failed:', error);
    });
    return exit();
  };

  const exit = <T extends AbortMessage | RedirectMessage | RewriteMessage>(
    message: T = new AbortMessage() as T
  ) => {
    routeModuleIndex = ABORT_INDEX;
    return message;
  };

  const requestEv: RequestEventInternal = {
    [RequestEvMode]: serverRequestEv.mode,
    [RequestEvRouterConfig]: routerConfig,
    get [RequestEvRoute]() {
      return loadedRoute;
    },
    cookie,
    headers,
    env,
    method: request.method,
    signal: request.signal,
    originalUrl: new URL(url),
    get params() {
      return loadedRoute?.$params$ ?? {};
    },
    get pathname() {
      return url.pathname;
    },
    platform,
    get query() {
      return url.searchParams;
    },
    request,
    url,
    internalRequest,
    basePathname,
    sharedMap,
    get headersSent() {
      return writableStream !== null;
    },
    get exited() {
      return routeModuleIndex >= ABORT_INDEX;
    },
    get clientConn() {
      return serverRequestEv.getClientConn();
    },

    next,

    resetRoute,

    exit,

    cacheControl: (cacheControl: CacheControl, target: CacheControlTarget = 'Cache-Control') => {
      check();
      const directives = createCacheControl(cacheControl);
      // An empty header would block the loader's default cache policy.
      if (!directives) {
        return;
      }
      headers.set(target, directives);
    },

    resolveValue: (async (loaderOrAction: LoaderInternal | ActionInternal) => {
      if (loaderOrAction.__brand === 'server_loader') {
        // Check if the loader was already run by the middleware
        const loaderValues = getRouteLoaderValues(requestEv);
        if (loaderOrAction.__id in loaderValues) {
          return loaderValues[loaderOrAction.__id];
        }
        return loadRouteLoader(loaderOrAction, requestEv);
      }

      // Actions are transient (one-shot per request). After action submission,
      // the client invalidates loaders and refetches them as standalone GETs
      // with no action context, so any loader that read action state would
      // produce different data on the inline-render path vs the JSON refetch
      // path. To keep loader output a pure function of the URL, we always
      // return undefined for actions here. Read action state from the action
      // signal at render time (head, components) instead of inside a loader.
      return undefined;
    }) as ResolveValue,

    status: (statusCode?: number) => {
      if (typeof statusCode === 'number') {
        check();
        status = statusCode;
        return statusCode;
      }
      return status;
    },

    locale: (_locale?: string) => {
      if (typeof _locale === 'string') {
        locale = _locale;
      }
      return locale || '';
    },

    error: <T = any>(statusCode: number, message: T) => {
      status = statusCode;
      headers.delete('Cache-Control');
      return new ServerError(statusCode, message);
    },

    redirect: (statusCode: number, url: string) => {
      check();
      status = statusCode;
      if (url) {
        // browsers strip ASCII tab/LF/CR before parsing a URL, so /<TAB>/test.com is //test.com
        url = url.replace(/[\t\n\r]/g, '');
        if (
          // //test.com
          /^[/\\]{2,}/.test(url) ||
          // /test//path
          /([^:])[/\\]{2,}/.test(url)
        ) {
          const fixedURL = url.replace(/^[/\\]{2,}/, '/').replace(/([^:])[/\\]{2,}/g, '$1/');
          console.warn(`Redirect URL ${url} is invalid, fixing to ${fixedURL}`);
          url = fixedURL;
        }
        headers.set('Location', url);
      }
      headers.delete('Cache-Control');
      if (statusCode > 301) {
        headers.set('Cache-Control', 'no-store');
      }
      if (internalRequest === 'loader' || sharedMap.has(IsQRoute)) {
        return new RedirectMessage();
      }
      return exit(new RedirectMessage());
    },

    rewrite: (pathname: string) => {
      check();
      if (pathname.startsWith('http')) {
        throw new ServerError(
          400,
          isDev ? 'Rewrite does not support absolute urls' : 'Bad Request'
        );
      }
      sharedMap.set(RequestEvIsRewrite, true);
      return exit(new RewriteMessage(pathname.replace(/\/+/g, '/')));
    },

    defer: (returnData) => {
      return typeof returnData === 'function' ? returnData : () => returnData;
    },

    fail: <T extends Record<string, any>>(statusCode: number, data: T): FailReturn<T> => {
      check();
      status = statusCode;
      headers.delete('Cache-Control');
      return {
        failed: true,
        ...data,
      };
    },

    text: (statusCode: number, text: string) => {
      headers.set('Content-Type', 'text/plain; charset=utf-8');
      return send(statusCode, text);
    },

    html: (statusCode: number, html: string) => {
      headers.set('Content-Type', 'text/html; charset=utf-8');
      return send(statusCode, html);
    },

    parseBody: async () => {
      if (requestData !== undefined) {
        return requestData;
      }
      return (requestData = parseRequest(requestEv, sharedMap));
    },

    json: (statusCode: number, data: any) => {
      headers.set('Content-Type', 'application/json; charset=utf-8');
      return send(statusCode, JSON.stringify(data));
    },

    send: send as any,

    isDirty: () => {
      return writableStream !== null;
    },

    getWritableStream: () => {
      if (writableStream === null) {
        if (isDev) {
          const serverTiming = sharedMap.get(RequestEvShareServerTiming) as
            | [string, number][]
            | undefined;
          if (serverTiming) {
            headers.set(
              'Server-Timing',
              serverTiming.map(([name, duration]) => `${name};dur=${duration}`).join(',')
            );
          }
        }
        writableStream = serverRequestEv.getWritableStream(
          status,
          headers,
          cookie,
          resolved,
          requestEv
        );
      }
      return writableStream;
    },
  };
  return requestEv;
}

export interface RequestEventInternal extends Readonly<RequestEvent>, Readonly<RequestEventLoader> {
  readonly [RequestEvMode]: ServerRequestMode;
  readonly [RequestEvRoute]: LoadedRoute;
  readonly [RequestEvRouterConfig]: QwikRouterConfig | undefined;

  /**
   * Check if this request is already written to.
   *
   * @returns `true`, if `getWritableStream()` has already been called.
   */
  isDirty(): boolean;

  /**
   * Reset the request event to the given route data.
   *
   * @param loadedRoute - The new loaded route.
   * @param requestHandlers - The new request handlers.
   * @param url - The new URL of the route.
   */
  resetRoute(
    loadedRoute: LoadedRoute | null,
    requestHandlers: RequestHandler<any>[],
    url: URL
  ): void;
}

export function getRequestRoute(requestEv: RequestEventCommon) {
  return (requestEv as RequestEventInternal)[RequestEvRoute];
}

export function getRequestMode(requestEv: RequestEventCommon) {
  return (requestEv as RequestEventInternal)[RequestEvMode];
}

const ABORT_INDEX = Number.MAX_SAFE_INTEGER;

const parseRequest = async (
  { request, method, query }: RequestEventInternal,
  sharedMap: Map<string, any>
): Promise<JSONValue | undefined> => {
  const type = getContentType(request.headers);
  if (type === 'application/x-www-form-urlencoded' || type === 'multipart/form-data') {
    const formData = await request.formData();
    sharedMap.set(RequestEvSharedActionFormData, formData);
    return formToObj(formData);
  } else if (type === 'application/json') {
    const data = await request.json();
    return data;
  } else if (type === 'application/qwik-json') {
    if (method === 'GET' && query.has(QDATA_KEY)) {
      const data = query.get(QDATA_KEY);
      if (data) {
        try {
          return (await _deserialize(decodeURIComponent(data), true)) as JSONValue;
        } catch {
          //
        }
      }
    }
    return (await _deserialize(await request.text(), true)) as JSONValue;
  }
  return undefined;
};

const isDangerousKey = (k: string) => k === '__proto__' || k === 'constructor' || k === 'prototype';
const MAX_FORM_ARRAY_LENGTH = 10_000;
const isArrayIndexKey = (k: string) =>
  /^(0|[1-9]\d*)$/.test(k) && Number(k) < MAX_FORM_ARRAY_LENGTH;

interface FormPathNode {
  children: Map<string, FormPathNode>;
  isArray: boolean;
}

const createFormPathNode = (): FormPathNode => ({ children: new Map(), isArray: true });

const getFormPathTree = (formData: FormData) => {
  const root = createFormPathNode();

  for (const [name] of formData) {
    const keys = name.split('.');
    let hasDangerousKey = false;

    for (const key of keys) {
      if (isDangerousKey(key)) {
        hasDangerousKey = true;
        break;
      }
    }

    if (hasDangerousKey) {
      continue;
    }

    let pathNode = root;
    for (let i = 0; i < keys.length - 1; i++) {
      const key = keys[i];
      if (key.endsWith('[]')) {
        break;
      }

      let childNode = pathNode.children.get(key);
      if (!childNode) {
        childNode = createFormPathNode();
        pathNode.children.set(key, childNode);
      }
      if (!isArrayIndexKey(keys[i + 1])) {
        childNode.isArray = false;
      }
      pathNode = childNode;
    }
  }

  return root;
};

export const formToObj = (formData: FormData): Record<string, any> => {
  /**
   * Convert FormData to object Handle nested form input using dot notation Handle array input using
   * indexed dot notation (name.0, name.0) or bracket notation (name[]), the later is needed for
   * multiselects Create values object by form data entries
   */
  const values = Object.create(null);
  const pathTree = getFormPathTree(formData);

  for (const [name, value] of formData) {
    const keys = name.split('.');
    let hasDangerousKey = false;

    for (let i = 0; i < keys.length; i++) {
      if (isDangerousKey(keys[i])) {
        hasDangerousKey = true;
        break;
      }
    }

    if (hasDangerousKey) {
      continue;
    }

    let object = values;
    let pathNode = pathTree;
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];

      // Bracket notation for arrays, notably for multi selects
      if (key.endsWith('[]')) {
        const arrayKey = key.slice(0, -2);
        if (isDangerousKey(arrayKey) || (Array.isArray(object) && !isArrayIndexKey(arrayKey))) {
          break;
        }
        const existingValue = object[arrayKey];
        if (existingValue !== undefined && !Array.isArray(existingValue)) {
          break;
        }
        object[arrayKey] = existingValue || [];
        object[arrayKey].push(value);
        break;
      }

      if (Array.isArray(object) && !isArrayIndexKey(key)) {
        break;
      }

      // If it is not last index, return nested object or array
      if (i < keys.length - 1) {
        const childNode = pathNode.children.get(key)!;
        const nextValue = object[key];
        if (nextValue !== undefined) {
          if (!Array.isArray(nextValue) && Object.getPrototypeOf(nextValue) !== null) {
            break;
          }
          object = nextValue;
          pathNode = childNode;
          continue;
        }

        object = object[key] = childNode.isArray ? [] : Object.create(null);
        pathNode = childNode;
      } else {
        object[key] = value;
      }
    }
  }

  // Return values object
  return values;
};
