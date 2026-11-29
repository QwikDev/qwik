import { describe, expect, test, vi } from 'vitest';
import { getViteIndexTags, isViteErrorOverlayEnabled } from './index';

vi.mock('./error-host.js?compiled-string', () => ({ default: 'error overlay script' }));

const opts = { devTools: { imageDevTools: false, clickToSource: false } } as any;

const hasErrorOverlayScript = (isErrorOverlayEnabled: boolean) =>
  getViteIndexTags(opts, '/', isErrorOverlayEnabled).some(
    (tag) => tag.children === 'error overlay script'
  );

describe('getViteIndexTags', () => {
  test("adds the error overlay script while Vite's overlay is on", () => {
    expect(hasErrorOverlayScript(true)).toBe(true);
  });

  test("leaves the error overlay script out when Vite's overlay is off: server.hmr.overlay false gives no such script", () => {
    expect(hasErrorOverlayScript(false)).toBe(false);
  });
});

describe('isViteErrorOverlayEnabled', () => {
  test("follows Vite's server.hmr.overlay: on with no hmr setting, with hmr true or {}, off only with { overlay: false }", () => {
    expect([
      isViteErrorOverlayEnabled(undefined),
      isViteErrorOverlayEnabled(true),
      isViteErrorOverlayEnabled({}),
      isViteErrorOverlayEnabled({ overlay: false }),
    ]).toEqual([true, true, true, false]);
  });
});
