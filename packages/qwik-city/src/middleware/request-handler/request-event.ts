import type { ValueOrPromise } from '@builder.io/qwik';
import { QDATA_KEY } from '../../runtime/src/constants';
import type {
  ActionInternal,
  FailReturn,
  JSONValue,
  LoadedRoute,
  LoaderInternal,
} from '../../runtime/src/types';
import { isPromise } from './../../runtime/src/utils';
import { createCacheControl } from './cache-control';
import { Cookie } from './cookie';
// Import separately to avoid duplicate imports in the vite dev server
import {
  AbortMessage,
  RedirectMessage,
  ServerError,
  RewriteMessage,
} from '@builder.io/qwik-city/middleware/request-handler';
import { encoder, getContentType } from './resolve-request-handlers';
import type {
  CacheControl,
  CacheControlTarget,
  QwikSerializer,
  RequestEvent,
  RequestEventCommon,
  RequestEventLoader,
  RequestHandler,
  ResolveValue,
  ServerRequestEvent,
  ServerRequestMode,
} from './types';
import { IsQData, getRouteMatchPathname } from './user-response';

const RequestEvLoaders = Symbol('RequestEvLoaders');
const RequestEvMode = Symbol('RequestEvMode');
const RequestEvRoute = Symbol('RequestEvRoute');
export const RequestEvQwikSerializer = Symbol('RequestEvQwikSerializer');
export const RequestEvTrailingSlash = Symbol('RequestEvTrailingSlash');
export const RequestRouteName = '@routeName';
export const RequestEvSharedActionId = '@actionId';
export const RequestEvSharedActionFormData = '@actionFormData';
export const RequestEvSharedNonce = '@nonce';
export const RequestEvIsRewrite = '@rewrite';

export function createRequestEvent(
  serverRequestEv: ServerRequestEvent,
  loadedRoute: LoadedRoute | null,
  requestHandlers: RequestHandler<any>[],
  trailingSlash: boolean,
  basePathname: string,
  qwikSerializer: QwikSerializer,
  resolved: (response: any) => void
) {
  const { request, platform, env } = serverRequestEv;

  const sharedMap = new Map();
  const cookie = new Cookie(request.headers.get('cookie'));
  const headers = new Headers();
  const url = new URL(request.url);
  const { pathname, isInternal } = getRouteMatchPathname(url.pathname, trailingSlash);
  if (isInternal) {
    // For the middleware callbacks we pretend it's a regular request
    url.pathname = pathname;
    // But we set this flag so that they can act differently
    sharedMap.set(IsQData, true);
  }

  let routeModuleIndex = -1;
  let writableStream: WritableStream<Uint8Array> | null = null;
  let requestData: Promise<JSONValue | undefined> | undefined = undefined;
  let locale = serverRequestEv.locale;
  let status = 200;

  const next = async () => {
    routeModuleIndex++;

    while (routeModuleIndex < requestHandlers.length) {
      const moduleRequestHandler = requestHandlers[routeModuleIndex];
      const asyncStore = globalThis.qcAsyncRequestStore;
      const result = asyncStore?.run
        ? asyncStore.run(requestEv, moduleRequestHandler, requestEv)
        : moduleRequestHandler(requestEv);
      if (isPromise(result)) {
        await result;
      }
      routeModuleIndex++;
    }
  };

  const resetRoute = (
    _loadedRoute: LoadedRoute | null,
    _requestHandlers: RequestHandler<any>[],
    _url = url
  ) => {
    loadedRoute = _loadedRoute;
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

  const send = (statusOrResponse: number | Response, body: string | Uint8Array) => {
    check();
    if (typeof statusOrResponse === 'number') {
      status = statusOrResponse;
      const writableStream = requestEv.getWritableStream();
      const writer = writableStream.getWriter();
      writer.write(typeof body === 'string' ? encoder.encode(body) : body);
      writer.close();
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
        statusOrResponse.body.pipeTo(writableStream);
      } else {
        requestEv.getWritableStream().getWriter().close();
      }
    }
    return exit();
  };

  const exit = () => {
    routeModuleIndex = ABORT_INDEX;
    return new AbortMessage();
  };

  const loaders: Record<string, Promise<any>> = {};
  const requestEv: RequestEventInternal = {
    [RequestEvLoaders]: loaders,
    [RequestEvMode]: serverRequestEv.mode,
    [RequestEvTrailingSlash]: trailingSlash,
    get [RequestEvRoute]() {
      return loadedRoute;
    },
    [RequestEvQwikSerializer]: qwikSerializer,
    cookie,
    headers,
    env,
    method: request.method,
    signal: request.signal,
    originalUrl: new URL(url),
    get params() {
      return loadedRoute?.[1] ?? {};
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
      headers.set(target, createCacheControl(cacheControl));
    },

    resolveValue: (async (loaderOrAction: LoaderInternal | ActionInternal) => {
      // create user request event, which is a narrowed down request context
      const id = loaderOrAction.__id;
      if (loaderOrAction.__brand === 'server_loader') {
        if (!(id in loaders)) {
          throw new Error(
            'You can not get the returned data of a loader that has not been executed for this request.'
          );
        }
      }

      return loaders[id];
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
          // protocol-relative URL, e.g. //test.com — browsers also treat backslashes
          // as forward slashes in http(s) URLs, so /\test.com, \\test.com, \/test.com
          // are equivalent and must be collapsed too.
          /^[/\\]{2,}/.test(url) ||
          // /test//path or /test/\path
          /[^:][/\\]{2,}/.test(url)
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

      routeModuleIndex = ABORT_INDEX;
      return new RedirectMessage();
    },

    rewrite: (pathname: string) => {
      check();
      if (pathname.startsWith('http')) {
        throw new Error('Rewrite does not support absolute urls');
      }
      sharedMap.set(RequestEvIsRewrite, true);
      return new RewriteMessage(pathname.replace(/\/+/g, '/'));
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
      return (requestData = parseRequest(requestEv, sharedMap, qwikSerializer));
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
        if (serverRequestEv.mode === 'dev') {
          const serverTiming = sharedMap.get('@serverTiming') as [string, number][] | undefined;
          if (serverTiming) {
            headers.set('Server-Timing', serverTiming.map((a) => `${a[0]};dur=${a[1]}`).join(','));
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
  readonly [RequestEvLoaders]: Record<string, ValueOrPromise<unknown> | undefined>;
  readonly [RequestEvMode]: ServerRequestMode;
  readonly [RequestEvTrailingSlash]: boolean;
  readonly [RequestEvRoute]: LoadedRoute | null;
  readonly [RequestEvQwikSerializer]: QwikSerializer;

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

export function getRequestLoaders(requestEv: RequestEventCommon) {
  return (requestEv as RequestEventInternal)[RequestEvLoaders];
}

export function getRequestTrailingSlash(requestEv: RequestEventCommon) {
  return (requestEv as RequestEventInternal)[RequestEvTrailingSlash];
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
  sharedMap: Map<string, any>,
  qwikSerializer: QwikSerializer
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
          return qwikSerializer._deserializeData(decodeURIComponent(data));
        } catch (err) {
          //
        }
      }
    }
    return qwikSerializer._deserializeData(await request.text());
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
