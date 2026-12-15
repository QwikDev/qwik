import { expect, test, type Page } from '@playwright/test';

const pretty = '/qwikrouter-test/rewrite-spa/pretty/';
const target = '/qwikrouter-test/rewrite-spa/target/';

/** Holds the `pretty` q-route.json response until `release()` is called. */
async function holdPrettyRoute(page: Page) {
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const requested = new Promise<void>((resolve) => (started = resolve));
  await page.route(`**${pretty}q-route.json`, async (route) => {
    const response = await route.fetch();
    started();
    await gate;
    await route.fulfill({ response }).catch(() => {});
  });
  return { requested, release };
}

test.describe('rewrite to a different route', () => {
  test('SSR serves the target page under the original URL', async ({ page }) => {
    const response = await page.goto(pretty);
    expect(response?.status()).toBe(200);
    await expect(page.locator('#rewrite-spa-target')).toBeVisible();
    await expect(page.locator('#rewrite-spa-original')).toHaveText(pretty);
    await expect(page.locator('#rewrite-spa-served')).toHaveText(target);
  });

  test('q-route.json uses the cache headers the rewriting middleware set', async ({ request }) => {
    const plain = await request.get(`${pretty}q-route.json`);
    expect(await plain.json()).toEqual({ p: target });
    expect(plain.headers()['cdn-cache-control']).toBeUndefined();
    expect(plain.headers()['cache-tag']).toBeUndefined();

    const cached = await request.get('/qwikrouter-test/rewrite-spa/pretty-cached/q-route.json');
    expect(await cached.json()).toEqual({ p: target });
    expect(cached.headers()['cdn-cache-control']).toContain('max-age=60');
    expect(cached.headers()['cache-tag']).toBe('rewrite-spa-target');
  });

  test('SPA navigation renders the target and keeps the URL, without a reload', async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));
    await page.goto('/qwikrouter-test/rewrite-spa/');
    await page.evaluate(() => ((window as any).__noReload = true));

    await page.locator('[data-test-link="rewrite-spa-pretty"]').click();

    await expect(page.locator('#rewrite-spa-target')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${pretty}$`));
    await expect(page.locator('#rewrite-spa-original')).toHaveText(pretty);
    await expect(page.locator('#rewrite-spa-served')).toHaveText(target);
    expect(await page.evaluate(() => (window as any).__noReload)).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test('the target route loader sees the visible URL of every rewritten navigation', async ({
    page,
  }) => {
    const prettyCached = '/qwikrouter-test/rewrite-spa/pretty-cached/';
    await page.goto('/qwikrouter-test/rewrite-spa/');

    await page.locator('[data-test-link="rewrite-spa-pretty"]').click();
    await expect(page.locator('#rewrite-spa-original')).toHaveText(pretty);

    await page.goBack();
    await expect(page.locator('#rewrite-spa-source')).toBeVisible();

    await page.locator('[data-test-link="rewrite-spa-pretty-cached"]').click();
    await expect(page).toHaveURL(new RegExp(`${prettyCached}$`));
    await expect(page.locator('#rewrite-spa-original')).toHaveText(prettyCached);
    await expect(page.locator('#rewrite-spa-served')).toHaveText(target);
  });

  test('submitting an action on a rewritten URL keeps rendering the target, not the 404', async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));
    await page.goto(pretty);
    await expect(page.locator('#rewrite-spa-target')).toBeVisible();

    await page.locator('#rewrite-spa-submit').click();

    await expect(page.locator('#rewrite-spa-action-done')).toBeVisible();
    await expect(page.locator('#rewrite-spa-target')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${pretty}$`));
    await expect(page.locator('#rewrite-spa-original')).toHaveText(pretty);
    expect(pageErrors).toEqual([]);
  });

  test('a navigation started while q-route.json is pending wins', async ({ page }) => {
    const prettyCached = '/qwikrouter-test/rewrite-spa/pretty-cached/';
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));
    await page.goto('/qwikrouter-test/rewrite-spa/');
    await page.evaluate(() => ((window as any).__noReload = true));
    const held = await holdPrettyRoute(page);

    await page.locator('[data-test-link="rewrite-spa-pretty"]').click();
    await held.requested;
    await page.locator('[data-test-link="rewrite-spa-pretty-cached"]').click();

    await expect(page).toHaveURL(new RegExp(`${prettyCached}$`));
    await expect(page.locator('#rewrite-spa-original')).toHaveText(prettyCached);

    held.release();
    await page.waitForTimeout(200);
    await expect(page).toHaveURL(new RegExp(`${prettyCached}$`));
    await expect(page.locator('#rewrite-spa-original')).toHaveText(prettyCached);
    expect(await page.evaluate(() => (window as any).__noReload)).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test('an action superseded while q-route.json is pending settles its submit promise', async ({
    page,
  }) => {
    await page.goto(pretty);
    await expect(page.locator('#rewrite-spa-target')).toBeVisible();
    const held = await holdPrettyRoute(page);

    await page.locator('#rewrite-spa-submit-js').click();
    await held.requested;
    await page.locator('#rewrite-spa-back').click();

    await expect(page.locator('#rewrite-spa-source')).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as any).__submitOutcome)).toBe('rejected');
    held.release();
  });
});

