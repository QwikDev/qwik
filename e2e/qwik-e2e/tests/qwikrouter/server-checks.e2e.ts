import { expect, test, type Page, type Route } from '@playwright/test';
import type { QwikManifest } from '@qwik.dev/core/optimizer';
import { rm } from 'node:fs/promises';
import {
  collectPageErrors,
  ignoreAbort,
  isRouteCheck,
  loaderRequests,
  routeCheckOf,
  routeCodeOf,
  waitForQwikloader,
} from '../e2e-helpers';

const base = '/qwikrouter-test/server-checks/';
const prodBase = '/qwikrouter-test.prod/server-checks/';

const openPage = async (page: Page, url = base) => {
  await page.goto(url);
  await waitForQwikloader(page);
};

const signInAs = (page: Page, role: string) =>
  page
    .context()
    .addCookies([{ name: 'server-checks-role', value: role, url: 'http://localhost:3301' }]);

/** Records which of `selectors` enter the DOM from now on; read them with `shown()`. */
const recordShown = (page: Page, selectors: string[]) =>
  page.evaluate((selectors) => {
    const shown = ((window as any).__shown = new Set<string>());
    new MutationObserver((mutations) => {
      for (const { addedNodes } of mutations) {
        for (const node of addedNodes) {
          if (!(node instanceof Element)) {
            continue;
          }
          for (const selector of selectors) {
            if (node.matches(selector) || node.querySelector(selector)) {
              shown.add(selector);
            }
          }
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
const seenPathnames = (page: Page) => page.evaluate(() => (window as any).__seenPathnames ?? []);

const recordLoaderRequests = (page: Page, name: string) => {
  const pattern = `q-loader-server-checks-${name}.`;
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes(pattern)) {
      requests.push(request.url());
    }
  });
  return requests;
};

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

const holdRequest = async (page: Page, pattern: string) => {
  let hold!: (route: Route) => void;
  const requested = new Promise<Route>((resolve) => (hold = resolve));
  await page.route(pattern, hold);
  return { requested };
};

const holdCheck = (page: Page, path: string) => holdRequest(page, routeCheckOf(path));

test.describe('a route check', () => {
  test('runs the server plugin when the page only exports a streamed loader', async ({ page }) => {
    await openPage(page);
    const checked = page.waitForResponse(routeCheckOf(base + 'streamed/'));

    await page.getByRole('link', { name: 'Streamed page' }).click();

    expect(await (await checked).headerValue('X-Qwik')).toBe('handled');
    await expect(page.locator('#server-checks-streamed')).toHaveText('Streamed value');
  });

  test('shows orders under the sign-in URL after a rewrite without reloading', async ({ page }) => {
    await openPage(page);
    await page.evaluate(() => ((window as any).__kept = true));
    await page.route(routeCheckOf(base + 'sign-in/'), (route) =>
      route.fulfill({ json: { p: base + 'orders/' } })
    );

    await page.locator('#server-checks-sign-in-link').click();

    await expect(page.locator('#server-checks-orders')).toBeVisible();
    await expect(page).toHaveURL(base + 'sign-in/');
    expect(await page.evaluate(() => (window as any).__kept)).toBe(true);
  });

  test('loads the login document when middleware outside Qwik redirects with a 302', async ({
    page,
  }) => {
    await openPage(page);
    const item = base + 'item/external/';
    const requests: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith(item)) {
        requests.push(path);
      }
    });

    await page.getByRole('link', { name: 'Restricted item' }).click();

    await expect(page.locator('#server-checks-login')).toBeVisible();
    await expect(page).toHaveURL(base + 'login/');
    expect(requests).toEqual([item + 'q-route.json', item]);
  });

  test("loads the server's 404 page when no route matches, and Back returns", async ({ page }) => {
    await openPage(page, prodBase);
    await page.evaluate(() => ((window as any).__kept = true));

    await page.getByRole('link', { name: 'Missing page' }).click();

    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(page).toHaveURL(prodBase + 'nope/');
    expect(await page.evaluate(() => (window as any).__kept)).toBeUndefined();

    await page.goBack();
    await expect(page.getByRole('link', { name: 'Missing page' })).toBeVisible();
  });

  test('ignores a late login redirect from Settings after opening Item 1', async ({ page }) => {
    await openPage(page);
    const settings = base + 'settings/';
    await ignoreAbort(page, settings + 'q-route.json');
    const { requested } = await holdCheck(page, settings);
    await page.locator('#server-checks-settings-link').click();
    const check = await requested;

    await page.locator('#server-checks-item-link').click();
    await expect(page.locator('#server-checks-item')).toHaveText('Item 1');
    const checks = recordChecks(page);
    const late = page.waitForResponse(routeCheckOf(settings));
    await check.continue();
    expect(await (await late).json()).toEqual({ r: base + 'login/' });

    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    await expect(page).toHaveURL(base + 'item/1/');
    await expect(page.locator('#server-checks-item')).toHaveText('Item 1');
    expect(checks).toEqual([]);
  });

  test('sends no route check for a link to #section', async ({ page }) => {
    await openPage(page);
    const checks = recordChecks(page);
    const link = page.getByRole('link', { name: 'Jump to section' });

    await link.click();

    await expect(page).toHaveURL(base + '#section');
    await expect(link).not.toHaveAttribute('data-navigating');
    expect(checks).toEqual([]);
  });

  test("follows a relative middleware redirect without a page load: /item/gone/ redirects to ../../items/ and keeps the page's JS state", async ({
    page,
  }) => {
    await openPage(page);
    await page.evaluate(() => ((window as any).__kept = true));

    await page.locator('#server-checks-gone-link').click();

    await expect(page).toHaveURL(base + 'items/');
    await expect(page.locator('#server-checks-items')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__kept)).toBe(true);
  });

  test('follows a redirect to its own URL: a check of /item/1/ that redirects to /item/1/ once, as after setting a cookie, shows the item', async ({
    page,
  }) => {
    await openPage(page);
    let asked = 0;
    await page.route(routeCheckOf(base + 'item/1/'), (route) =>
      asked++ === 0 ? route.fulfill({ json: { r: base + 'item/1/' } }) : route.continue()
    );

    await page.locator('#server-checks-item-link').click();

    await expect(page.locator('#server-checks-item')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
  });

  test("rejects a redirect to an executable URL: an answer of { r: 'javascript:...' } keeps the home page with loc.error set and runs nothing", async ({
    page,
  }) => {
    await openPage(page);
    await page.route(routeCheckOf(base + 'item/1/'), (route) =>
      route.fulfill({ json: { r: 'javascript:window.__unsafe=true' } })
    );

    await page.locator('#server-checks-item-link').click();

    await expect(page.locator('#server-checks-error')).toHaveText(
      'Unsupported redirect protocol: javascript:'
    );
    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    expect(await page.evaluate(() => (window as any).__unsafe)).toBeUndefined();
  });

  test("loads the page from the server when the answer is not the router's: an HTML answer to the check gives a full page load", async ({
    page,
  }) => {
    await openPage(page);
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
    await openPage(page);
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
    await openPage(page);
    const loaded = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === endpoint && response.request().isNavigationRequest(),
      { timeout: 5000 }
    );

    await page.locator('#server-checks-endpoint-link').click();

    expect((await (await loaded).json()).params).toEqual({ org: 'builder.io', user: 'oss' });
    await expect(page).toHaveURL(endpoint);

    await page.goBack();
    await expect(page.locator('#server-checks-endpoint-link')).toBeVisible();
  });

  test('keeps the page usable at its own URL when a linked endpoint answers without a page, as a download does', async ({
    page,
  }) => {
    const endpoint = '/qwikrouter-test/api/builder.io/oss.json/';
    await openPage(page);
    let requests = 0;
    await page.route('**' + endpoint, (route) => {
      requests++;
      return route.fulfill({ status: 204 });
    });

    for (const click of [1, 2]) {
      await page.locator('#server-checks-endpoint-link').click();
      await expect.poll(() => requests).toBe(click);
      await expect(page).toHaveURL(base);
    }

    await page.locator('#server-checks-item-link').click();
    await expect(page.locator('#server-checks-item')).toHaveText('Item 1');
  });

  test('asks this site alone: Forward to a history entry whose path is //evil.test/ sends the route check to this site, not to evil.test', async ({
    page,
  }) => {
    await openPage(page);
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

for (const source of ['middleware', 'a blocking loader']) {
  const loader = source === 'a blocking loader';

  test(`returns home on Back after ${source} redirects to another site`, async ({ page }) => {
    const target = 'https://example.test/';
    await openPage(page);
    if (!loader) {
      await page.route(routeCheckOf(base + 'sign-in/'), (route) =>
        route.fulfill({ json: { r: target } })
      );
    }
    await page.route(target, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>Other site</h1>' })
    );

    await page.getByRole('link', { name: loader ? 'External order' : 'Sign in' }).click();

    await expect(page).toHaveURL(target);
    await expect(page.getByRole('heading', { name: 'Other site' })).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
  });

  test(`keeps the home page with loc.error after 20 redirects in a loop from ${source}`, async ({
    page,
  }) => {
    await openPage(page);
    const checks = recordChecks(page);

    await page.getByRole('link', { name: loader ? 'Order loop' : 'A redirect loop' }).click();

    await expect(page.locator('#server-checks-error')).toHaveText('Too many redirects');
    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    expect(checks).toHaveLength(21);
    const seen = await seenPathnames(page);
    const prefix = loader ? base + 'order/' : base;
    expect(seen).not.toContain(prefix + 'x/');
    expect(seen).not.toContain(prefix + 'y/');
  });
}

test.describe('a guard in middleware', () => {
  test("runs on a click to a page with no loader: a signed-in user who clicks 'Sign in' lands on /dashboard/", async ({
    page,
  }) => {
    await signInAs(page, 'user');
    await openPage(page);

    await page.locator('#server-checks-sign-in-link').click();

    await expect(page.locator('#server-checks-dashboard')).toBeVisible();
    await expect(page).toHaveURL(base + 'dashboard/');
  });

  for (const [link, pages] of [
    ['settings', ['settings']],
    ['chain', ['a', 'b']],
  ] as const) {
    test(`redirects ${pages.join(' through ')} to login without rendering or publishing the intermediate routes`, async ({
      page,
    }) => {
      await openPage(page);
      await recordShown(
        page,
        pages.map((name) => '#server-checks-' + name)
      );

      const checks = recordChecks(page);
      await page.locator(`#server-checks-${link}-link`).click();

      await expect(page.locator('#server-checks-login')).toBeVisible();
      await expect(page).toHaveURL(base + 'login/');
      expect(checks.map((url) => new URL(url).pathname)).toEqual(
        [...pages, 'login'].map((name) => base + name + '/q-route.json')
      );
      expect(await shown(page)).toEqual([]);
      const seen = await seenPathnames(page);
      for (const name of pages) {
        expect(seen).not.toContain(base + name + '/');
      }
    });
  }

  test('redirects Back to login without showing settings after signing out, even after 20 earlier redirects', async ({
    page,
  }) => {
    await signInAs(page, 'user');
    await openPage(page);
    await page.locator('#server-checks-hops-link').click();
    await expect(page.locator('#server-checks-hops')).toBeVisible();
    await expect(page).toHaveURL(base + 'hops/0/');
    await page.locator('#server-checks-hops-settings-link').click();
    await expect(page.locator('#server-checks-settings')).toBeVisible();
    await page.locator('#server-checks-settings-dashboard-link').click();
    await expect(page.locator('#server-checks-dashboard')).toBeVisible();
    await page.context().clearCookies();
    await recordShown(page, ['#server-checks-settings']);

    await page.goBack();

    await expect(page.locator('#server-checks-login')).toBeVisible();
    await expect(page).toHaveURL(base + 'login/');
    await expect(page.locator('#server-checks-error')).toBeHidden();
    expect(await shown(page)).toEqual([]);
  });

  const backToSettingsAfterSignOut = async (page: Page) => {
    await signInAs(page, 'user');
    await openPage(page);
    await page.locator('#server-checks-settings-link').click();
    await expect(page.locator('#server-checks-settings')).toBeVisible();
    await page.locator('#server-checks-settings-dashboard-link').click();
    await expect(page.locator('#server-checks-dashboard')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');

    await page.context().clearCookies();
    const login = await holdCheck(page, base + 'login/');
    await page.goBack();
    return login.requested;
  };

  test('keeps Dashboard in Forward history when Back loads the login document', async ({
    page,
  }) => {
    const login = await backToSettingsAfterSignOut(page);
    const document = page.waitForRequest(
      (request) =>
        request.isNavigationRequest() && new URL(request.url()).pathname === base + 'login/'
    );
    await login.fulfill({ status: 503 });
    await document;
    await expect(page.locator('#server-checks-login')).toBeVisible();

    await page.goForward();
    await expect(page).toHaveURL(base + 'dashboard/');
    await expect(page.locator('#server-checks-dashboard')).toBeVisible();
  });

  test('keeps Settings in history when the login redirect on Back fails', async ({ page }) => {
    const login = await backToSettingsAfterSignOut(page);
    await login.abort();
    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(base + 'dashboard/');
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');

    await signInAs(page, 'user');
    await page.goBack();
    await expect(page).toHaveURL(base + 'settings/');
    await expect(page.locator('#server-checks-settings')).toBeVisible();
  });

  test('shows the error page when it fails: a click on /admin/ as a non-admin shows the 403 page', async ({
    page,
  }) => {
    await signInAs(page, 'user');
    await openPage(page);

    await page.locator('#server-checks-admin-link').click();

    await expect(page.locator('.error-status')).toHaveText('403');
    await expect(page.locator('.error-message')).toHaveText('Admins only');
    await expect(page).toHaveURL(base + 'admin/');
  });
});

test.describe('a blocking loader', () => {
  for (const [answer, response] of [
    ['404', { status: 404, json: { error: 'Loader not found' } }],
    ['HTML', { contentType: 'text/html', body: '<html></html>' }],
  ] as const) {
    test(`loads the page from the server when the product loader returns ${answer}`, async ({
      page,
    }) => {
      await openPage(page);
      const { requested } = await holdRequest(page, loaderRequests('server-checks-product'));
      const link = page.locator('#server-checks-product-link');
      if (answer === '404') {
        await link.evaluate((a) => a.setAttribute('href', 'product'));
      }

      await link.click();
      const loader = await requested;
      const productPage = page.waitForRequest(
        (request) => request.isNavigationRequest() && request.url().endsWith('/product/')
      );

      await loader.fulfill(response);
      await productPage;
      await expect(page.locator('#server-checks-product-name')).toHaveText('Lamp');
      await page.goBack();
      await expect(page).toHaveURL(base);
    });
  }

  test('keeps Order 7 in Forward history when Back loads the product with a trailing slash', async ({
    page,
  }) => {
    await openPage(page, base + 'product/');
    await page.evaluate((url) => history.replaceState(history.state, '', url), base + 'product');
    await page.locator('#server-checks-order-link').click();
    await expect(page.locator('#server-checks-order-id')).toHaveText('7');
    const { requested } = await holdRequest(page, loaderRequests('server-checks-product'));

    await page.goBack();
    await (await requested).fulfill({ status: 404 });
    await expect(page).toHaveURL(base + 'product/');
    await expect(page.locator('#server-checks-product-name')).toHaveText('Lamp');

    await page.goForward();
    await expect(page.locator('#server-checks-order-id')).toHaveText('7');
  });

  test('loads the 403 page from the server when the order loader denies access', async ({
    page,
  }) => {
    await openPage(page);
    const path = base + 'order/private/';
    const loader = page.waitForResponse(loaderRequests('server-checks-order'));
    const errorPage = page.waitForResponse(
      (response) =>
        response.request().isNavigationRequest() && new URL(response.url()).pathname === path
    );

    await page.getByRole('link', { name: 'Private order' }).click();

    expect((await loader).status()).toBe(200);
    expect((await errorPage).status()).toBe(403);
    await expect(page.locator('.error-status')).toHaveText('403');
    await expect(page.locator('.error-message')).toHaveText('Private order');
    await expect(page).toHaveURL(path + '#details');
  });

  test('opens Details and loads the order again after a refresh got no answer', async ({
    page,
  }) => {
    await openPage(page, base + 'order/7/');
    const loader = loaderRequests('server-checks-order');
    await page.route(loader, (route) => route.abort(), { times: 1 });
    const failed = page.waitForEvent('requestfailed');
    await page.getByRole('button', { name: 'Refresh order' }).click();
    await failed;

    const loaded = page.waitForResponse(loader);
    await page.getByRole('link', { name: 'Details' }).click();
    await loaded;

    await expect(page).toHaveURL(base + 'order/7/?view=details');
    await expect(page.locator('#server-checks-order-id')).toHaveText('7');
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
  });

  test('keeps home visible until the product and its title can appear together', async ({
    page,
  }) => {
    await openPage(page);
    const release = await holdLoader(page, 'server-checks-product');
    await recordShown(page, ['#server-checks-product']);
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
    await whileHeld(page);

    await expect(page.locator('#server-checks-home')).toBeVisible();
    expect(await shown(page)).toEqual([]);
    expect(await seenPathnames(page)).not.toContain(base + 'product/');

    release();
    await expect(page.locator('#server-checks-product-name')).toHaveText('Lamp');
    await expect(page.locator('#server-checks-home')).toHaveCount(0);
    expect(await shown(page)).toEqual(['#server-checks-product']);
    expect(await page.evaluate(() => (window as any).__titleWhenShown)).toBe('Lamp - Qwik');
    await expect.poll(() => seenPathnames(page)).toContain(base + 'product/');
  });

  const orderPath = base + 'order/7/';
  const detailsCheck = routeCheckOf(orderPath) + '?view=details';
  const answerAs = async (route: Route, id: 'deleted' | 'private') => {
    const url = route.request().url().replace('/order/7/', `/order/${id}/`);
    await route.fulfill({ response: await route.fetch({ url }) });
  };
  const openDetailsDuringRefresh = async (page: Page, refreshOn: 'before' | 'after' = 'before') => {
    await openPage(page, orderPath);
    const details = await holdRequest(page, detailsCheck);
    const refresh = await holdRequest(page, loaderRequests('server-checks-order'));
    const requests = recordLoaderRequests(page, 'order');
    const link = page.getByRole('link', { name: 'Details' });
    if (refreshOn === 'after') {
      await link.click();
      await details.requested;
    }
    await page.getByRole('button', { name: 'Refresh order' }).click();
    const order = await refresh.requested;
    await expect(page.getByRole('button', { name: 'Refreshing' })).toBeVisible();
    if (refreshOn === 'before') {
      await link.click();
    }
    const check = await details.requested;
    const finish = async (timing: 'before' | 'after', id: 'deleted' | 'private') => {
      if (timing === 'before') {
        await answerAs(order, id);
        await expect(page.getByRole('button', { name: 'Refresh order' })).toBeVisible();
        await check.continue();
      } else {
        const checked = page.waitForResponse(detailsCheck);
        await check.continue();
        await (await checked).finished();
        await answerAs(order, id);
      }
    };
    return { check, order, finish, requests };
  };

  for (const timing of ['before', 'after'] as const) {
    for (const refresh of ['before', 'after'] as const) {
      test(`loads the 403 page when the retained order denies access ${timing} the route check, refreshing ${refresh} clicking Details`, async ({
        page,
      }) => {
        const { finish, requests } = await openDetailsDuringRefresh(page, refresh);
        const path = orderPath + '?view=details';
        await page.route(path, (route) => answerAs(route, 'private'));
        const errorPage = page.waitForResponse(path);
        await finish(timing, 'private');

        expect((await errorPage).status()).toBe(403);
        await expect(page.locator('.error-status')).toHaveText('403');
        await expect(page.locator('.error-message')).toHaveText('Private order');
        await expect(page).toHaveURL(path);
        expect(requests).toHaveLength(1);
      });
    }

    test(`follows a retained order redirect that arrives ${timing} the route check`, async ({
      page,
    }) => {
      const { finish, requests } = await openDetailsDuringRefresh(page);
      await finish(timing, 'deleted');

      await expect(page.locator('#server-checks-orders')).toBeVisible();
      await expect(page).toHaveURL(base + 'orders/');
      expect(requests).toHaveLength(1);
    });
  }

  test('Details stops waiting when Order 8 replaces it during a refresh', async ({ page }) => {
    const { check, order } = await openDetailsDuringRefresh(page);
    const details = page.getByRole('link', { name: 'Details' });
    const checked = page.waitForResponse(detailsCheck);
    await check.continue();
    await (await checked).finished();
    await expect(details).toHaveAttribute('data-navigating');

    await page.unroute(loaderRequests('server-checks-order'));
    const next = await holdCheck(page, base + 'order/8/');
    const order8 = page.getByRole('link', { name: 'Order 8' });
    await order8.click();
    const nextCheck = await next.requested;
    await expect(details).not.toHaveAttribute('data-navigating');
    await expect(order8).toHaveAttribute('data-navigating');
    await expect(page.getByRole('button', { name: 'Refreshing' })).toBeVisible();

    await order.continue();
    await nextCheck.continue();
    await expect(page.locator('#server-checks-order-id')).toHaveText('8');
  });

  test('discards a retained order error after a successful refresh', async ({ page }) => {
    const { check, order } = await openDetailsDuringRefresh(page);
    const refresh = page.getByRole('button', { name: 'Refresh order' });
    await answerAs(order, 'private');
    await expect(refresh).toBeVisible();

    const loader = loaderRequests('server-checks-order');
    await page.unroute(loader);
    const refreshed = page.waitForResponse(loader);
    await refresh.click();
    await (await refreshed).finished();
    await expect(refresh).toBeVisible();

    let reloaded = false;
    page.on('request', (request) => {
      reloaded ||= request.isNavigationRequest();
    });
    await check.continue();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    await expect(page.locator('#server-checks-order-id')).toHaveText('7');
    await expect(page).toHaveURL(orderPath + '?view=details');
    expect(reloaded).toBe(false);
  });

  test('does not replay a retained order redirect after the route check fails', async ({
    page,
  }) => {
    const { check, order } = await openDetailsDuringRefresh(page);
    await answerAs(order, 'deleted');
    await expect(page.getByRole('button', { name: 'Refresh order' })).toBeVisible();
    await check.abort();
    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(orderPath);

    await page.unroute(detailsCheck);
    await page.getByRole('link', { name: 'Details' }).click();
    await expect(page.locator('#server-checks-error')).toBeHidden();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    await expect(page).toHaveURL(orderPath + '?view=details');
    await expect(page.locator('#server-checks-order-id')).toHaveText('7');
  });

  test('redirects Back to login when the order needs a session and the user signed out', async ({
    page,
  }) => {
    await signInAs(page, 'user');
    await openPage(page, base + 'order/member/');
    await page.getByRole('link', { name: 'Order 8' }).click();
    await expect(page.locator('#server-checks-order-id')).toHaveText('8');
    await page.context().clearCookies();
    const requests = recordLoaderRequests(page, 'order');

    await page.goBack();

    await expect(page.locator('#server-checks-login')).toBeVisible();
    await expect(page).toHaveURL(base + 'login/');
    expect(requests).toHaveLength(1);
  });

  test('follows a chain without showing either order: moved redirects to deleted and then to orders', async ({
    page,
  }) => {
    await openPage(page);
    // Any loader request of the route runs this loader and carries its redirect.
    const release = await holdLoader(page);
    await recordShown(page, ['#server-checks-order']);
    const requests = recordLoaderRequests(page, 'order');
    const requested = page.waitForRequest(loaderRequests('server-checks-order'));

    await page.getByRole('link', { name: 'Moved order' }).click();
    await requested;
    await whileHeld(page);
    release();

    await expect(page.locator('#server-checks-orders')).toBeVisible();
    await expect(page).toHaveURL(base + 'orders/');
    expect(requests).toHaveLength(2);
    expect(await shown(page)).toEqual([]);
    const seen = await seenPathnames(page);
    expect(seen).not.toContain(base + 'order/moved/');
    expect(seen).not.toContain(base + 'order/deleted/');
  });

  test('is fetched by the navigation when it is immutable: the home page stays while the glossary loader is held', async ({
    page,
  }) => {
    await openPage(page);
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

  test('is asked with the route check: a click on the product sends its loader request once, while the check of /product/ is still held', async ({
    page,
  }) => {
    await openPage(page);
    const check = await holdCheck(page, base + 'product/');
    const asked = page.waitForRequest(loaderRequests('server-checks-product'), { timeout: 5000 });
    const sent = recordLoaderRequests(page, 'product');

    await page.locator('#server-checks-product-link').click();

    await asked;
    await (await check.requested).continue();
    await expect(page.locator('#server-checks-product-name')).toHaveText('Lamp');
    expect(sent).toHaveLength(1);
  });
});

test.describe('a non-blocking loader', () => {
  test('finishes loading recommendations when opening an order fails', async ({ page }) => {
    await openPage(page);
    const release = await holdLoader(page, 'server-checks-recommendations');
    await page.route(loaderRequests('server-checks-order'), (route) => route.abort());
    try {
      await page.locator('#server-checks-product-link').click();
      await expect(page.locator('#server-checks-recommendations-loading')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('q:route', /\/server-checks\/product$/);
      await page.locator('#server-checks-order-link').click();
      await expect(page.locator('#server-checks-error')).toBeVisible();
      await expect(page).toHaveURL(base + 'product/');
    } finally {
      release();
    }
    await expect(page.locator('#server-checks-recommendations')).toHaveText('Shade');
  });

  test('does not hold the page: a click shows the product at once and its recommendations in their <Pending>', async ({
    page,
  }) => {
    await openPage(page);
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
  const account = prodBase + 'account/';

  for (const kind of ['route redirect', 'rewrite', 'blocking loader redirect']) {
    test(`a hover preloads only the target's code after a ${kind}`, async ({ page }) => {
      const target = '/qwikrouter-test.prod/loaders/child/';
      const fromLoader = kind === 'blocking loader redirect';
      await signInAs(page, fromLoader ? 'guest' : 'user');
      if (!fromLoader) {
        await page.route(routeCheckOf(account), (route) =>
          route.fulfill({ json: kind === 'rewrite' ? { p: target } : { r: target } })
        );
      }
      const requests: string[] = [];
      page.on('request', (request) => requests.push(new URL(request.url()).pathname));
      await openPage(page, prodBase);
      const manifest: QwikManifest = await (
        await page.request.get('/qwikrouter-test.prod/q-manifest.json')
      ).json();
      const bundle = Object.keys(manifest.bundles).find((file) =>
        manifest.bundles[file].origins?.some((origin) =>
          origin.endsWith('/loaders/child/index.tsx')
        )
      );
      expect(bundle).toBeDefined();
      const loaded = () => requests.some((path) => path.endsWith(`/build/${bundle}`));
      expect(loaded()).toBe(false);

      const link = page.locator('#server-checks-account-link');
      await link.hover();
      await expect.poll(loaded).toBe(true);
      await page.waitForLoadState('networkidle');
      expect(requests.filter((path) => path.startsWith(target))).toEqual([]);
      await expect(page).toHaveURL(prodBase);
      const html = page.locator('html');
      await expect(html).not.toHaveAttribute('data-child-module-executed', 'true');

      if (kind === 'rewrite') {
        await page.route(`**${account}q-loader-*`, (route) =>
          route.continue({ url: route.request().url().replace(account, target) })
        );
      }
      await link.click();
      await expect(html).toHaveAttribute('data-child-module-executed', 'true');
      await expect(page.locator('#prod-qrl-loader')).toHaveText('qrl loader');
    });
  }

  const holdAccountPrefetch = async (page: Page) => {
    await signInAs(page, 'user');
    await openPage(page, prodBase);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const requests = { check: 0, role: 0 };
    await page.route(`**${account}q-*.json`, async (route) => {
      const part = isRouteCheck(route.request().url()) ? 'check' : 'role';
      if (++requests[part] === 1) {
        await held;
      }
      await route.continue();
    });
    const link = page.locator('#server-checks-account-link');
    await link.hover();
    await expect.poll(() => requests).toEqual({ check: 1, role: 1 });
    return { link, requests, release };
  };

  test('a click shares the pending route check and blocking loader from a hover', async ({
    page,
  }) => {
    const { link, requests, release } = await holdAccountPrefetch(page);
    await link.click();
    await expect(page).toHaveURL(account);
    release();

    await expect(page.locator('#server-checks-account')).toHaveText('Account: user');
    expect(requests).toEqual({ check: 1, role: 1 });
  });

  test('an action invalidates the pending route check and loader from a hover', async ({
    page,
  }) => {
    const { link, requests, release } = await holdAccountPrefetch(page);
    const switchAccount = page.getByRole('button', { name: 'Switch account' });
    await switchAccount.click();
    await expect(switchAccount).toBeHidden();
    await link.dispatchEvent('click');
    await expect(page.locator('#server-checks-account')).toHaveText('Account: admin');
    expect(requests).toEqual({ check: 2, role: 2 });
    release();
  });

  test('a click reads the current account after a no-store loader finished on hover', async ({
    page,
  }) => {
    await signInAs(page, 'user');
    await openPage(page, prodBase);
    const link = page.locator('#server-checks-account-link');
    const prefetched = page.waitForResponse(loaderRequests('account-role'));
    await link.hover();
    expect(await (await prefetched).text()).toContain('user');

    await signInAs(page, 'admin');
    await link.dispatchEvent('click');
    await expect(page.locator('#server-checks-account')).toHaveText('Account: admin');
  });

  test('reuses the cached route check on a second hover and a click within maxAge', async ({
    browser,
    browserName,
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
      await openPage(page, prodBase);
      const link = page.locator('#server-checks-password-link');
      const hover = async () => {
        const check = page.waitForResponse(routeCheckOf(prodBase + 'password/'), { timeout: 5000 });
        await link.hover();
        await (await check).finished();
      };

      await hover();
      await page.locator('#server-checks-home').hover();
      await hover();
      expect(answeredAt).toHaveLength(2);
      // WebKit's offline emulation also blocks cached responses.
      if (browserName !== 'webkit') {
        await page.waitForLoadState('networkidle');
        await context.setOffline(true);
      }
      await link.click();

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
    await openPage(page, prodBase);
    const prefetched = page.waitForResponse(routeCheckOf(account), { timeout: 5000 });

    await page.locator('#server-checks-account-link').hover();
    expect(await (await prefetched).json()).toEqual({ p: account });

    await page.context().clearCookies();
    const asked = page.waitForResponse(routeCheckOf(account), { timeout: 5000 });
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
    await openPage(page, prodBase);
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
    await openPage(page, prodBase);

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
  const expectHomeAfterFailure = async (page: Page) => {
    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
  };

  // The route's code still loads; only the server's answer for the route is lost.
  const dropCheck = (page: Page) =>
    page.route(routeCheckOf(base + 'sign-in/'), (route) => route.abort());

  test('keeps the current page and reports it: nav() to /sign-in/ settles with loc.error set, and the URL and Back are as before', async ({
    page,
  }) => {
    await page.goto(base + 'login/');
    await openPage(page);
    await dropCheck(page);

    await page.locator('#server-checks-nav-button').click();

    await expect(page.locator('#server-checks-nav-result')).toHaveText('settled');
    await expectHomeAfterFailure(page);
    expect(await seenPathnames(page)).not.toContain(base + 'sign-in/');

    await page.goBack();
    await expect(page).toHaveURL(base + 'login/');
  });

  test('nav() keeps Order 7 when its reload redirects to an unreachable page', async ({ page }) => {
    const order = base + 'order/7/';
    await openPage(page, order);
    await expect(page.locator('#server-checks-order-id')).toHaveText('7');
    await page.route(routeCheckOf(order), (route) =>
      route.fulfill({ json: { r: base + 'dashboard/' } })
    );
    const dashboard = await holdCheck(page, base + 'dashboard/');
    await page.getByRole('button', { name: 'Reload order' }).click();
    await (await dashboard.requested).abort();

    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    await expect(page).toHaveURL(order);
    await expect(page.locator('#server-checks-order-id')).toHaveText('7');
  });

  test('nav() waits for the redirect to Dashboard before reporting its failure', async ({
    page,
  }) => {
    await signInAs(page, 'user');
    await openPage(page);
    const dashboard = await holdCheck(page, base + 'dashboard/');
    const result = page.locator('#server-checks-nav-result');
    await page.locator('#server-checks-nav-button').click();
    const check = await dashboard.requested;
    await expect(page.locator('#server-checks-navigating')).toHaveText('navigating');
    // Let an early resolution reach the DOM.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    );
    await expect(result).toBeEmpty();

    await check.abort();
    await expect(result).toHaveText('settled');
    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
  });

  test('reports navigation until sign-in appears and stays there with an error when Back fails', async ({
    page,
  }) => {
    await openPage(page);
    const navigating = page.locator('#server-checks-navigating');
    const { requested } = await holdCheck(page, base + 'sign-in/');
    await expect(navigating).toHaveText('idle');

    await page.locator('#server-checks-sign-in-link').click();
    const check = await requested;
    await expect(navigating).toHaveText('navigating');
    await expect(page.locator('#server-checks-home')).toBeVisible();

    await check.continue();
    await expect(page.locator('#server-checks-sign-in')).toBeVisible();
    await expect(navigating).toHaveText('idle');

    await page.route(routeCheckOf(base), (route) => route.abort());

    await page.goBack();

    await expect(page.locator('#server-checks-error')).toBeVisible();
    await expect(page).toHaveURL(base + 'sign-in/');
    await expect(page.locator('#server-checks-sign-in')).toBeVisible();
    await expect(navigating).toHaveText('idle');
  });

  for (const [direction, steps, target] of [
    ['Back', -1, 'product/'],
    ['Forward', 1, 'order/8/'],
    ['going back two pages', -2, ''],
  ] as const) {
    test(`keeps the current entry and its neighbors when ${direction} fails`, async ({ page }) => {
      await openPage(page);
      const order = page.locator('#server-checks-order-id');
      const navigating = page.locator('#server-checks-navigating');
      await page.locator('#server-checks-product-link').click();
      await expect(page.locator('#server-checks-product')).toBeVisible();
      await expect(navigating).toHaveText('idle');
      await page.locator('#server-checks-order-link').click();
      await expect(order).toHaveText('7');
      await expect(navigating).toHaveText('idle');
      await page.getByRole('link', { name: 'Order 8' }).click();
      await expect(order).toHaveText('8');
      await expect(navigating).toHaveText('idle');
      await page.goBack();
      await expect(order).toHaveText('7');
      await expect(navigating).toHaveText('idle');

      await page.evaluate(() => history.replaceState({ note: 'saved' }, ''));
      const check = routeCheckOf(base + target);
      await page.route(check, (route) => route.abort());
      await page.evaluate((delta) => history.go(delta), steps);

      await expect(page.locator('#server-checks-error')).toBeVisible();
      // Removing interception earlier can stall the layout import in Chromium.
      await page.unroute(check);
      await expect(page).toHaveURL(base + 'order/7/');
      await expect(order).toHaveText('7');
      expect(await page.evaluate(() => history.state.note)).toBe('saved');
      await page.goForward();
      await expect(order).toHaveText('8');
      await expect(page.locator('#server-checks-error')).toBeHidden();
      await page.evaluate(() => history.go(-2));
      await expect(page.locator('#server-checks-product')).toBeVisible();
    });
  }

  test('keeps the page usable when Back gets no answer during a navigation: with the glossary loader held, a failed Back leaves the home page idle, and a click on Item 1 opens it', async ({
    page,
  }) => {
    await openPage(page);
    await page.route(routeCheckOf(base), (route) => route.abort());
    // The immutable loader starts only after the route check.
    const release = await holdLoader(page, 'server-checks-glossary');
    const navigating = page.locator('#server-checks-navigating');
    try {
      const requested = page.waitForRequest(loaderRequests('server-checks-glossary'));
      await page.locator('#server-checks-glossary-link').click();
      await requested;
      await expect(navigating).toHaveText('navigating');

      const backCheck = page.waitForRequest(routeCheckOf(base));
      await page.goBack();
      await backCheck;
      await expect(navigating).toHaveText('idle');
      await expect(page.locator('#server-checks-error')).toBeVisible();
      await expect(page).toHaveURL(base);
      await expect(page.locator('#server-checks-home')).toBeVisible();

      await page.locator('#server-checks-item-link').click();
      await expect(page.locator('#server-checks-item')).toBeVisible();
      await expect(page.locator('#server-checks-error')).toBeHidden();
    } finally {
      release();
    }
  });

  test("keeps the current page when the route's code does not load either: offline, a click on /sign-in/ keeps the home page with loc.error set, and the same click opens it once the network is back", async ({
    page,
    context,
  }) => {
    await openPage(page);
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

    await expectHomeAfterFailure(page);

    await context.setOffline(false);
    await page.locator('#server-checks-sign-in-link').click();

    await expect(page.locator('#server-checks-sign-in')).toBeVisible();
    await expect(page).toHaveURL(base + 'sign-in/');
  });

  test('leaves history as before the click when a redirect leads nowhere: a click on /a/, redirected to /b/ which gets no answer, keeps the home page and Back opens the page before it', async ({
    page,
  }) => {
    await page.goto(base + 'login/');
    await openPage(page);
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
    const thrown = collectPageErrors(page);
    await openPage(page);
    await dropCheck(page);

    await page.locator('#server-checks-sign-in-link').click();

    await expectHomeAfterFailure(page);

    await page.unroute(routeCheckOf(base + 'sign-in/'));
    await page.locator('#server-checks-sign-in-link').click();

    await expect(page.locator('#server-checks-sign-in')).toBeVisible();
    await expect(page).toHaveURL(base + 'sign-in/');
    await expect(page.locator('#server-checks-error')).toBeHidden();
    expect(thrown).toEqual([]);
  });

  test('keeps the current page when a blocking loader gets no answer: with the product loader dropped the home page stays with loc.error set, and the same click opens the product once it answers', async ({
    page,
  }) => {
    await openPage(page);
    await page.route(loaderRequests('server-checks-product'), (route) => route.abort());

    await page.locator('#server-checks-product-link').click();

    await expectHomeAfterFailure(page);
    expect(await seenPathnames(page)).not.toContain(base + 'product/');

    await page.unroute(loaderRequests('server-checks-product'));
    await page.locator('#server-checks-product-link').click();

    await expect(page.locator('#server-checks-product-name')).toHaveText('Lamp');
    await expect(page).toHaveURL(base + 'product/');
    await expect(page.locator('#server-checks-error')).toBeHidden();
  });

  test("asks the blocking loaders again on the next click: after a click on the product whose check got no answer, the same click sends the product loader's request again", async ({
    page,
  }) => {
    await openPage(page);
    const first = page.waitForRequest(loaderRequests('server-checks-product'));
    await page.route(routeCheckOf(base + 'product/'), (route) => first.then(() => route.abort()), {
      times: 1,
    });
    const sent = recordLoaderRequests(page, 'product');

    await page.locator('#server-checks-product-link').click();
    await expect(page.locator('#server-checks-error')).toBeVisible();
    await page.locator('#server-checks-product-link').click();

    await expect(page.locator('#server-checks-product-name')).toHaveText('Lamp');
    expect(sent).toHaveLength(2);
  });

  test('keeps the data of the page on screen: with every loader dropped, a click from the product to an order leaves the product readable', async ({
    page,
  }) => {
    await openPage(page, base + 'product/');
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

test.describe('a search form', () => {
  const searchFromHome = async (page: Page) => {
    await openPage(page);
    await page.goto(base + 'search/');
    await waitForQwikloader(page);
  };

  test('Back returns to the search page after a search redirects to a product', async ({
    page,
  }) => {
    await searchFromHome(page);
    await page.getByLabel('Product').fill('lamp');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.locator('#server-checks-product')).toBeVisible();
    await expect(page).toHaveURL(base + 'product/');

    await page.goBack();

    await expect(page).toHaveURL(base + 'search/');
    await expect(page.locator('#server-checks-search')).toBeVisible();
  });

  test('Back skips the search page when reloading it redirects to a product', async ({ page }) => {
    await searchFromHome(page);
    await page
      .context()
      .addCookies([{ name: 'server-checks-only-lamp', value: '1', url: 'http://localhost:3301' }]);
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.locator('#server-checks-product')).toBeVisible();

    await page.goBack();

    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
  });
});

test.describe('the page that stays', () => {
  test('Back skips a pending sign-in page replaced by a click on Item 1', async ({ page }) => {
    await openPage(page);
    const { requested } = await holdCheck(page, base + 'sign-in/');
    await page.locator('#server-checks-sign-in-link').click();
    await requested;
    await expect(page).toHaveURL(base + 'sign-in/');

    await page.locator('#server-checks-item-link').click();
    await expect(page.locator('#server-checks-item')).toHaveText('Item 1');
    await page.goBack();

    await expect(page).toHaveURL(base);
    await expect(page.locator('#server-checks-home')).toBeVisible();
  });

  test('stays home when a second click fails while the product is loading', async ({ page }) => {
    await page.goto(base + 'login/');
    await openPage(page);
    await page.route(routeCheckOf(base + 'item/1/'), (route) => route.abort());
    const release = await holdLoader(page, 'server-checks-product');
    try {
      const requested = page.waitForRequest(loaderRequests('server-checks-product'));
      await page.locator('#server-checks-product-link').click();
      await requested;
      await expect(page).toHaveURL(base + 'product/');

      await page.locator('#server-checks-item-link').click();

      await expect(page).toHaveURL(base);
      await expect(page.locator('#server-checks-error')).toBeVisible();
      await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
      await expect(page.locator('#server-checks-home')).toBeVisible();
    } finally {
      release();
    }

    await page.goBack();
    await expect(page).toHaveURL(base + 'login/');
  });

  test('keeps order 7 visible until the loader for order 8 answers', async ({ page }) => {
    await openPage(page, base + 'order/7/');
    const order = page.locator('#server-checks-order-id');
    await expect(order).toHaveText('7');
    const release = await holdLoader(page, 'server-checks-order');
    const requests = recordLoaderRequests(page, 'order');
    const requested = page.waitForRequest(loaderRequests('server-checks-order'));
    const checked = page.waitForResponse(routeCheckOf(base + 'order/8/'));
    try {
      await page.getByRole('link', { name: 'Order 8' }).click();
      await requested;
      await (await checked).finished();
      await expect(page).toHaveURL(base + 'order/8/');
      await expect(page.locator('#server-checks-navigating')).toHaveText('navigating');
      await expect(order).toHaveText('7');
      await expect(order).toBeVisible();
      await expect(page.locator('#server-checks-order-loading')).toBeHidden();
    } finally {
      release();
    }

    await expect(order).toHaveText('8');
    await expect(order).toBeVisible();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    expect(requests).toEqual([(await requested).url()]);
  });

  test('a form settles nav() even when its module failed and its route check is still pending', async ({
    page,
  }) => {
    await openPage(page);
    const check = routeCheckOf(base + 'sign-in/');
    const script = routeCodeOf('sign-in');
    await page.route(check, () => {});
    await page.route(script, (route) => route.abort());
    const requested = page.waitForRequest(check);
    const failed = page.waitForEvent('requestfailed', (request) => script.test(request.url()));

    await page.locator('#server-checks-nav-button').click();
    await Promise.all([requested, failed]);
    await page.locator('#server-checks-save').click();

    await expect(page.locator('#server-checks-saved')).toHaveText('saved');
    await expect(page.locator('#server-checks-nav-result')).toHaveText('settled');
    await expect(page).toHaveURL(base);
  });

  test('requests a streamed loader from the destination on its first render', async ({ page }) => {
    await openPage(page);
    const request = page.waitForRequest(loaderRequests('server-checks-streamed'));
    await page.getByRole('link', { name: 'Streamed page' }).click();
    expect(new URL((await request).url()).pathname).toContain(base + 'streamed/q-loader-');
    await expect(page.locator('#server-checks-streamed')).toHaveText('Streamed value');
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
  });

  test("a form is posted and the page reloads when the page's code is gone", async ({ page }) => {
    await openPage(page);
    let missing = true;
    // With `times: 1`, Firefox can drop the reload while Playwright removes the route.
    await page.route(routeCodeOf('server-checks'), (route) => {
      if (!missing) {
        return route.continue();
      }
      missing = false;
      return route.fulfill({ status: 404 });
    });
    const posted = page.waitForResponse((response) => response.url().includes('qaction='));
    const reloaded = page.waitForRequest(
      (request) => request.isNavigationRequest() && request.url().endsWith(base)
    );

    await page.locator('#server-checks-save').click();

    expect((await posted).status()).toBe(200);
    await reloaded;
    await page.locator('#server-checks-save').click();
    await expect(page.locator('#server-checks-saved')).toHaveText('saved');
  });

  test('keeps its forms working while a streamed loader is read outside <Pending>', async ({
    page,
  }) => {
    await openPage(page);
    await ignoreAbort(page, 'q-loader-server-checks-streamed.');
    const { requested } = await holdRequest(page, loaderRequests('server-checks-streamed'));
    await page.getByRole('link', { name: 'Streamed page' }).click();
    const loader = await requested;
    try {
      await expect(page.locator('#server-checks-home')).toBeVisible();
      const posted = page.waitForRequest(
        (request) => request.method() === 'POST' && request.url().includes('qaction='),
        { timeout: 5000 }
      );
      await page.locator('#server-checks-save').click();
      expect(new URL((await posted).url()).pathname).toBe(base);
      await expect(page.locator('#server-checks-saved')).toHaveText('saved');
      await expect(page).toHaveURL(base);
    } finally {
      await loader.continue();
    }
    const response = await loader.request().response();
    expect(await response?.finished()).toBeNull();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    await expect(page.locator('#server-checks-saved')).toHaveText('saved');
    await expect(page).toHaveURL(base);
  });

  test('posts its forms to its own URL: with the check of /sign-in/ held, a form on the home page is posted to the home page and shows its result', async ({
    page,
  }) => {
    await openPage(page);
    const signIn = await holdCheck(page, base + 'sign-in/');
    const posted = page.waitForRequest((request) => request.url().includes('qaction='), {
      timeout: 5000,
    });

    await page.locator('#server-checks-sign-in-link').click();
    const check = await signIn.requested;
    await page.locator('#server-checks-save').click();

    expect(new URL((await posted).url()).pathname).toBe(base);
    await expect(page.locator('#server-checks-saved')).toHaveText('saved');
    await check.continue();
  });

  for (const [action, button] of [
    ['a form submission', '#server-checks-save'],
    ['save.submit()', '#server-checks-save-handler'],
  ] as const) {
    test(`${action} keeps the home page and its result when the product loader answers late`, async ({
      page,
    }) => {
      await openPage(page);
      // Hold the body after the network request can no longer be aborted.
      await page.evaluate(() => {
        const text = Response.prototype.text;
        Response.prototype.text = async function () {
          const body = await text.call(this);
          if (this.url.includes('q-loader-server-checks-product.')) {
            Response.prototype.text = text;
            await new Promise<void>((resolve) => ((window as any).__releaseProduct = resolve));
          }
          return body;
        };
      });
      const product = page.locator('#server-checks-product-link');
      await product.click();
      const release = await page.waitForFunction(() => (window as any).__releaseProduct);
      await expect(product).toHaveAttribute('data-navigating', '');
      await page.locator(button).click();

      const saved = page.locator('#server-checks-saved');
      await expect(saved).toHaveText('saved');
      await expect(page).toHaveURL(base);
      await expect(page.locator('#server-checks-navigating')).toHaveText('idle');

      await release.evaluate((resume) => {
        resume();
        return new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
      });
      await expect(product).not.toHaveAttribute('data-navigating');
      await expect(page.locator('#server-checks-home')).toBeVisible();
      await expect(saved).toHaveText('saved');
      await expect(page).toHaveURL(base);
    });
  }
});
