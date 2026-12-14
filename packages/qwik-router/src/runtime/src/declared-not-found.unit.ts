import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { reloadDeclaredNotFound } from './route-loaders';

let storage: Map<string, string>;
let location: { pathname: string; search: string; href: string; reload: () => void };

beforeEach(() => {
  storage = new Map();
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
  });
  location = { pathname: '/', search: '', href: 'https://x.dev/', reload: vi.fn() };
  vi.stubGlobal('location', location);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('loads a declared URL the client is not on yet', () => {
  expect(reloadDeclaredNotFound(new URL('https://x.dev/artists/gone/'))).toBe(true);
  expect(location.href).toBe('https://x.dev/artists/gone/');
  expect(location.reload).not.toHaveBeenCalled();
});

test('reloads instead when only the #hash differs, which would just scroll', () => {
  location.pathname = '/artists/gone/';
  expect(reloadDeclaredNotFound(new URL('https://x.dev/artists/gone/#top'))).toBe(true);
  expect(location.reload).toHaveBeenCalledOnce();
});

test('does not load the same URL twice in a row, so a stale cache cannot loop', () => {
  vi.useFakeTimers();
  const url = new URL('https://x.dev/artists/gone/');
  expect(reloadDeclaredNotFound(url)).toBe(true);
  expect(reloadDeclaredNotFound(url)).toBe(false);
  vi.advanceTimersByTime(11_000);
  expect(reloadDeclaredNotFound(url)).toBe(true);
});

test('does not reload without storage for its loop guard', () => {
  vi.stubGlobal('sessionStorage', {
    getItem: () => {
      throw new Error('blocked');
    },
  });
  expect(reloadDeclaredNotFound(new URL('https://x.dev/artists/gone/'))).toBe(false);
  expect(location.href).toBe('https://x.dev/');
});
