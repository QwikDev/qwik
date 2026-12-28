import { afterEach, describe, expect, it } from 'vitest';
import {
  getLoaderName,
  IsQRoute,
  recognizeRequest,
  resolveValidInternalFullPathname,
  trimInternalPathname,
  trimRecognizedInternalPathname,
} from './request-path';

describe('request path helpers', () => {
  afterEach(() => {
    globalThis.__NO_TRAILING_SLASH__ = false;
  });

  it('builds loader file names', () => {
    expect(getLoaderName('loader-id', 'manifest')).toBe('q-loader-loader-id.manifest.json');
  });

  it('trims internal loader pathnames and preserves trailing slash mode', () => {
    globalThis.__NO_TRAILING_SLASH__ = false;
    const loaderPathname = `/products/${getLoaderName('loader-id', 'manifest')}`;

    expect(trimInternalPathname(loaderPathname)).toBe('/products/');

    globalThis.__NO_TRAILING_SLASH__ = true;

    expect(trimInternalPathname(loaderPathname)).toBe('/products');
  });

  it('can trim an already recognized internal request', () => {
    globalThis.__NO_TRAILING_SLASH__ = false;
    const loaderPathname = `/${getLoaderName('loader-id', 'manifest')}`;
    const recognized = recognizeRequest(loaderPathname);

    expect(recognized).not.toBeNull();
    expect(trimRecognizedInternalPathname(loaderPathname, recognized!)).toBe('/');
  });

  it('recognizes only the final q-loader path segment', () => {
    const loaderPathname = `/q-loader-shared-map/two/nested/${getLoaderName(
      'loader-id',
      'manifest'
    )}`;
    const recognized = recognizeRequest(loaderPathname);

    expect(recognized?.data?.loaderId).toBe('loader-id');
    expect(trimRecognizedInternalPathname(loaderPathname, recognized!)).toBe(
      '/q-loader-shared-map/two/nested/'
    );
  });

  it('recognizes q-route requests and trims them like any internal request', () => {
    globalThis.__NO_TRAILING_SLASH__ = false;
    const recognized = recognizeRequest('/articles/qwik-is-quick/q-route.json');

    expect(recognized?.type).toBe(IsQRoute);
    expect(
      trimRecognizedInternalPathname('/articles/qwik-is-quick/q-route.json', recognized!)
    ).toBe('/articles/qwik-is-quick/');
    expect(recognizeRequest('/articles/q-route.json.map')).toBeNull();
  });

  it('accepts internal full pathnames below the loader pathname', () => {
    expect(resolveValidInternalFullPathname('/products/123/', '/products/123/view/')).toBe(
      '/products/123/view/'
    );
  });

  it('accepts full pathnames whose static loader path differs only by case', () => {
    expect(resolveValidInternalFullPathname('/API/', '/api/42/')).toBe('/api/42/');
    expect(resolveValidInternalFullPathname('/api/AnySchema/', '/api/anyschema/42/')).toBe(
      '/api/anyschema/42/'
    );
  });

  it('rejects internal full pathnames outside the loader pathname', () => {
    expect(resolveValidInternalFullPathname('/products/123/', '/admin/')).toBeUndefined();
  });

  it('rejects protocol-relative internal full pathnames', () => {
    expect(resolveValidInternalFullPathname('/products/123/', '//evil.com/')).toBeUndefined();
  });
});
