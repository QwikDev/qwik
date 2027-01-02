import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { waitForQwikloader } from '../e2e-helpers';

const pretty = '/qwikrouter-test/rewrite-spa/pretty/';
const target = '/qwikrouter-test/rewrite-spa/target/';

async function holdRouteData(page: Page, pathname: string) {
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const requested = new Promise<void>((resolve) => (started = resolve));
  await page.route(`**${pathname}q-route.json`, async (route) => {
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
    const held = await holdRouteData(page, pretty);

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
    const held = await holdRouteData(page, pretty);

    await page.locator('#rewrite-spa-submit-js').click();
    await held.requested;
    await page.locator('#rewrite-spa-back').click();

    await expect(page.locator('#rewrite-spa-source')).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as any).__submitOutcome)).toBe('rejected');
    held.release();
  });
});

test.describe('endpoint routes', () => {
  // Both tests read one run counter.
  test.describe.configure({ mode: 'serial' });
  const endpoint = '/qwikrouter-test/endpoint-runs/';
  const counts = async (request: APIRequestContext) =>
    (await (await request.get(endpoint)).json()) as { requests: number; runs: number };
  const runs = async (request: APIRequestContext) => (await counts(request)).runs;

  test('q-route.json tells the client to load an endpoint, without running it', async ({
    request,
  }) => {
    const before = await runs(request);
    const response = await request.get(`${endpoint}q-route.json`);
    expect(await response.json()).toEqual({ p: endpoint, e: 1 });
    expect(await runs(request)).toBe(before + 1);
  });

  test('clicking a link to an endpoint loads it in the browser, and Back returns', async ({
    page,
  }) => {
    await page.goto('/qwikrouter-test/rewrite-spa/');
    await page.locator('[data-test-link="rewrite-spa-endpoint"]').click();

    await expect(page).toHaveURL(new RegExp(`${endpoint}$`));
    await expect(page.locator('body')).toContainText('"runs"');

    await page.goBack();
    await expect(page.locator('#rewrite-spa-source')).toBeVisible();
  });

  test('clears the pending destination when an endpoint leaves the page open', async ({ page }) => {
    const source = '/qwikrouter-test/rewrite-spa/';
    await page.goto(source);
    await waitForQwikloader(page);
    const sourceHeading = page.locator('#rewrite-spa-source');
    const held = await holdRouteData(page, endpoint);
    let finishHandoff!: () => void;
    const handoff = new Promise<void>((resolve) => (finishHandoff = resolve));
    await page.route(`**${endpoint}`, async (route) => {
      if (!route.request().isNavigationRequest()) {
        return route.continue();
      }
      await route.fulfill({ status: 204 });
      finishHandoff();
    });

    try {
      await page.locator('[data-test-link="rewrite-spa-endpoint"]').click();
      await held.requested;
      await expect(sourceHeading).toHaveAttribute('data-pending-path', endpoint);
    } finally {
      held.release();
    }
    await handoff;
    await expect(page).toHaveURL(new RegExp(`${source}$`));
    await expect(sourceHeading).toHaveAttribute('data-pending-path', '');
  });

  test("an endpoint's own middleware still rewrites client navigation to a page", async ({
    page,
    request,
  }) => {
    const rewriting = '/qwikrouter-test/endpoint-rewrite/';
    expect(await (await request.get(`${rewriting}q-route.json`)).json()).toEqual({ p: target });

    await page.goto('/qwikrouter-test/rewrite-spa/');
    await page.evaluate(() => ((window as any).__noReload = true));
    await page.locator('[data-test-link="rewrite-spa-endpoint-rewrite"]').click();

    await expect(page.locator('#rewrite-spa-target')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${rewriting}$`));
    await expect(page.locator('#rewrite-spa-original')).toHaveText(rewriting);
    await expect(page.locator('#rewrite-spa-served')).toHaveText(target);
    expect(await page.evaluate(() => (window as any).__noReload)).toBe(true);
  });

  test('a loader request for an endpoint runs its middleware, not its onGet', async ({
    request,
  }) => {
    const before = await counts(request);
    const response = await request.get(`${endpoint}q-loader-abc.dev.json`);
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'Loader not found' });
    // The route can be picked from this header, so caches must key on it.
    expect(response.headers()['vary']).toContain('X-Qwik-fullpath');
    expect(await counts(request)).toEqual({
      requests: before.requests + 2,
      runs: before.runs + 1,
    });
  });

  test('a loader request whose full path names an endpoint runs none of its handlers', async ({
    request,
  }) => {
    const before = await counts(request);
    const response = await request.get('/qwikrouter-test/q-loader-abc.dev.json', {
      headers: { 'X-Qwik-fullpath': endpoint },
    });
    expect(response.status()).toBe(404);
    expect(await counts(request)).toEqual({
      requests: before.requests + 1,
      runs: before.runs + 1,
    });
  });
});
