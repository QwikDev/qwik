import { expect, test, type Page } from '@playwright/test';
import { waitForQwikloader } from '../e2e-helpers';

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

test.describe('client navigation with a #hash to an onGet-only route that redirects', () => {
  for (const link of ['rewrite-spa-redirect-hash', 'rewrite-spa-redirect-empty-hash']) {
    test(`${link} follows the redirect`, async ({ page }) => {
      await page.goto('/qwikrouter-test/rewrite-spa/');
      await waitForQwikloader(page);
      await page.locator(`[data-test-link="${link}"]`).click();
      await expect(page.locator('#rewrite-spa-target')).toBeVisible();
    });
  }

  test('a forced reload of the same page goes to the new #hash', async ({ page }) => {
    // Answered by a route that redirects; WebKit can't fulfill with a redirect status.
    await page.route(`**${pretty}q-route.json`, (route) =>
      route.continue({
        url: route.request().url().replace('/pretty/', '/redirect-only/'),
      })
    );
    await page.goto(`${pretty}#old`);
    await waitForQwikloader(page);
    await page.evaluate(() => ((window as any).__noReload = true));
    await page.locator('#rewrite-spa-force-new-hash').click();
    await expect.poll(() => page.evaluate(() => (window as any).__noReload)).toBeUndefined();
    await expect(page).toHaveURL(new RegExp(`${pretty}#new$`));
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${pretty}#old$`));
  });
});

test.describe('a route module that fails to load, with a #hash in the URL', () => {
  for (const link of ['rewrite-spa-target-hash', 'rewrite-spa-pretty-hash']) {
    test(`${link} falls back to a page load`, async ({ page }) => {
      let failed = 0;
      await page.route('**/build/*.js', async (route) => {
        const response = await route.fetch();
        // The route module is the one that refers to the component's chunk.
        if ((await response.text()).includes('target_component_')) {
          failed++;
          return route.abort();
        }
        return route.fulfill({ response });
      });
      await page.goto('/qwikrouter-test/rewrite-spa/');
      await waitForQwikloader(page);
      await page.locator(`[data-test-link="${link}"]`).click();
      await expect(page.locator('#rewrite-spa-target')).toBeVisible();
      expect(failed).toBeGreaterThan(0);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    });
  }
});

test.describe('declared rewrites (vite `rewrites`)', () => {
  const declared = '/qwikrouter-test/rewrite-spa/declared/';

  test('a click, then back and forward, render the destination without asking the server', async ({
    page,
  }) => {
    const lookups: string[] = [];
    page.on('request', (r) => r.url().includes('q-route.json') && lookups.push(r.url()));
    await page.goto('/qwikrouter-test/rewrite-spa/');
    await waitForQwikloader(page);
    await page.evaluate(() => ((window as any).__noReload = true));

    await page.locator('[data-test-link="rewrite-spa-declared"]').click();
    await expect(page.locator('#rewrite-spa-target')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${declared}$`));
    await expect(page.locator('#rewrite-spa-original')).toHaveText(declared);
    await expect(page.locator('#rewrite-spa-served')).toHaveText(declared);

    await page.goBack();
    await expect(page.locator('#rewrite-spa-source')).toBeVisible();
    await page.goForward();
    await expect(page.locator('#rewrite-spa-target')).toBeVisible();

    expect(lookups).toEqual([]);
    expect(await page.evaluate(() => (window as any).__noReload)).toBe(true);
  });

  test('q-route.json answers with the destination, for a client built before the rule', async ({
    request,
  }) => {
    const response = await request.get(`${declared}q-route.json`);
    expect(await response.json()).toEqual({ p: target });
  });
});
