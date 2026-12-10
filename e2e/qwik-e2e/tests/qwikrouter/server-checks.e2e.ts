import { expect, test, type Page } from '@playwright/test';
import { rm } from 'node:fs/promises';
import {
  isRouteCheck,
  loaderRequests,
  routeCheckOf,
  routeCodeOf,
  waitForQwikloader,
} from '../e2e-helpers';

const base = '/qwikrouter-test/server-checks/';

const signInAs = (page: Page, role: string) =>
  page
    .context()
    .addCookies([{ name: 'server-checks-role', value: role, url: 'http://localhost:3301' }]);

/** Records which of `selectors` enter the DOM from now on; read them with `shown()`. */
const recordShown = (page: Page, selectors: string[]) =>
  page.evaluate((selectors) => {
    const shown = ((window as any).__shown = new Set<string>());
    new MutationObserver(() => {
      for (const selector of selectors) {
        if (document.querySelector(selector)) {
          shown.add(selector);
        }
      }
    }).observe(document, { childList: true, subtree: true });
  }, selectors);

/** Holds the answers of this loader, or of every loader, until the returned function is called. */
const holdLoader = async (page: Page, id?: string) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(loaderRequests(id), async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
  });
  return release;
};

/** Long enough for a page that does not wait for its held loader to show. */
const whileHeld = (page: Page) => page.waitForTimeout(300);

const shown = (page: Page) => page.evaluate(() => [...(window as any).__shown]);
const seenPathnames = (page: Page) => page.evaluate(() => (window as any).__seenPathnames);

/** Collects the URL of every route check the page sends from now on. */
const recordChecks = (page: Page) => {
  const checks: string[] = [];
  page.on('request', (request) => {
    if (isRouteCheck(request.url())) {
      checks.push(request.url());
    }
  });
  return checks;
};

test.describe('a route check', () => {
  test("follows a middleware redirect without a page load: a click on /item/gone/ shows /items/ and keeps the page's JS state", async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await page.evaluate(() => ((window as any).__kept = true));

    await page.locator('#server-checks-gone-link').click();

    await expect(page.locator('#server-checks-items')).toBeVisible();
    await expect(page).toHaveURL(base + 'items/');
    expect(await page.evaluate(() => (window as any).__kept)).toBe(true);
  });

  test("rejects a redirect to an executable URL: an answer of { r: 'javascript:...' } throws and runs nothing", async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await page.route(routeCheckOf(base + 'item/1/'), (route) =>
      route.fulfill({ json: { r: 'javascript:window.__unsafe=true' } })
    );

    const error = page.waitForEvent('pageerror', { timeout: 5000 });
    await page.locator('#server-checks-item-link').click();

    expect((await error).message).toContain('Unsupported redirect protocol: javascript:');
    expect(await page.evaluate(() => (window as any).__unsafe)).toBeUndefined();
  });

  test("loads the page from the server when the answer is not the router's: an HTML answer to the check gives a full page load", async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await page.evaluate(() => ((window as any).__kept = true));
    await page.route(routeCheckOf(base + 'item/1/'), (route) =>
      route.fulfill({ contentType: 'text/html', body: '<html></html>' })
    );

    await page.locator('#server-checks-item-link').click();

    await expect(page.locator('#server-checks-item')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__kept)).toBeUndefined();
  });

  test("loads the page from the server when only the route's code is missing: with the script of /sign-in/ dropped, as after a new deploy, a click gives a full page load", async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await page.evaluate(() => ((window as any).__kept = true));
    await page.route(routeCodeOf('sign-in'), (route) => route.abort());

    await page.locator('#server-checks-sign-in-link').click();

    await expect(page.locator('#server-checks-sign-in')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__kept)).toBeUndefined();
  });

  test('loads an endpoint from the server: a click on a Link to a JSON endpoint requests it as a page and shows its answer', async ({
    page,
  }) => {
    const endpoint = '/qwikrouter-test/api/builder.io/oss.json/';
    await page.goto(base);
    await waitForQwikloader(page);
    const loaded = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === endpoint && response.request().isNavigationRequest(),
      { timeout: 5000 }
    );

    await page.locator('#server-checks-endpoint-link').click();

    expect((await (await loaded).json()).params).toEqual({ org: 'builder.io', user: 'oss' });
    await expect(page).toHaveURL(endpoint);
  });

  test('asks this site alone: Forward to a history entry whose path is //evil.test/ sends the route check to this site, not to evil.test', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await page.locator('#server-checks-sign-in-link').click();
    await expect(page.locator('#server-checks-sign-in')).toBeVisible();
    await page.evaluate(() => history.pushState(null, '', location.origin + '//evil.test/'));
    await page.evaluate(() => history.back());
    await expect(page).toHaveURL(base + 'sign-in/');
    const asked = page.waitForRequest(
      (request) => isRouteCheck(request.url()) && request.url().includes('//evil.test/'),
      { timeout: 5000 }
    );

    await page.evaluate(() => history.forward());

    expect(new URL((await asked).url()).origin).toBe(new URL(page.url()).origin);
  });
});

