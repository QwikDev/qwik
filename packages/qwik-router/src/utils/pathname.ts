import type { PathParams } from '../runtime/src/types';

/** Ensures the pathname ends with a slash */
export const ensureSlash = (pathname: string) =>
  pathname.endsWith('/') ? pathname : pathname + '/';

/**
 * The bundle graph's key for a route name, at build and at runtime: `/Products/[id]` and
 * `Products/[id]` give `products/[id]/`
 */
export const getRouteGraphKey = (routeName: string) => {
  let key = routeName;
  try {
    // The build's route names are percent-encoded, the runtime's aren't
    key = decodeURIComponent(routeName);
  } catch {
    // A lone `%` is part of the name
  }
  // Routes match case-insensitively
  key = ensureSlash(key.toLowerCase());
  return key.length > 1 && key.startsWith('/') ? key.slice(1) : key;
};

export function normalizePathname(pathname: string | undefined | null, basePathname: string) {
  if (typeof pathname === 'string') {
    pathname = pathname.trim();

    if (pathname !== '') {
      try {
        // remove duplicate forward slashes
        pathname = pathname.replace(/\/+/g, '/');

        if (pathname.startsWith('/')) {
          pathname = pathname.slice(1);
        }

        // normalize the basePath and pathname together
        // origin doesn't matter here
        pathname = new URL(basePathname + pathname, `https://qwik.dev`).pathname;

        if (pathname !== basePathname) {
          if (!globalThis.__NO_TRAILING_SLASH__) {
            if (!pathname.endsWith('/')) {
              const segments = pathname.split('/');
              const lastSegment = segments[segments.length - 1];

              if (!lastSegment.includes('.')) {
                pathname = ensureSlash(pathname);
              }
            }
          } else {
            if (pathname.endsWith('/')) {
              pathname = pathname.slice(0, pathname.length - 1);
            }
          }
        }

        return pathname;
      } catch (e) {
        console.error(e);
      }
    }
  }
  return null;
}

export function getPathnameForDynamicRoute(
  originalPathname: string,
  paramNames: string[] | undefined,
  params: PathParams | undefined
) {
  let pathname = originalPathname;

  if (paramNames && params) {
    for (const paramName of paramNames) {
      const paramKey = `[${paramName}]`;
      const restParamKey = `[...${paramName}]`;
      const paramValue = params[paramName];
      if (paramValue === '') {
        // An empty rest param segment would otherwise leave `//` behind.
        pathname = pathname.replace(`/${restParamKey}/`, '/');
      }
      pathname = pathname.replace(restParamKey, paramValue);
      pathname = pathname.replace(paramKey, paramValue);
    }
  }

  return pathname;
}

export function isSameOriginUrl(url: string) {
  if (typeof url === 'string') {
    url = url.trim();
    if (url !== '') {
      const firstChar = url.charAt(0);
      if (firstChar !== '/' && firstChar !== '.') {
        if (firstChar === '#') {
          return false;
        }
        const i = url.indexOf(':');
        if (i > -1) {
          const protocol = url.slice(0, i).toLowerCase();
          return !PROTOCOLS[protocol];
        }
      }
      return true;
    }
  }
  return false;
}

const PROTOCOLS: { [protocol: string]: boolean } = {
  https: true,
  http: true,
  about: true,
  javascript: true,
  file: true,
};
