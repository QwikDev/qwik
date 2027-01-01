import { ensureSlash } from '../../utils/pathname';
import { ROUTE_REGEX } from '../request-handler/request-path';

export function getStaticFilePath(pathname: string): string | undefined {
  const basePathname = globalThis.__QWIK_ROUTER_BASE_PATHNAME__ || '/';
  if (pathname === basePathname.slice(0, -1)) {
    return '/index.html';
  }
  if (!pathname.startsWith(basePathname)) {
    return undefined;
  }
  const relativePathname = pathname.slice(basePathname.length - 1);
  const lastSegment = relativePathname.slice(relativePathname.lastIndexOf('/') + 1);
  if (lastSegment.includes('.')) {
    return relativePathname;
  }
  return ensureSlash(relativePathname) + 'index.html';
}

/** The name of a route check has no hash, so a cached one could outlive a deploy. */
export const getStaticCacheControl = (filePath: string, cacheControl?: string) =>
  ROUTE_REGEX.test(filePath) ? 'no-cache' : cacheControl;