test.describe('a guard in middleware', () => {
  test("runs on a click to a page with no loader: a signed-in user who clicks 'Sign in' lands on /dashboard/", async ({
    page,
  }) => {
    await signInAs(page, 'user');
    await page.goto(base);
    await waitForQwikloader(page);

    await page.locator('#server-checks-sign-in-link').click();

    await expect(page.locator('#server-checks-dashboard')).toBeVisible();
    await expect(page).toHaveURL(base + 'dashboard/');
  });

  test('never shows the page it redirects from: a click on /settings/ while signed out shows /login/ and never /settings/', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await recordShown(page, ['#server-checks-settings']);

    await page.locator('#server-checks-settings-link').click();

    await expect(page.locator('#server-checks-login')).toBeVisible();
    await expect(page).toHaveURL(base + 'login/');
    expect(await shown(page)).toEqual([]);
  });

  test('lets nothing react to the route it redirects from: a task that tracks the URL never sees /settings/', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);

    await page.locator('#server-checks-settings-link').click();

    await expect(page.locator('#server-checks-login')).toBeVisible();
    expect(await seenPathnames(page)).not.toContain(base + 'settings/');
  });

  test('follows a chain without showing a step: /a/ to /b/ to /login/ shows /login/ alone', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await recordShown(page, ['#server-checks-a', '#server-checks-b']);

    await page.locator('#server-checks-chain-link').click();

    await expect(page.locator('#server-checks-login')).toBeVisible();
    await expect(page).toHaveURL(base + 'login/');
    expect(await shown(page)).toEqual([]);
    const seen = await seenPathnames(page);
    expect(seen).not.toContain(base + 'a/');
    expect(seen).not.toContain(base + 'b/');
  });

  test('stops a redirect loop with an error: a click on /x/, which redirects to /y/ and back, keeps the home page with loc.error set after 20 redirects', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    const checks = recordChecks(page);

    await page.locator('#server-checks-loop-link').click();

    await expect(page.locator('#server-checks-error')).toHaveText('Too many redirects');
    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    // Long enough for a loop that still runs to ask again.
    await page.waitForTimeout(300);
    expect(checks).toHaveLength(21);
    const seen = await seenPathnames(page);
    expect(seen).not.toContain(base + 'x/');
    expect(seen).not.toContain(base + 'y/');
  });

  test('counts the redirects of each navigation apart: after a click that took 20 redirects, Back to /settings/ while signed out still lands on /login/', async ({
    page,
  }) => {
    await signInAs(page, 'user');
    await page.goto(base);
    await waitForQwikloader(page);
    await page.locator('#server-checks-hops-link').click();
    await expect(page.locator('#server-checks-hops')).toBeVisible();
    await expect(page).toHaveURL(base + 'hops/0/');
    await page.locator('#server-checks-hops-settings-link').click();
    await expect(page.locator('#server-checks-settings')).toBeVisible();
    await page.locator('#server-checks-settings-dashboard-link').click();
    await expect(page.locator('#server-checks-dashboard')).toBeVisible();
    await page.context().clearCookies();

    await page.goBack();

    await expect(page.locator('#server-checks-login')).toBeVisible();
    await expect(page.locator('#server-checks-error')).toBeHidden();
  });

  test('runs on Back: Back to /settings/ after signing out elsewhere goes to /login/', async ({
    page,
  }) => {
    await signInAs(page, 'user');
    await page.goto(base);
    await waitForQwikloader(page);
    await page.locator('#server-checks-settings-link').click();
    await expect(page.locator('#server-checks-settings')).toBeVisible();
    await page.locator('#server-checks-settings-dashboard-link').click();
    await expect(page.locator('#server-checks-dashboard')).toBeVisible();
    await page.context().clearCookies();
    await recordShown(page, ['#server-checks-settings']);

    await page.goBack();

    await expect(page.locator('#server-checks-login')).toBeVisible();
    await expect(page).toHaveURL(base + 'login/');
    expect(await shown(page)).toEqual([]);
  });

  test('shows the error page when it fails: a click on /admin/ as a non-admin shows the 403 page', async ({
    page,
  }) => {
    await signInAs(page, 'user');
    await page.goto(base);
    await waitForQwikloader(page);

    await page.locator('#server-checks-admin-link').click();

    await expect(page.locator('.error-status')).toHaveText('403');
    await expect(page.locator('.error-message')).toHaveText('Admins only');
    await expect(page).toHaveURL(base + 'admin/');
  });
});

