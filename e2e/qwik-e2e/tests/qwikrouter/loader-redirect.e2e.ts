import { expect, test, type Page, type Route } from '@playwright/test';
import { loaderRequests, routeCheckOf, waitForQwikloader } from '../e2e-helpers';

const base = '/qwikrouter-test/loader-redirect/';

async function holdRedirect(page: Page) {
  let releaseRedirect!: () => void;
  let releaseData!: () => void;
  const redirectGate = new Promise<void>((resolve) => (releaseRedirect = resolve));
  const dataGate = new Promise<void>((resolve) => (releaseData = resolve));
  const held = { releaseRedirect, releaseData, redirectCount: 0 };
  await page.route(loaderRequests('redirect-list'), async (route) => {
    const redirect = !new URL(route.request().url()).searchParams.has('sort');
    if (redirect) {
      held.redirectCount++;
    }
    const response = await route.fetch();
    await (redirect ? redirectGate : dataGate);
    await route.fulfill({ response });
  });
  return held;
}

// The layout and page loader requests both run the redirecting loader, which consumes the cookie.
async function sendLoaderRequestsTogether(page: Page) {
  let pending = 2;
  let sendAll!: () => void;
  const bothRequested = new Promise<void>((resolve) => (sendAll = resolve));
  await page.route('**/q-loader-*', async (route) => {
    if (--pending === 0) {
      sendAll();
    }
    await bothRequested;
    await route.continue();
  });
}

