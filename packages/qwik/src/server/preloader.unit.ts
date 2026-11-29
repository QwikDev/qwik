import { runInNewContext } from 'node:vm';
import { createQRL } from '@qwik.dev/core';
import { createSerializationContext } from '@qwik.dev/core/internal/serializer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const manifest = {
  manifestHash: 'test',
  mapping: {},
  preloader: 'preloader.js',
  core: 'core.js',
  bundleGraphAsset: 'assets/bundle-graph.json',
};

// The preloader's graph and queue are module state, so each test starts from fresh modules.
const importFresh = async () => {
  vi.resetModules();
  const { initPreloader } = await import('../core/preloader/bundle-graph');
  const { getPreloadOrder } = await import('../core/preloader/queue');
  const { createPreloaderHead, createPreloaderTail } = await import('./preloader');
  return { createPreloaderHead, createPreloaderTail, getPreloadOrder, initPreloader };
};

/** The tail of a page whose listeners are in `bundles`, in render order. */
const renderTail = async (
  bundles: string[],
  options: { ssrPreloads?: number },
  bundleGraph?: (string | number)[],
  base = '/build/'
) => {
  const { createPreloaderTail } = await importFresh();
  const serializationCtx = createSerializationContext(null, () => '');
  for (let i = 0; i < bundles.length; i++) {
    serializationCtx.$eventQrls$.add(createQRL(bundles[i], `s${i}`, () => {}, null, null));
  }
  return createPreloaderTail(
    serializationCtx,
    { ...manifest, bundleGraph } as never,
    base,
    options,
    undefined
  );
};

const linksOf = (tail: string) => tail.split(`window.addEventListener('load'`)[0];

describe('server preloader', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it.each([0, 1, 25])('passes a speculative preload limit of %s to the client', async (limit) => {
    const { createPreloaderHead } = await importFresh();

    const head = createPreloaderHead(
      manifest as never,
      '/build/',
      { maxIdlePreloads: limit },
      undefined
    );

    expect(head).toContain(`l("/build/",b,{P:${limit}})`);
  });

  it('keeps a build base holding </script> inside its scripts, and in the links it adds', async () => {
    const base = '/a"</script><b>/';
    const { createPreloaderHead } = await importFresh();
    const head = createPreloaderHead(manifest as never, base, {}, undefined);
    const tail = await renderTail(['x.js'], { ssrPreloads: 1 }, undefined, base);

    // Only `</script` ends a script element while the HTML is parsed.
    const scripts = (head + tail).replace(/<\/script>/g, '');
    expect(scripts).not.toMatch(/<\/script/i);
    const linksScript = linksOf(tail);
    const hrefs: string[] = [];
    const document = {
      createElement: () => ({}),
      head: { appendChild: (link: { href: string }) => hrefs.push(link.href) },
    };
    runInNewContext(linksScript.slice(linksScript.indexOf('["x.js"]')), { document });
    expect(hrefs).toEqual([`${base}x.js`]);
  });

  it('links what the client preloader would fetch first, not the first bundles in render order', async () => {
    // a.js only holds a component and b.js holds a handler, so the client fetches b.js first.
    const tail = await renderTail(['a.js', 'b.js'], { ssrPreloads: 1 }, ['a.js', -4, 'b.js', -2]);

    expect(linksOf(tail)).toContain('["b.js"].map(');
    expect(tail).toContain('p(["a.js","b.js"])');
  });

  it('links in render order without a bundle graph', async () => {
    const tail = await renderTail(['a.js', 'b.js'], { ssrPreloads: 1 });

    expect(linksOf(tail)).toContain('["a.js"].map(');
  });

  it('leaves out the bundles the head already preloads', async () => {
    const tail = await renderTail(['b.js'], { ssrPreloads: 2 }, ['core.js', 'b.js', -2, 0]);

    expect(linksOf(tail)).toContain('["b.js"].map(');
  });

  it('keeps equally likely bundles in render order', async () => {
    const { getPreloadOrder, initPreloader } = await importFresh();
    // a.js, b.js and c.js each import core.js and their own dep.
    initPreloader([
      'core.js',
      'a.js',
      0,
      10,
      'b.js',
      0,
      11,
      'c.js',
      0,
      12,
      'a-dep.js',
      'b-dep.js',
      'c-dep.js',
    ]);

    expect(getPreloadOrder(['a.js', 'b.js', 'c.js'])).toEqual([
      'a.js',
      'core.js',
      'a-dep.js',
      'b.js',
      'b-dep.js',
      'c.js',
      'c-dep.js',
    ]);
  });

  it("ranks each render's hint afresh, since SSR shares the preloader's state", async () => {
    const { getPreloadOrder, initPreloader } = await importFresh();
    initPreloader(['a.js', 4, 'b.js', 4, 'shared.js']);

    expect(new Set(getPreloadOrder(['a.js']))).toEqual(new Set(['a.js', 'shared.js']));
    expect(new Set(getPreloadOrder(['b.js']))).toEqual(new Set(['b.js', 'shared.js']));
    // The same page again: its import edges must not remember the first render's priorities.
    expect(new Set(getPreloadOrder(['a.js']))).toEqual(new Set(['a.js', 'shared.js']));
  });
});