test.describe('a blocking loader', () => {
  test('keeps the previous page until it answers: the home page stays while the product loader is held', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    const release = await holdLoader(page, 'server-checks-product');
    await recordShown(page, ['#server-checks-product']);
    const requested = page.waitForRequest(loaderRequests('server-checks-product'));

    await page.locator('#server-checks-product-link').click();
    await requested;
    await whileHeld(page);

    await expect(page.locator('#server-checks-home')).toBeVisible();
    expect(await shown(page)).toEqual([]);
    expect(await seenPathnames(page)).not.toContain(base + 'product/');

    release();
    await expect(page.locator('#server-checks-product-name')).toHaveText('Lamp');
    await expect(page.locator('#server-checks-home')).toHaveCount(0);
  });

  test('never shows the page it redirects from: a click on a deleted order shows /orders/ alone', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    // Any loader request of the route runs this loader and carries its redirect.
    const release = await holdLoader(page);
    await recordShown(page, ['#server-checks-order']);
    const requested = page.waitForRequest(loaderRequests('server-checks-order'));

    await page.locator('#server-checks-deleted-order-link').click();
    await requested;
    await whileHeld(page);
    release();

    await expect(page.locator('#server-checks-orders')).toBeVisible();
    await expect(page).toHaveURL(base + 'orders/');
    expect(await shown(page)).toEqual([]);
    expect(await seenPathnames(page)).not.toContain(base + 'order/deleted/');
  });

  test("gives the page and its title together: the product page never shows under the previous page's title", async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    const release = await holdLoader(page, 'server-checks-product');
    await page.evaluate(() => {
      new MutationObserver(() => {
        if (document.querySelector('#server-checks-product')) {
          (window as any).__titleWhenShown ??= document.title;
        }
      }).observe(document, { childList: true, subtree: true });
    });
    const requested = page.waitForRequest(loaderRequests('server-checks-product'));

    await page.locator('#server-checks-product-link').click();
    await requested;
    release();

    await expect(page.locator('#server-checks-product-name')).toHaveText('Lamp');
    expect(await page.evaluate(() => (window as any).__titleWhenShown)).toBe('Lamp - Qwik');
  });

  test('is fetched by the navigation when it is immutable: the home page stays while the glossary loader is held', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    const release = await holdLoader(page, 'server-checks-glossary');
    await recordShown(page, ['#server-checks-glossary']);
    const requested = page.waitForRequest(loaderRequests('server-checks-glossary'));

    await page.locator('#server-checks-glossary-link').click();
    await requested;
    await whileHeld(page);

    await expect(page.locator('#server-checks-home')).toBeVisible();
    expect(await shown(page)).toEqual([]);

    release();
    await expect(page.locator('#server-checks-glossary-term')).toHaveText('Resumability');
  });
});

test.describe('a non-blocking loader', () => {
  test('does not hold the page: a click shows the product at once and its recommendations in their <Pending>', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    const release = await holdLoader(page, 'server-checks-recommendations');

    await page.locator('#server-checks-product-link').click();

    await expect(page.locator('#server-checks-product-name')).toHaveText('Lamp');
    await expect(page.locator('#server-checks-recommendations-loading')).toBeVisible();

    release();
    await expect(page.locator('#server-checks-recommendations')).toHaveText('Shade');
  });
});