test.describe('route loader redirects', () => {
  const errors = new WeakMap<Page, string[]>();
  test.beforeEach(async ({ page }) => {
    errors.set(page, []);
    page.on('pageerror', (error) => errors.get(page)!.push(error.stack || error.message));
  });
  test.afterEach(async ({ page }) => {
    expect(errors.get(page)).toEqual([]);
  });

  test('keeps the first read pending until redirected data arrives', async ({ page }) => {
    await page.goto(base);
    await page.waitForFunction(() => (window as any)._qwikEv?.roots);
    const held = await holdRedirect(page);
    try {
      await page.locator('#loader-redirect-list-link').click();
      await expect(page.locator('#loader-redirect-list')).toBeVisible();
      held.releaseRedirect();
      await expect(page).toHaveURL(/list\/\?sort=new$/);
      await expect(page.locator('#loader-redirect-pending')).toHaveText('pending');
      await expect(page.locator('#loader-redirect-value')).toHaveCount(0);
      held.releaseData();
      await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by new');
      await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
    } finally {
      held.releaseRedirect();
      held.releaseData();
    }
  });

  const otherSortCheck = routeCheckOf(base + 'list/') + '?sort=other';
  const holdCheck = async (page: Page, pattern: string) => {
    let hold!: (route: Route) => void;
    const requested = new Promise<Route>((resolve) => (hold = resolve));
    await page.route(pattern, hold, { times: 1 });
    return { requested };
  };

  const clickWhileListLoads = async (page: Page, link: 'Home' | 'Details' | 'Summary') => {
    await page.goto(base);
    await waitForQwikloader(page);
    const held = await holdRedirect(page);
    held.releaseData();
    await page.locator('#loader-redirect-list-link').click();
    await expect(page.locator('#loader-redirect-loading')).toBeVisible();
    const target =
      link === 'Home'
        ? routeCheckOf(base)
        : routeCheckOf(base + 'list/') + '?view=' + link.toLowerCase();
    const { requested } = await holdCheck(page, target);
    await page.getByRole('link', { name: link }).click();
    const redirect = async () => {
      const list = page.waitForResponse(loaderRequests('redirect-list'));
      held.releaseRedirect();
      await (await list).finished();
    };
    return { check: await requested, redirect, held };
  };

  test('ignores a late list redirect while Home waits for its route check', async ({ page }) => {
    const { check, redirect } = await clickWhileListLoads(page, 'Home');
    await redirect();
    await expect(page).toHaveURL(base);
    await check.continue();
    await expect(page.locator('#loader-redirect-home')).toBeVisible();
  });

  test('ignores a late list redirect when Home replaces Details', async ({ page }) => {
    const { check, redirect, held } = await clickWhileListLoads(page, 'Details');
    let redirected = false;
    page.on('request', (request) => {
      redirected ||= new URL(request.url()).searchParams.get('sort') === 'new';
    });
    await redirect();
    const home = await holdCheck(page, routeCheckOf(base));
    await page.locator('#loader-redirect-home-link').click();
    const latest = await home.requested;
    await check.continue();
    await latest.continue();
    await expect(page.locator('#loader-redirect-home')).toBeVisible();
    await expect(page).toHaveURL(base);
    await page.unrouteAll({ behavior: 'wait' });
    expect(held.redirectCount).toBe(1);
    expect(redirected).toBe(false);
  });

  const redirectWhileHomeRenders = async (page: Page) => {
    const { check, redirect } = await clickWhileListLoads(page, 'Home');
    await page.evaluate(() => {
      const w = window as any;
      w.__holdRender = () => new Promise<void>((resolve) => (w.__release = resolve));
    });
    await check.continue();
    await expect.poll(() => page.evaluate(() => !!(window as any).__release)).toBe(true);
    await redirect();
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );
    // The list is still visible: Home did not show and the redirect did not start.
    await expect(page).toHaveURL(base);
    await expect(page.locator('#loader-redirect-loading')).toBeVisible();
  };

  test('ignores a late list redirect while Home renders', async ({ page }) => {
    await redirectWhileHomeRenders(page);
    await page.evaluate(() => (window as any).__release());
    await expect(page.locator('#loader-redirect-home')).toBeVisible();
    await expect(page.locator('#loader-redirect-list')).toHaveCount(0);
    await expect(page).toHaveURL(base);
  });

  test('follows the late list redirect when Back cancels the render of Home', async ({ page }) => {
    await redirectWhileHomeRenders(page);
    await page.goBack();
    await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by new');
    await expect(page).toHaveURL(/list\/\?sort=new$/);
  });

  for (const target of ['Home', 'redirected Home']) {
    test(`follows the late list redirect when the ${target} check fails`, async ({ page }) => {
      const { check, redirect } = await clickWhileListLoads(page, 'Home');
      await redirect();
      await expect(page).toHaveURL(base);
      if (target === 'redirected Home') {
        const retry = await holdCheck(page, routeCheckOf(base));
        await check.fulfill({ json: { r: base } });
        await (await retry.requested).abort();
      } else {
        await check.abort();
      }
      await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by new');
      await expect(page.locator('#loader-redirect-error')).toHaveCount(0);
      await expect(page).toHaveURL(base + 'list/?sort=new');
      await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
      await page.goBack();
      await expect(page).toHaveURL(base);
      await expect(page.locator('#loader-redirect-home')).toBeVisible();
    });
  }

  test('a redirect guard that waits for the list finishes', async ({ page }) => {
    const { check, redirect } = await clickWhileListLoads(page, 'Home');
    const navigation = page.locator('#loader-redirect-navigation');
    await expect(navigation).toHaveText('navigating');
    const wait = page.locator('#loader-redirect-wait-before-leave');
    await wait.click();
    await expect(wait).toBeDisabled();
    await redirect();
    await check.fulfill({ json: { r: base + 'list/?sort=new' } });

    await expect(page.locator('#loader-redirect-blocked-attempts')).toHaveText('1');
    await expect(navigation).toHaveText('idle');
    await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
    await expect(page.locator('#loader-redirect-error')).toHaveText(
      'Route loader redirect completed without data.'
    );
  });

  test('allows sorting after Back fails while the list is loading', async ({ page }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    const held = await holdRedirect(page);
    try {
      await page.locator('#loader-redirect-list-link').click();
      await expect(page.locator('#loader-redirect-loading')).toBeVisible();
      await page.route(routeCheckOf(base), (route) => route.abort());

      const backCheck = page.waitForRequest(routeCheckOf(base));
      await page.goBack();
      await backCheck;
      await expect(page).toHaveURL(base + 'list/');
      await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
    } finally {
      held.releaseRedirect();
      held.releaseData();
    }

    await page.locator('#loader-redirect-other-link').click();
    await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by other');
  });

  for (const [timing, link] of [
    ['before', 'Details'],
    ['after', 'Details'],
    ['before', 'Summary'],
  ] as const) {
    test(`follows a retained list redirect that arrives ${timing} opening ${link}`, async ({
      page,
    }) => {
      const { check, redirect, held } = await clickWhileListLoads(page, link);
      if (timing === 'before') {
        await redirect();
        await expect(page).toHaveURL(base + 'list/?view=' + link.toLowerCase());
        await check.continue();
      } else {
        await check.continue();
        await expect(page).toHaveTitle('List details - Qwik');
        await redirect();
      }

      await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by new');
      await expect(page).toHaveURL(base + 'list/?sort=new');
      await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
      expect(held.redirectCount).toBe(1);
    });
  }

  test('keeps the hash entry when Back twice fails to load the list', async ({ page }) => {
    const list = base + 'list/?sort=other';
    await page.goto(list);
    await waitForQwikloader(page);
    await page.locator('#loader-redirect-hash-link').click();
    await expect(page).toHaveURL(list + '#items');
    await page.locator('#loader-redirect-home-link').click();
    await expect(page.locator('#loader-redirect-home')).toBeVisible();

    const { requested } = await holdCheck(page, otherSortCheck);
    await page.goBack();
    const check = await requested;
    await page.goBack();
    await expect(page).toHaveURL(list);
    await check.abort();
    await expect(page).toHaveURL(base);

    await page.goBack();
    await expect(page).toHaveURL(list + '#items');
    await expect(page.locator('#loader-redirect-list')).toBeVisible();
  });

  test('keeps the previous list and finishes loading when the redirect target is offline', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await page.locator('#loader-redirect-object-link').click();
    const list = page.locator('#loader-redirect-value');
    await expect(list).toHaveText('3 items, sorted by old');
    const target = routeCheckOf(base + 'list/') + '?sort=new';
    await page.route(target, (route) => route.abort());
    const redirected = page.waitForRequest(target);
    await page.locator('#loader-redirect-again').click();
    await redirected;
    await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
    await expect(page).toHaveURL(base + 'list/');
    await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
    await expect(list).toHaveText('3 items, sorted by old');
  });

  test('reports a blocked redirect without a previous value', async ({ page }) => {
    await page.goto(base);
    await page.waitForFunction(() => (window as any)._qwikEv?.roots);
    const held = await holdRedirect(page);
    try {
      await page.locator('#loader-redirect-list-link').click();
      await expect(page.locator('#loader-redirect-list')).toBeVisible();
      await page.locator('#loader-redirect-block').click();
      await expect(page.locator('#loader-redirect-block')).toHaveText('blocked');
      held.releaseRedirect();
      // A non-blocking loader runs for its own request alone, so it redirects once.
      await expect(page.locator('#loader-redirect-blocked-attempts')).toHaveText('1');
      await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
      await expect(page.locator('#loader-redirect-error')).toHaveText(
        'Route loader redirect completed without data.'
      );
      await expect(page.locator('#loader-redirect-value')).toHaveCount(0);
      expect(new URL(page.url()).searchParams.has('sort')).toBe(false);
    } finally {
      held.releaseRedirect();
      held.releaseData();
    }
  });

  for (const mode of ['hash', 'same']) {
    test(`reports a ${mode} redirect without a previous value`, async ({ page, context }) => {
      await page.goto(base);
      await page.waitForFunction(() => (window as any)._qwikEv?.roots);
      await context.addCookies([
        { name: 'loader-redirect-mode', value: mode, url: new URL('/', page.url()).href },
      ]);
      await sendLoaderRequestsTogether(page);
      await page.locator('#loader-redirect-list-link').click();
      await expect(page.locator('#loader-redirect-error')).toHaveText(
        'Route loader redirect completed without data.'
      );
      await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
      await expect(page.locator('#loader-redirect-value')).toHaveCount(0);
    });
  }

  test('settles an old undefined loader after reloading the list and leaving it', async ({
    page,
  }) => {
    await page.goto(base + 'list/?sort=undefined&kind=undefined');
    await waitForQwikloader(page);
    const settle = page.locator('#loader-redirect-settle');
    const completed = page.locator('#loader-redirect-completed');
    await settle.click();
    await expect(completed).toHaveText('1');
    const first = await page.evaluateHandle(() => (window as any).__settledList.list);
    await page.evaluate(() => (window as any).__settledList.navigate());
    await settle.click();
    await expect(completed).toHaveText('2');
    expect(await first.evaluate((list) => list === (window as any).__settledList.list)).toBe(true);
    await expect(page.locator('#loader-redirect-value')).toHaveText('undefined');
    await page.locator('#loader-redirect-home-link').click();
    await expect(page.locator('#loader-redirect-home')).toBeVisible();
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await first.evaluate(async (list) => {
      list.invalidate(true);
      await list.promise();
    });
    expect(requests.filter((url) => url.includes('/q-loader-redirect-list.'))).toEqual([]);
  });

  for (const previous of [
    { name: 'object', search: '?sort=old', text: '3 items, sorted by old', read: 'old' },
    {
      name: 'undefined',
      search: '?sort=undefined&kind=undefined',
      text: 'undefined',
      read: 'undefined',
    },
  ]) {
    test(`keeps a previous ${previous.name} readable during a redirect`, async ({ page }) => {
      await page.goto(`${base}list/${previous.search}`);
      await expect(page.locator('#loader-redirect-value')).toHaveText(previous.text);
      await page.waitForFunction(() => (window as any)._qwikEv?.roots);
      const held = await holdRedirect(page);
      try {
        await page.locator('#loader-redirect-again').click();
        await expect(page.locator('#loader-redirect-pending')).toHaveText('pending');
        held.releaseRedirect();
        await expect(page).toHaveURL(/list\/\?sort=new/);
        await expect(page.locator('#loader-redirect-pending')).toHaveText('pending');
        await expect(page.locator('#loader-redirect-value')).toHaveText(previous.text);
        await page.locator('#loader-redirect-read').click();
        await expect(page.locator('#loader-redirect-read-value')).toHaveText(previous.read);
        held.releaseData();
        await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by new');
        await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
      } finally {
        held.releaseRedirect();
        held.releaseData();
      }
    });

    test(`settles a blocked redirect with a previous ${previous.name}`, async ({ page }) => {
      await page.goto(base);
      await page.waitForFunction(() => (window as any)._qwikEv?.roots);
      await page.locator(`#loader-redirect-${previous.name}-link`).click();
      await expect(page.locator('#loader-redirect-value')).toHaveText(previous.text);
      await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
      await page.locator('#loader-redirect-block').click();
      await expect(page.locator('#loader-redirect-block')).toHaveText('blocked');
      const held = await holdRedirect(page);
      try {
        await page.locator('#loader-redirect-again').click();
        await expect(page.locator('#loader-redirect-pending')).toHaveText('pending');
        held.releaseRedirect();
        await expect(page.locator('#loader-redirect-blocked-attempts')).toHaveText('1');
        await page.locator('#loader-redirect-settle').click();
        await expect(page.locator('#loader-redirect-completed')).toHaveText('1');
        await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
        await expect(page.locator('#loader-redirect-value')).toHaveText(previous.text);
        await page.locator('#loader-redirect-read').click();
        await expect(page.locator('#loader-redirect-read-value')).toHaveText(previous.read);
        expect(new URL(page.url()).searchParams.has('sort')).toBe(false);
      } finally {
        held.releaseRedirect();
        held.releaseData();
      }
    });

    test(`settles a hash redirect with a previous ${previous.name}`, async ({ page, context }) => {
      await page.goto(base);
      await page.waitForFunction(() => (window as any)._qwikEv?.roots);
      await page.locator(`#loader-redirect-${previous.name}-link`).click();
      await expect(page.locator('#loader-redirect-value')).toHaveText(previous.text);
      await context.addCookies([
        { name: 'loader-redirect-mode', value: 'hash', url: new URL('/', page.url()).href },
      ]);
      await page.locator('#loader-redirect-refresh').click();
      await expect(page).toHaveURL(/#items$/);
      await page.locator('#loader-redirect-settle').click();
      await expect(page.locator('#loader-redirect-completed')).toHaveText('1');
      await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
      await expect(page.locator('#loader-redirect-value')).toHaveText(previous.text);
      await page.locator('#loader-redirect-read').click();
      await expect(page.locator('#loader-redirect-read-value')).toHaveText(previous.read);
    });

    test(`settles a superseded redirect with a previous ${previous.name} when both attempts are blocked`, async ({
      page,
    }) => {
      await page.goto(base);
      await page.waitForFunction(() => (window as any)._qwikEv?.roots);
      await page.locator(`#loader-redirect-${previous.name}-link`).click();
      await expect(page.locator('#loader-redirect-value')).toHaveText(previous.text);
      await page.locator('#loader-redirect-block').click();
      await expect(page.locator('#loader-redirect-block')).toHaveText('blocked');
      await page.locator('#loader-redirect-defer').click();
      await expect(page.locator('#loader-redirect-defer')).toHaveText('deferred');
      const held = await holdRedirect(page);
      try {
        await page.locator('#loader-redirect-again').click();
        await expect(page.locator('#loader-redirect-pending')).toHaveText('pending');
        held.releaseRedirect();
        await expect(page.locator('#loader-redirect-release-guard')).toBeEnabled();
        await page.locator('#loader-redirect-home-link').click();
        await expect(page.locator('#loader-redirect-blocked-attempts')).toHaveText('1');
        await page.locator('#loader-redirect-settle').click();
        await expect(page.locator('#loader-redirect-completed')).toHaveText('1');
        await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
        await expect(page.locator('#loader-redirect-value')).toHaveText(previous.text);
        await expect(page.locator('#loader-redirect-release-guard')).toBeEnabled();
        await page.locator('#loader-redirect-release-guard').click();
        await expect(page.locator('#loader-redirect-release-guard')).toBeDisabled();
      } finally {
        held.releaseRedirect();
        held.releaseData();
      }
    });

    test(`settles a redirect that reuses a loader with a previous ${previous.name}`, async ({
      page,
      context,
    }) => {
      await page.goto(base);
      await page.waitForFunction(() => (window as any)._qwikEv?.roots);
      await page.locator(`#loader-redirect-${previous.name}-link`).click();
      await expect(page.locator('#loader-redirect-value')).toHaveText(previous.text);
      await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
      await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
      const requests: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('/q-loader-redirect-list.')) {
          requests.push(request.url());
        }
      });
      await context.addCookies([
        { name: 'loader-redirect-mode', value: 'search', url: new URL('/', page.url()).href },
      ]);
      await page.locator('#loader-redirect-refresh').click();
      await expect(page).toHaveURL(/noise=one$/);
      await page.locator('#loader-redirect-settle').click();
      await expect(page.locator('#loader-redirect-completed')).toHaveText('1');
      await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
      await expect(page.locator('#loader-redirect-value')).toHaveText(previous.text);
      await page.locator('#loader-redirect-read').click();
      await expect(page.locator('#loader-redirect-read-value')).toHaveText(previous.read);
      await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
      expect(requests).toHaveLength(1);
    });

    test(`finishes an accepted redirect with a previous ${previous.name} while a newer guard waits for its loader`, async ({
      page,
      context,
    }) => {
      await page.goto(base);
      await page.waitForFunction(() => (window as any)._qwikEv?.roots);
      await page.locator(`#loader-redirect-${previous.name}-link`).click();
      await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
      await page.locator('#loader-redirect-wait-before-leave').click();
      await context.addCookies([
        { name: 'loader-redirect-mode', value: 'search', url: new URL('/', page.url()).href },
      ]);
      await page.locator('#loader-redirect-refresh').click();
      await expect(page.locator('#loader-redirect-blocked-attempts')).toHaveText('1');
      await page.locator('#loader-redirect-settle').click();
      await expect(page.locator('#loader-redirect-completed')).toHaveText('1');
      await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
      await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
      await expect(page.locator('#loader-redirect-value')).toHaveText(previous.text);
      await expect(page).toHaveURL(/noise=one$/);
    });
  }

  const deferListRedirect = async (page: Page) => {
    await page.goto(base);
    await waitForQwikloader(page);
    const held = await holdRedirect(page);
    await page.locator('#loader-redirect-list-link').click();
    await expect(page.locator('#loader-redirect-list')).toBeVisible();
    await page.locator('#loader-redirect-defer').click();
    await expect(page.locator('#loader-redirect-defer')).toHaveText('deferred');
    held.releaseRedirect();
    return held.releaseData;
  };

  test('keeps a deferred redirect pending when the current navigation is repeated', async ({
    page,
  }) => {
    const releaseData = await deferListRedirect(page);
    try {
      await expect(page.locator('#loader-redirect-release-guard')).toBeEnabled();
      await page.locator('#loader-redirect-repeat').click();
      await expect(page.locator('#loader-redirect-repeated')).toHaveText('1');
      await expect(page.locator('#loader-redirect-pending')).toHaveText('pending');
      await expect(page.locator('#loader-redirect-error')).toHaveCount(0);
      await page.locator('#loader-redirect-release-guard').click();
      await expect(page.locator('#loader-redirect-error')).toHaveText(
        'Route loader redirect completed without data.'
      );
      await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
    } finally {
      releaseData();
    }
  });

  for (const [target, steps] of [
    ['the list', -1],
    ['Home', -2],
  ] as const) {
    test(`keeps the pending sort and the previous list when a guard blocks Back to ${target}`, async ({
      page,
    }) => {
      await page.goto(base);
      await waitForQwikloader(page);
      await page.locator('#loader-redirect-list-link').click();
      const list = page.locator('#loader-redirect-value');
      await expect(list).toHaveText('3 items, sorted by new');
      const block = page.locator('#loader-redirect-block');
      await block.click();
      await expect(block).toHaveText('blocked');

      const check = routeCheckOf(base + 'list/') + '?sort=other';
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(check, async (route) => {
        await held;
        await route.continue();
      });
      try {
        const requested = page.waitForRequest(check);
        await page.locator('#loader-redirect-other-link').click();
        await requested;
        await expect(page.locator('#loader-redirect-navigation')).toHaveText('navigating');
        await page.evaluate((delta) => history.go(delta), steps);
        await expect(page.locator('#loader-redirect-blocked-attempts')).toHaveText('1');
        await expect(page).toHaveURL(base + 'list/?sort=other');
        await expect(list).toHaveText('3 items, sorted by new');
      } finally {
        release();
      }

      await expect(list).toHaveText('3 items, sorted by other');
      await block.click();
      await expect(block).toHaveText('allowed');
      await page.goBack();
      await expect(page).toHaveURL(base + 'list/?sort=new');
      await expect(list).toHaveText('3 items, sorted by new');
    });
  }

  for (const outcome of ['succeeds', 'fails']) {
    test(`keeps history when a route check ${outcome} while Back waits for confirmation`, async ({
      page,
    }) => {
      await page.goto(base + 'list/?sort=old');
      await waitForQwikloader(page);
      const list = page.locator('#loader-redirect-value');
      const navigation = page.locator('#loader-redirect-navigation');
      await page.getByRole('link', { name: 'New sort' }).click();
      await expect(list).toHaveText('3 items, sorted by new');
      await expect(navigation).toHaveText('idle');
      const defer = page.locator('#loader-redirect-defer');
      await defer.click();
      await expect(defer).toHaveText('deferred');

      const { requested } = await holdCheck(page, otherSortCheck);
      await page.locator('#loader-redirect-other-link').click();
      const check = await requested;
      await page.goBack();
      const reject = page.locator('#loader-redirect-release-guard');
      await expect(reject).toBeEnabled();
      const failed = outcome === 'fails';
      await (failed ? check.abort() : check.continue());
      await expect(navigation).toHaveText('idle');
      await expect(page).toHaveURL(base + 'list/?sort=new');

      await reject.click();
      await expect(reject).toBeDisabled();
      const current = failed ? 'new' : 'other';
      await expect(page).toHaveURL(base + 'list/?sort=' + current);
      await expect(list).toHaveText('3 items, sorted by ' + current);

      await page.goBack();
      if (!failed) {
        await page.getByRole('button', { name: 'Allow deferred navigation' }).click();
      }
      const previous = failed ? 'old' : 'new';
      await expect(page).toHaveURL(base + 'list/?sort=' + previous);
      await expect(list).toHaveText('3 items, sorted by ' + previous);
    });
  }

  test('restores the pending sort when a guard throws on Back', async ({ page }) => {
    await page.goto(base + 'list/?sort=new');
    await waitForQwikloader(page);
    const list = page.locator('#loader-redirect-value');
    const navigation = page.locator('#loader-redirect-navigation');
    await expect(list).toHaveText('3 items, sorted by new');
    await page.locator('#loader-redirect-defer').click();
    await expect(page.locator('#loader-redirect-defer')).toHaveText('deferred');

    const held = await holdRedirect(page);
    try {
      await page.locator('#loader-redirect-other-link').click();
      await expect(navigation).toHaveAttribute('data-url', '?sort=other');
      await expect(page.locator('#loader-redirect-pending')).toHaveText('pending');
      await page.goBack();
      const guard = page.locator('#loader-redirect-fail-guard');
      await guard.click();
      await expect(guard).toBeDisabled();
      await expect(navigation).toHaveAttribute('data-error', 'Navigation guard failed.');
    } finally {
      held.releaseData();
      held.releaseRedirect();
    }

    await expect(list).toHaveText('3 items, sorted by other');
    await expect(navigation).toHaveText('idle');
    await expect(navigation).toHaveAttribute('data-url', '?sort=other');
    await expect(page).toHaveURL(base + 'list/?sort=other');
  });

  test('restores the hash when a guard blocks Back while the list loads', async ({ page }) => {
    await page.goto(base + 'list/?sort=new');
    await waitForQwikloader(page);
    const list = page.locator('#loader-redirect-value');
    await expect(list).toHaveText('3 items, sorted by new');
    const navigation = page.locator('#loader-redirect-navigation');
    const held = await holdRedirect(page);
    try {
      await page.locator('#loader-redirect-other-link').click();
      await expect(navigation).toHaveAttribute('data-url', '?sort=other');
      await expect(page.locator('#loader-redirect-pending')).toHaveText('pending');
      await page.locator('#loader-redirect-hash-link').click();
      await expect(navigation).toHaveAttribute('data-url', '?sort=other#items');
      const block = page.locator('#loader-redirect-block');
      await block.click();
      await expect(block).toHaveText('blocked');
      await page.evaluate(() => history.go(-2));
      await expect(page.locator('#loader-redirect-blocked-attempts')).toHaveText('1');
      await expect(page).toHaveURL(base + 'list/?sort=other#items');
    } finally {
      held.releaseData();
      held.releaseRedirect();
    }

    await expect(list).toHaveText('3 items, sorted by other');
    await page.goBack();
    await expect(page).toHaveURL(base + 'list/?sort=other');
  });

  test('restores a plain anchor when a guard blocks Back before the first SPA navigation', async ({
    page,
  }) => {
    await page.goto(base + 'list/?sort=other');
    await waitForQwikloader(page);
    const block = page.locator('#loader-redirect-block');
    await block.click();
    await expect(block).toHaveText('blocked');
    // Keep both entries in the same document without navigating.
    await page.evaluate(() => {
      history.replaceState(null, '', '?sort=new');
      history.pushState(null, '', '?sort=other');
    });
    const attempts = page.locator('#loader-redirect-blocked-attempts');
    await page.locator('#loader-redirect-home-link').click();
    await expect(attempts).toHaveText('1');
    await page.getByRole('link', { name: 'Items', exact: true }).click();
    await expect(page).toHaveURL(base + 'list/?sort=other#items');

    await page.evaluate(() => history.go(-2));
    await expect(attempts).toHaveText('2');
    await expect(page).toHaveURL(base + 'list/?sort=other#items');
  });

  for (const forward of [false, true]) {
    const name = forward
      ? 'ignores late permission for Back after Forward'
      : 'keeps the hash when a late guard blocks Back';
    test(name, async ({ page }) => {
      await page.goto(base + 'list/?sort=new');
      await waitForQwikloader(page);
      await page.locator('#loader-redirect-other-link').click();
      const list = page.locator('#loader-redirect-value');
      await expect(list).toHaveText('3 items, sorted by other');
      const navigation = page.locator('#loader-redirect-navigation');
      await expect(navigation).toHaveText('idle');
      await page.locator('#loader-redirect-defer').click();
      await expect(page.locator('#loader-redirect-defer')).toHaveText('deferred');

      await page.goBack();
      const guard = forward
        ? page.getByRole('button', { name: 'Allow deferred navigation' })
        : page.locator('#loader-redirect-release-guard');
      await expect(guard).toBeEnabled();
      if (forward) {
        await page.goForward();
        await expect(page).toHaveURL(base + 'list/?sort=other');
      } else {
        await page.locator('#loader-redirect-hash-link').click();
        await expect(navigation).toHaveAttribute('data-url', '?sort=other#items');
      }
      await guard.click();
      await expect(guard).toBeDisabled();
      await expect(navigation).toHaveText('idle');
      const target = forward ? '?sort=other' : '?sort=other#items';
      await expect(page).toHaveURL(base + 'list/' + target);
      await expect(navigation).toHaveAttribute('data-url', target);
      await expect(list).toHaveText('3 items, sorted by other');
    });
  }

  test('stays navigating when sorting finishes before a pending save', async ({ page }) => {
    await page.goto(base + 'list/?sort=new');
    await waitForQwikloader(page);
    await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by new');
    const navigation = page.locator('#loader-redirect-navigation');
    const link = page.locator('#loader-redirect-other-link');
    const list = await holdCheck(page, loaderRequests('redirect-list'));
    // Expiring the last interceptor releases pending requests in Chromium.
    let hold!: (route: Route) => void;
    const save = new Promise<Route>((resolve) => (hold = resolve));
    await page.route('**/*qaction=*', hold);
    await link.click();
    await expect(navigation).toHaveAttribute('data-url', '?sort=other');
    await expect(link).toHaveAttribute('data-navigating', '');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const post = await save;

    await (await list.requested).continue();
    await expect(link).not.toHaveAttribute('data-navigating');
    await page.locator('#loader-redirect-read').click();
    await expect(page.locator('#loader-redirect-read-value')).toHaveText('other');
    await expect(page.locator('#save-result')).toBeEmpty();
    await expect(navigation).toHaveText('navigating', { timeout: 5000 });

    await post.continue();
    await expect(page.locator('#save-result')).toHaveText('Saved');
    await expect(navigation).toHaveText('idle');
  });

  const startGuardedNavigation = async (page: Page, mode = 'link') => {
    await page.goto(mode === 'Back' ? base + 'list/?sort=new' : base);
    await waitForQwikloader(page);
    if (mode === 'Back') {
      await page.locator('#loader-redirect-home-link').click();
    }
    await page.locator('#loader-redirect-object-link').click();
    await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by old');
    await page.locator('#loader-redirect-defer').click();
    await expect(page.locator('#loader-redirect-defer')).toHaveText('deferred');
    if (mode === 'Back') {
      await page.evaluate(() => history.go(-2));
    } else if (mode === 'direct') {
      const link = page.getByRole('link', { name: 'New sort' });
      await link.click();
      await expect(link).toHaveAttribute('data-navigating', '');
    } else {
      await page.route(routeCheckOf(base + 'list/') + '?sort=other', (route) =>
        route.fulfill({ json: { r: '?sort=new' } })
      );
      await page.locator('#loader-redirect-other-' + mode).click();
    }
    await expect(page.locator('#loader-redirect-release-guard')).toBeEnabled();
  };

  test('keeps a redirect guard when nav(1) has no Forward entry', async ({ page }) => {
    await startGuardedNavigation(page);
    await page.locator('#loader-redirect-settle').click();
    await expect(page.locator('#loader-redirect-completed')).toHaveText('1');
    const link = page.locator('#loader-redirect-other-link');
    await page.evaluate(() => (window as any).__settledList.navigate(1));
    await expect(link).toHaveAttribute('data-navigating', '');
    await page.locator('#loader-redirect-release-guard').click();
    await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
    await expect(link).not.toHaveAttribute('data-navigating');
    await expect(page).toHaveURL(base + 'list/?sort=old');
  });

  for (const mode of ['link', 'replace', 'direct', 'Back']) {
    const target = mode === 'direct' || mode === 'Back' ? mode : `redirect after a ${mode}`;
    test(`saving cancels a deferred ${target} navigation`, async ({ page }) => {
      await startGuardedNavigation(page, mode);
      const navigation = page.locator('#loader-redirect-navigation');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.locator('#save-result')).toHaveText('Saved');
      await expect(page).toHaveURL(base + 'list/?sort=old');
      await expect(navigation).toHaveText('idle');
      await expect(page.locator('a[data-navigating]')).toHaveCount(0);

      const allow = page.getByRole('button', { name: 'Allow deferred navigation' });
      await allow.click();
      await expect(allow).toBeDisabled();
      await expect(navigation).toHaveText('idle');
      await expect(navigation).toHaveAttribute('data-url', '?sort=old');
      await expect(page).toHaveURL(base + 'list/?sort=old');
      await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by old');
      if (mode === 'Back') {
        await page.goBack();
        await expect(page.locator('#loader-redirect-home')).toBeVisible();
      }
    });
  }

  for (const change of ['a hash link', 'a native hash change']) {
    test(`rejects a pending redirect after ${change}`, async ({ page }) => {
      await startGuardedNavigation(page);
      const link = page.locator('#loader-redirect-other-link');
      const navigation = page.locator('#loader-redirect-navigation');
      await expect(link).toHaveAttribute('data-navigating', '');
      if (change === 'a hash link') {
        await page.locator('#loader-redirect-hash-link').click();
      } else {
        await page.evaluate(() => {
          location.hash = 'items';
        });
      }
      await expect(page).toHaveURL(base + 'list/?sort=other#items');
      await page.locator('#loader-redirect-release-guard').click();
      await expect(navigation).toHaveText('idle');
      await expect(link).not.toHaveAttribute('data-navigating');
      await expect(page).toHaveURL(base + 'list/?sort=old');
      await expect(navigation).toHaveAttribute('data-url', '?sort=old');
      await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by old');
    });
  }

  const deferNewSortDuringCheck = async (page: Page, decision: string) => {
    await page.goto(base + 'list/?sort=old');
    await waitForQwikloader(page);
    const list = page.locator('#loader-redirect-value');
    await expect(list).toHaveText('3 items, sorted by old');
    await page.locator('#loader-redirect-defer').click();
    await expect(page.locator('#loader-redirect-defer')).toHaveText('deferred');
    const { requested } = await holdCheck(page, otherSortCheck);
    await page.locator('#loader-redirect-other-link').click();
    const check = await requested;
    await expect(page).toHaveURL(base + 'list/?sort=other');
    const link = page.getByRole('link', { name: 'New sort' });
    await link.click();
    const guard = page.getByRole('button', { name: `${decision} deferred navigation` });
    await expect(guard).toBeEnabled();
    return { check, link, guard, list };
  };

  test('ignores a late redirect while the new sort waits for permission', async ({ page }) => {
    const { check, guard, list } = await deferNewSortDuringCheck(page, 'Allow');
    let visitedHome = false;
    page.on('framenavigated', (frame) => {
      visitedHome ||= new URL(frame.url()).pathname === base;
    });
    await check.fulfill({ json: { r: base } });
    await (await check.request().response())?.finished();
    await guard.click();
    await expect(page).toHaveURL(base + 'list/?sort=new');
    await expect(list).toHaveText('3 items, sorted by new');
    expect(visitedHome).toBe(false);
  });

  for (const decision of ['Allow', 'Reject']) {
    test(`an earlier failed route check keeps the newer guard waiting for ${decision}`, async ({
      page,
    }) => {
      const { check, link, guard, list } = await deferNewSortDuringCheck(page, decision);
      const navigation = page.locator('#loader-redirect-navigation');

      await check.abort();
      await expect(page).toHaveURL(base + 'list/?sort=old');
      await expect(navigation).toHaveText('idle');
      await expect(link).toHaveAttribute('data-navigating', '');
      await guard.click();
      await expect(link).not.toHaveAttribute('data-navigating');
      const sort = decision === 'Allow' ? 'new' : 'old';
      await expect(page).toHaveURL(base + 'list/?sort=' + sort);
      await expect(navigation).toHaveAttribute('data-url', '?sort=' + sort);
      await expect(navigation).toHaveText('idle');
      await expect(list).toHaveText('3 items, sorted by ' + sort);
    });
  }

  test('a superseded link stops waiting while the next route check is pending', async ({
    page,
  }) => {
    await page.goto(base + 'list/?sort=old');
    await waitForQwikloader(page);
    await page.locator('#loader-redirect-defer').click();
    await expect(page.locator('#loader-redirect-defer')).toHaveText('deferred');
    const first = page.getByRole('link', { name: 'New sort' });
    await first.click();
    await expect(page.locator('#loader-redirect-release-guard')).toBeEnabled();
    await expect(first).toHaveAttribute('data-navigating', '');

    const { requested } = await holdCheck(page, otherSortCheck);
    const next = page.locator('#loader-redirect-other-link');
    await next.click();
    const check = await requested;
    await expect(first).not.toHaveAttribute('data-navigating');
    await expect(next).toHaveAttribute('data-navigating', '');
    await check.continue();
    await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by other');
  });

  test('finishes a pending redirect after a cancelled beforeunload', async ({ page }) => {
    await startGuardedNavigation(page);
    const link = page.locator('#loader-redirect-other-link');
    await expect(link).toHaveAttribute('data-navigating', '');
    await page.evaluate(() => {
      window.addEventListener('beforeunload', (event) => event.preventDefault(), { once: true });
      window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    });
    await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
    await expect(link).not.toHaveAttribute('data-navigating');
    await expect(page).toHaveURL(base + 'list/?sort=old');

    const guard = page.getByRole('button', { name: 'Allow deferred navigation' });
    await guard.click();
    await expect(guard).toBeDisabled();
    await expect(page).toHaveURL(base + 'list/?sort=old');
    await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by old');
  });

  test('stays on the current list when a route redirect guard throws', async ({ page }) => {
    await startGuardedNavigation(page);
    await page.locator('#loader-redirect-fail-guard').click();
    await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
    await expect(page).toHaveURL(base + 'list/?sort=old');
    await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by old');
  });

  for (const attempt of ['the Home link', 'Back to Home']) {
    test(`finishes a pending redirect when a guard blocks ${attempt}`, async ({ page }) => {
      await startGuardedNavigation(page);
      const link = page.locator('#loader-redirect-other-link');
      await expect(link).toHaveAttribute('data-navigating', '');
      await page.locator('#loader-redirect-block').click();
      await expect(page.locator('#loader-redirect-block')).toHaveText('blocked');
      if (attempt === 'the Home link') {
        await page.locator('#loader-redirect-home-link').click();
      } else {
        // Home precedes the visible list and the pending entry.
        await page.evaluate(() => history.go(-2));
      }
      await expect(page.locator('#loader-redirect-blocked-attempts')).toHaveText('1');

      await expect(page.locator('#loader-redirect-navigation')).toHaveText('idle');
      await expect(link).not.toHaveAttribute('data-navigating');
      await expect(page).toHaveURL(base + 'list/?sort=old');

      const guard = page.locator('#loader-redirect-release-guard');
      await guard.click();
      await expect(guard).toBeDisabled();
      await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by old');
      await expect(page).toHaveURL(base + 'list/?sort=old');
    });
  }

  test('Back skips a pending redirect replaced by an allowed click on Home', async ({ page }) => {
    await startGuardedNavigation(page);
    await page.locator('#loader-redirect-home-link').click();
    await expect(page.locator('#loader-redirect-home')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(base + 'list/?sort=old');
    await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by old');
  });

  test('reports a rejected navigation preparation as a loader error', async ({ page }) => {
    const releaseData = await deferListRedirect(page);
    try {
      await expect(page.locator('#loader-redirect-fail-guard')).toBeEnabled();
      await page.locator('#loader-redirect-fail-guard').click();
      await expect(page.locator('#loader-redirect-error')).toHaveText('Navigation guard failed.');
      await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
    } finally {
      releaseData();
    }
  });

  for (const outcome of ['release', 'fail']) {
    test(`waits for the replacement when a superseded guard ${outcome === 'fail' ? 'throws' : 'blocks'}`, async ({
      page,
    }) => {
      const releaseData = await deferListRedirect(page);
      try {
        const guard = page.locator(`#loader-redirect-${outcome}-guard`);
        await expect(guard).toBeEnabled();
        await page.locator('#loader-redirect-other-link').click();
        await expect(page).toHaveURL(/sort=other$/);
        await guard.click();
        await expect(guard).toBeDisabled();
        await expect(page.locator('#loader-redirect-pending')).toHaveText('pending');
        await expect(page.locator('#loader-redirect-error')).toHaveCount(0);
        releaseData();
        await expect(page.locator('#loader-redirect-value')).toHaveText('3 items, sorted by other');
        await expect(page.locator('#loader-redirect-pending')).toHaveText('ready');
      } finally {
        releaseData();
      }
    });
  }
});

test.describe('a Link click away from a page that shows its loader as pending', () => {
  test('the page stays on screen until the next page replaces it: a click on Home from the list keeps "Loading" visible while the home page loads', async ({
    page,
  }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await page.route(loaderRequests('redirect-list'), () => {});
    let releaseHome!: () => void;
    const homeGate = new Promise<void>((resolve) => (releaseHome = resolve));
    try {
      await page.locator('#loader-redirect-list-link').click();
      await expect(page.locator('#loader-redirect-loading')).toBeVisible();
      const heldChunks: string[] = [];
      await page.route('**/*.js', async (route) => {
        heldChunks.push(route.request().url());
        await homeGate;
        await route.continue();
      });
      await page.locator('#loader-redirect-home-link').click();
      await expect.poll(() => heldChunks.length).toBeGreaterThan(0);
      await expect(page.locator('#loader-redirect-loading')).toBeVisible();
      releaseHome();
      await expect(page.locator('#loader-redirect-home')).toBeVisible();
    } finally {
      releaseHome();
    }
  });
});