const prefetchBase = '/qwikrouter-test.prod/rewrite-prefetch/';

const isRouteLookup = (url: string, path: string) =>
  new URL(url).pathname === `${prefetchBase}${path}q-route.json`;

const isLoaderRequest = (url: string, path: string) =>
  new URL(url).pathname.startsWith(`${prefetchBase}${path}q-loader-`);

function recordRequests(page: Page, matches: (url: string) => boolean) {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (matches(request.url())) {
      urls.push(request.url());
    }
  });
  return urls;
}

async function openSourceAfterVisibleLookup(page: Page) {
  const answered = page.waitForResponse((response) => isRouteLookup(response.url(), 'pretty/'));
  await page.goto(prefetchBase);
  await answered;
}

test.describe('prefetching a link to a rewritten URL', () => {
  test('the click reuses the prefetched answer: the pretty link, visible then clicked, sends one q-route.json and renders the target', async ({
    page,
  }) => {
    const lookups = recordRequests(page, (url) => isRouteLookup(url, 'pretty/'));
    await openSourceAfterVisibleLookup(page);

    await page.locator('#rp-visible').click();

    await expect(page.locator('#rewrite-prefetch-target')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${prefetchBase}pretty/$`));
    expect(lookups).toHaveLength(1);
  });

  test('the click reuses loader data prefetched on hover: the pretty link, hovered then clicked, requests each target loader once', async ({
    page,
  }) => {
    const loaderRequests = recordRequests(page, (url) => isLoaderRequest(url, 'pretty/'));
    await openSourceAfterVisibleLookup(page);
    const prefetched = page.waitForResponse((response) =>
      isLoaderRequest(response.url(), 'pretty/')
    );

    await page.locator('#rp-visible').hover();
    expect((await prefetched).ok()).toBe(true);
    await page.locator('#rp-visible').click();

    await expect(page.locator('#rewrite-prefetch-original')).toHaveText(`${prefetchBase}pretty/`);
    expect(loaderRequests.length).toBeGreaterThan(0);
    expect(new Set(loaderRequests).size).toBe(loaderRequests.length);
  });

  test('the lookup follows the bundle strategy of the link: prefetchBundles="intent" sends q-route.json on hover, none while only visible', async ({
    page,
  }) => {
    const lookups = recordRequests(page, (url) => isRouteLookup(url, 'pretty-intent/'));
    await openSourceAfterVisibleLookup(page);
    expect(lookups).toHaveLength(0);
    const answered = page.waitForResponse((response) =>
      isRouteLookup(response.url(), 'pretty-intent/')
    );

    await page.locator('#rp-intent').hover();

    expect(await (await answered).json()).toEqual({ p: `${prefetchBase}target/` });
    expect(lookups).toHaveLength(1);
  });

  test('the lookup follows a commit strategy: prefetchBundles="commit" prefetchData="commit" sends q-route.json on pointer down, none on hover', async ({
    page,
  }) => {
    const lookups = recordRequests(page, (url) => isRouteLookup(url, 'pretty-commit/'));
    await openSourceAfterVisibleLookup(page);
    const laterHoverPrefetched = page.waitForResponse((response) =>
      isLoaderRequest(response.url(), 'target/')
    );
    await page.locator('#rp-commit').hover();
    await page.locator('#rp-static').hover();
    await laterHoverPrefetched;
    expect(lookups).toHaveLength(0);
    const answered = page.waitForResponse((response) =>
      isRouteLookup(response.url(), 'pretty-commit/')
    );

    await page.locator('#rp-commit').hover();
    await page.mouse.down();

    expect(await (await answered).json()).toEqual({ p: `${prefetchBase}target/` });
    await page.mouse.up();
    await expect(page.locator('#rewrite-prefetch-target')).toBeVisible();
    expect(lookups).toHaveLength(1);
  });

  test('a link with all prefetching off asks on click: prefetchBundles="off" prefetchData="off" sends q-route.json only after the click', async ({
    page,
  }) => {
    const lookups = recordRequests(page, (url) => isRouteLookup(url, 'pretty-off/'));
    await openSourceAfterVisibleLookup(page);
    const laterHoverPrefetched = page.waitForResponse((response) =>
      isLoaderRequest(response.url(), 'target/')
    );

    await page.locator('#rp-off').hover();
    await page.locator('#rp-static').hover();
    await laterHoverPrefetched;
    expect(lookups).toHaveLength(0);
    await page.locator('#rp-off').click();

    await expect(page.locator('#rewrite-prefetch-target')).toBeVisible();
    expect(lookups).toHaveLength(1);
  });

  test('a link to a URL that has a route never asks: hovering the links to the target page and to /item/42/ sends no q-route.json', async ({
    page,
  }) => {
    const lookups = recordRequests(
      page,
      (url) => isRouteLookup(url, 'target/') || isRouteLookup(url, 'item/42/')
    );
    await openSourceAfterVisibleLookup(page);
    const staticPrefetched = page.waitForResponse((response) =>
      isLoaderRequest(response.url(), 'target/')
    );
    const dynamicPrefetched = page.waitForResponse((response) =>
      isLoaderRequest(response.url(), 'item/42/')
    );

    await page.locator('#rp-static').hover();
    await staticPrefetched;
    await page.locator('#rp-dynamic').hover();
    await dynamicPrefetched;

    expect(lookups).toEqual([]);
  });

  test('a link to a URL with no route and no rewrite asks once: the dead link, visible, hovered then clicked, sends one q-route.json and shows the 404 page', async ({
    page,
  }) => {
    const lookups = recordRequests(page, (url) => isRouteLookup(url, 'dead/'));
    const answered = page.waitForResponse((response) => isRouteLookup(response.url(), 'dead/'));
    await page.goto(prefetchBase);
    expect(await (await answered).json()).toEqual({ p: `${prefetchBase}dead/` });

    await page.locator('#rp-dead').click();

    await expect(page.locator('#rewrite-prefetch-404')).toBeVisible();
    expect(lookups).toHaveLength(1);
  });

  test('a failed lookup is asked again on click: q-route.json fails while the pretty link is visible, the click renders the target', async ({
    page,
  }) => {
    let lookupCount = 0;
    await page.route(`**${prefetchBase}pretty/q-route.json`, (route) =>
      lookupCount++ === 0 ? route.abort() : route.continue()
    );
    const failed = page.waitForEvent('requestfailed', (request) =>
      isRouteLookup(request.url(), 'pretty/')
    );
    await page.goto(prefetchBase);
    await failed;

    await page.locator('#rp-visible').click();

    await expect(page.locator('#rewrite-prefetch-target')).toBeVisible();
    await expect(page.locator('#rewrite-prefetch-original')).toHaveText(`${prefetchBase}pretty/`);
  });

  test('leaving a rewritten page does not ask about it again: from the pretty page, a click to the plain page sends no q-route.json', async ({
    page,
  }) => {
    const lookups = recordRequests(page, (url) => isRouteLookup(url, 'pretty/'));
    await openSourceAfterVisibleLookup(page);
    await page.locator('#rp-visible').click();
    await expect(page.locator('#rewrite-prefetch-target')).toBeVisible();

    await page.locator('#rp-plain').click();

    await expect(page.locator('#rewrite-prefetch-plain')).toBeVisible();
    expect(lookups).toHaveLength(1);
  });

  test('a prefetch tells the server it is one: hovering the intent link sends q-route.json and the target loader request with Purpose: prefetch', async ({
    page,
  }) => {
    await openSourceAfterVisibleLookup(page);
    const lookup = page.waitForRequest((request) => isRouteLookup(request.url(), 'pretty-intent/'));
    const loaderRequest = page.waitForRequest((request) =>
      isLoaderRequest(request.url(), 'pretty-intent/')
    );

    await page.locator('#rp-intent').hover();

    expect((await lookup).headers()['purpose']).toBe('prefetch');
    expect((await loaderRequest).headers()['purpose']).toBe('prefetch');
  });

  test('the lookup of a click is not marked: the link with all prefetching off, clicked, sends q-route.json without a Purpose header', async ({
    page,
  }) => {
    await openSourceAfterVisibleLookup(page);
    const lookup = page.waitForRequest((request) => isRouteLookup(request.url(), 'pretty-off/'));

    await page.locator('#rp-off').click();

    expect((await lookup).headers()['purpose']).toBeUndefined();
    await expect(page.locator('#rewrite-prefetch-target')).toBeVisible();
  });
});