test.describe('prefetch', () => {
  // A dev build prefetches nothing, so these run on the production app.
  const prodBase = '/qwikrouter-test.prod/server-checks/';

  test('keeps a prefetched answer as long as the page allows: after a hover, a click on a page with cacheControl({ maxAge: 30 }) does not reach the server again', async ({
    browser,
    launchOptions,
    baseURL,
  }, testInfo) => {
    const profileDir = testInfo.outputPath('http-cache-profile');
    // WebKit's ephemeral contexts omit the network disk cache.
    const context = await browser.browserType().launchPersistentContext(profileDir, {
      ...launchOptions,
      baseURL,
    });
    try {
      const page = await context.newPage();
      await signInAs(page, 'user');
      const answeredAt: string[] = [];
      page.on('response', (response) => {
        if (isRouteCheck(response.url())) {
          answeredAt.push(response.headers()['x-answered-at']);
        }
      });
      await page.goto(prodBase);
      await waitForQwikloader(page);
      const prefetched = page.waitForResponse(routeCheckOf(prodBase + 'password/'), {
        timeout: 5000,
      });

      await page.locator('#server-checks-password-link').hover();
      await prefetched;
      await page.locator('#server-checks-password-link').click();

      await expect(page.locator('#server-checks-password')).toBeVisible();
      expect(answeredAt[0]).toMatch(/^\d+$/);
      expect(new Set(answeredAt).size).toBe(1);
    } finally {
      await context.close();
      await rm(profileDir, { recursive: true, force: true });
    }
  });

  test('asks again when the page sets no cacheControl(): after a hover while signed in and a sign-out, the click is sent back to the home page', async ({
    page,
  }) => {
    await signInAs(page, 'user');
    await page.goto(prodBase);
    await waitForQwikloader(page);
    const prefetched = page.waitForResponse(routeCheckOf(prodBase + 'account/'), { timeout: 5000 });

    await page.locator('#server-checks-account-link').hover();
    await prefetched;
    await page.context().clearCookies();
    const asked = page.waitForResponse(routeCheckOf(prodBase + 'account/'), { timeout: 5000 });
    const redirected = page.waitForResponse(routeCheckOf(prodBase), { timeout: 5000 });
    await page.locator('#server-checks-account-link').click();

    expect(await (await asked).json()).toEqual({ r: prodBase });
    await redirected;
    await expect(page).toHaveURL(prodBase);
    await expect(page.locator('#server-checks-account')).toBeHidden();
  });

  test('does not run an endpoint: a hover on a Link to /sign-out/ leaves the user signed in, and the click signs out', async ({
    page,
  }) => {
    const role = async () =>
      (await page.context().cookies()).find((cookie) => cookie.name === 'server-checks-role')
        ?.value;
    await signInAs(page, 'user');
    await page.goto(prodBase);
    await waitForQwikloader(page);
    const prefetched = page.waitForResponse(routeCheckOf(prodBase + 'sign-out/'), {
      timeout: 5000,
    });

    await page.locator('#server-checks-sign-out-link').hover();
    await prefetched;
    expect(await role()).toBe('user');

    await page.locator('#server-checks-sign-out-link').click();
    await expect.poll(role).toBeUndefined();
    await expect(page).toHaveURL(prodBase);
  });

  test('sends no check when data prefetch is off: a hover on a prefetch="js" link requests no q-route.json before the click', async ({
    page,
  }) => {
    await signInAs(page, 'user');
    const checks = recordChecks(page);
    await page.goto(prodBase);
    await waitForQwikloader(page);

    await page.locator('#server-checks-password-js-link').hover();
    // Long enough for a prefetch to leave.
    await page.waitForTimeout(300);
    expect(checks).toEqual([]);

    await page.locator('#server-checks-password-js-link').click();
    await expect(page.locator('#server-checks-password')).toBeVisible();
    expect(checks).toHaveLength(1);
  });
});

