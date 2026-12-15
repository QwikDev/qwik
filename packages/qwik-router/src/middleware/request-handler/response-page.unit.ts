import { describe, expect, it } from 'vitest';
import { getPreloadGraphKeys, getServerDataUrl } from './response-page';
import type { LoadedRoute } from '../../runtime/src/types';

describe('getServerDataUrl', () => {
  const originalUrl = new URL('http://localhost:3000/path/?q=1');
  const forwardedHeaders = new Headers({
    'X-Forwarded-Host': 'example.com',
    'X-Forwarded-Proto': 'https',
  });

  it('ignores forwarded headers by default', () => {
    expect(getServerDataUrl(originalUrl, forwardedHeaders, false)).toBe(
      'http://localhost:3000/path/?q=1'
    );
  });

  it('uses forwarded headers when trusted', () => {
    expect(getServerDataUrl(originalUrl, forwardedHeaders, true)).toBe(
      'https://example.com/path/?q=1'
    );
  });

  it('keeps the forwarded port when trusted', () => {
    const headers = new Headers({ 'X-Forwarded-Host': 'example.com:9999' });
    expect(getServerDataUrl(originalUrl, headers, true)).toBe('http://example.com:9999/path/?q=1');
  });

  it('keeps the original url without forwarded headers', () => {
    expect(getServerDataUrl(originalUrl, new Headers(), true)).toBe(
      'http://localhost:3000/path/?q=1'
    );
  });
});

describe('getPreloadGraphKeys', () => {
  const loadedRoute = (routeName: string, layoutKeys: string[], notFound = false) =>
    ({ $routeName$: routeName, $layoutKeys$: layoutKeys, $notFound$: notFound }) as LoadedRoute;

  it("names the route and its layouts: /about under Layout gives ['about/', 'Layout']", () => {
    expect(getPreloadGraphKeys(loadedRoute('/about', ['Layout']))).toEqual(['about/', 'Layout']);
  });

  it("names the home route by its slash: / under Layout gives ['/', 'Layout']", () => {
    expect(getPreloadGraphKeys(loadedRoute('/', ['Layout']))).toEqual(['/', 'Layout']);
  });

  it("names a catch-all route with its trailing slash: /docs/[...slug] gives 'docs/[...slug]/'", () => {
    expect(getPreloadGraphKeys(loadedRoute('/docs/[...slug]', []))).toEqual(['docs/[...slug]/']);
  });

  it("names a route by the key the build gave it: /docs/日本語 and /About give 'docs/日本語/' and 'about/'", () => {
    expect(getPreloadGraphKeys(loadedRoute('/docs/日本語', []))).toEqual(['docs/日本語/']);
    expect(getPreloadGraphKeys(loadedRoute('/About', []))).toEqual(['about/']);
  });

  it('names nothing for a page no route matched, so SSR links the whole graph', () => {
    expect(getPreloadGraphKeys(loadedRoute('/missing', ['Layout'], true))).toBeUndefined();
    expect(getPreloadGraphKeys(undefined)).toBeUndefined();
  });
});
