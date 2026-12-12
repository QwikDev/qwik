import { afterEach, describe, expect, test, vi } from 'vitest';
import { getAppBase, parseAppBase } from './app-base';
import { initializePageCollection } from './QwikDevtoolsCollector';
import { ensurePreloadRuntime } from '../runtime/preloads';

vi.mock('../runtime/preloads', () => ({ ensurePreloadRuntime: vi.fn() }));

describe('iframe application base', () => {
  test('accepts same-origin absolute paths and normalizes a trailing slash', () => {
    expect(parseAppBase('/docs', 'http://localhost:5173')).toBe('/docs/');
    expect(parseAppBase('/', 'http://localhost:5173')).toBe('/');
  });

  test.each([
    '',
    'https://other.example/',
    '//other.example/',
    '/docs?token=abc',
    '/a/../b',
    '/a\\b',
  ])('rejects unsafe or invalid base %s', (base) => {
    expect(() => parseAppBase(base, 'http://localhost:5173')).toThrow();
  });
});

describe('page collection', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('initializes a nested base before starting resource observation', () => {
    vi.stubGlobal('location', { pathname: '/docs/cart', origin: 'http://localhost:5173' });
    vi.stubGlobal('window', {});
    const observed: string[] = [];
    vi.mocked(ensurePreloadRuntime).mockImplementation(() => {
      observed.push(getAppBase());
    });
    initializePageCollection([], '/docs');
    expect(observed).toEqual(['/docs/']);
    initializePageCollection(['/docs/cart'], '/unused/');
    expect(observed).toEqual(['/docs/']);
    expect(getAppBase()).toBe('/docs/');
  });
});