test.describe('no answer', () => {
  // The route's code still loads; only the server's answer for the route is lost.
  const dropCheck = (page: Page) =>
    page.route(routeCheckOf(base + 'sign-in/'), (route) => route.abort());

  test('keeps the current page and reports it: nav() to /sign-in/ settles with loc.error set, and the URL and Back are as before', async ({
    page,
  }) => {
    await page.goto(base + 'login/');
    await page.goto(base);
    await waitForQwikloader(page);
    await dropCheck(page);

    await page.locator('#server-checks-nav-button').click();

    await expect(page.locator('#server-checks-nav-result')).toHaveText('settled');
    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    expect(await seenPathnames(page)).not.toContain(base + 'sign-in/');

    await page.goBack();
    await expect(page).toHaveURL(base + 'login/');
  });

  test('keeps the current page on Back: Back from /sign-in/ with no answer leaves /sign-in/ and its URL, with loc.error set', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await page.locator('#server-checks-sign-in-link').click();
    await expect(page.locator('#server-checks-sign-in')).toBeVisible();
    await page.route(routeCheckOf(base), (route) => route.abort());

    await page.goBack();

    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(base + 'sign-in/');
    await expect(page.locator('#server-checks-sign-in')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
  });

  test("keeps the current page when the route's code does not load either: offline, a click on /sign-in/ keeps the home page with loc.error set, and the same click opens it once the network is back", async ({
    page,
    context,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    // Offline the layout cannot download the code that shows the error, so show it once before.
    await page.route(routeCheckOf(base + 'settings/'), (route) => route.abort());
    await page.locator('#server-checks-settings-link').click();
    await expect(page.locator('#server-checks-error')).toBeVisible();
    await page.locator('#server-checks-item-link').click();
    await expect(page.locator('#server-checks-item')).toBeVisible();
    await page.goBack();
    await expect(page.locator('#server-checks-home')).toBeVisible();
    await expect(page.locator('#server-checks-error')).toBeHidden();
    await context.setOffline(true);

    await page.locator('#server-checks-sign-in-link').click();

    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');

    await context.setOffline(false);
    await page.locator('#server-checks-sign-in-link').click();

    await expect(page.locator('#server-checks-sign-in')).toBeVisible();
    await expect(page).toHaveURL(base + 'sign-in/');
  });

  test('leaves history as before the click when a redirect leads nowhere: a click on /a/, redirected to /b/ which gets no answer, keeps the home page and Back opens the page before it', async ({
    page,
  }) => {
    await page.goto(base + 'login/');
    await page.goto(base);
    await waitForQwikloader(page);
    await page.route(routeCheckOf(base + 'b/'), (route) => route.abort());

    await page.locator('#server-checks-chain-link').click();

    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(base + 'login/');
  });

  test('leaves a Link usable: a click keeps the page with loc.error set and nothing thrown, and the same click navigates and clears it once the server answers', async ({
    page,
  }) => {
    const thrown: string[] = [];
    page.on('pageerror', (error) => thrown.push(error.message));
    await page.goto(base);
    await waitForQwikloader(page);
    await dropCheck(page);

    await page.locator('#server-checks-sign-in-link').click();

    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');

    await page.unroute(routeCheckOf(base + 'sign-in/'));
    await page.locator('#server-checks-sign-in-link').click();

    await expect(page.locator('#server-checks-sign-in')).toBeVisible();
    await expect(page).toHaveURL(base + 'sign-in/');
    await expect(page.locator('#server-checks-error')).toBeHidden();
    expect(thrown).toEqual([]);
  });

  test('reports a blocking loader that gets none: with the product loader dropped the home page stays with loc.error set, and the same click opens the product once it answers', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await page.route(loaderRequests('server-checks-product'), (route) => route.abort());

    await page.locator('#server-checks-product-link').click();

    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    expect(await seenPathnames(page)).not.toContain(base + 'product/');

    await page.unroute(loaderRequests('server-checks-product'));
    await page.locator('#server-checks-product-link').click();

    await expect(page.locator('#server-checks-product-name')).toHaveText('Lamp');
    await expect(page).toHaveURL(base + 'product/');
    await expect(page.locator('#server-checks-error')).toBeHidden();
  });

  test('keeps the data of the page on screen: with every loader dropped, a click from the product to an order leaves the product readable', async ({
    page,
  }) => {
    await page.goto(base + 'product/');
    await waitForQwikloader(page);
    await page.route(loaderRequests(), (route) => route.abort());

    await page.locator('#server-checks-order-link').click();

    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(base + 'product/');
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    await expect(page.locator('#server-checks-product-name')).toHaveText('Lamp');

    // A part of the page that reads the product only now.
    await page.locator('#server-checks-product-details-button').click();
    await expect(page.locator('#server-checks-product-details')).toHaveText('Lamp');
  });
});
