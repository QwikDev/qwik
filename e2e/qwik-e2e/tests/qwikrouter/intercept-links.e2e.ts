import { expect, test, type Page } from '@playwright/test';

const PAGE = '/qwikrouter-test/intercept-links/';
const TARGET = '/qwikrouter-test/intercept-links/target/';

const open = async (page: Page, url: string) => {
  await page.goto(url);
  // The listener is installed by the lazily loaded SPA init script.
  await expect.poll(() => page.evaluate(() => !!(window as any)._qRouterLinks)).toBe(true);
  await page.evaluate(() => ((window as any).__samePage = true));
};

const isSamePage = (page: Page) => page.evaluate(() => (window as any).__samePage === true);

// The second click lands right after the URL changed, before the new page can render.
const clickWhileNavigating = (page: Page, first: string, second: string) =>
  page.evaluate(
    ([first, second]) => {
      const pushState = history.pushState;
      history.pushState = function (...args) {
        history.pushState = pushState;
        pushState.apply(this, args);
        queueMicrotask(() => document.querySelector<HTMLAnchorElement>(second)!.click());
      };
      document.querySelector<HTMLAnchorElement>(first)!.click();
    },
    [first, second]
  );

test.describe('plain link interception', () => {
  test.use({ javaScriptEnabled: true });

  test('navigates plain links without reloading the page', async ({ page }) => {
    await open(page, `${PAGE}?interceptlinks`);

    await page.locator('#plain').click();

    await expect(page.locator('#intercept-links-target')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(TARGET);
    expect(await isSamePage(page)).toBe(true);
  });

  for (const second of ['#plain', '#plain-again']) {
    test(`a second click on ${second} while navigating keeps the navigation without reloading`, async ({
      page,
    }) => {
      await open(page, `${PAGE}?interceptlinks`);
      await clickWhileNavigating(page, '#plain', second);

      await expect(page.locator('#intercept-links-target')).toBeVisible();
      expect(await isSamePage(page)).toBe(true);
    });
  }

  test('resolves a relative link clicked while another page loads against the page shown', async ({
    page,
  }) => {
    await open(page, `${PAGE}?interceptlinks`);
    // `./?interceptlinks` would point into the target page once its URL is pushed.
    await clickWhileNavigating(page, '#plain-again', '#self');

    await expect(page).toHaveURL(new RegExp(`${PAGE}\\?interceptlinks$`));
    await expect(page.locator('#intercept-links-page')).toBeVisible();
    expect(await isSamePage(page)).toBe(true);
  });

  test('resolves a relative link clicked while the next page loads its data against the page shown', async ({
    page,
  }) => {
    await open(page, `${PAGE}?interceptlinks`);
    let release!: () => void;
    let requested!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const loading = new Promise<void>((resolve) => (requested = resolve));
    await page.route('**/intercept-links/target/q-loader-*', async (route) => {
      requested();
      await gate;
      await route.continue();
    });

    await page.locator('#plain-again').click();
    await loading;
    await page.locator('#self').click();
    release();

    await expect(page).toHaveURL(new RegExp(`${PAGE}\\?interceptlinks$`));
    await expect(page.locator('#intercept-links-page')).toBeVisible();
    expect(await isSamePage(page)).toBe(true);
  });

  test('resolves plain links against <base href> like the browser', async ({ page }) => {
    await open(page, `${PAGE}?interceptlinks`);
    await page.evaluate(() => {
      const base = document.createElement('base');
      base.href = '/qwikrouter-test/';
      document.head.prepend(base);
      const link = document.createElement('a');
      link.id = 'based';
      link.setAttribute('href', 'intercept-links/target/');
      link.textContent = 'Based link';
      document.body.append(link);
    });

    await page.locator('#based').click();

    await expect(page.locator('#intercept-links-target')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(TARGET);
    expect(await isSamePage(page)).toBe(true);
  });

  test('scrolls to the top for a plain link to the current page, without reloading', async ({
    page,
  }) => {
    await open(page, `${TARGET}?interceptlinks`);
    await page.evaluate(() => {
      const self = document.createElement('a');
      self.setAttribute('href', location.pathname + location.search);
      document.body.append(self);
      document.body.style.minHeight = '5000px';
      window.scrollTo(0, 2000);
      (window as any).__self = self;
    });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.evaluate(() => (window as any).__self.click());

    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    expect(await isSamePage(page)).toBe(true);
  });

  test('keeps navigating plain links after a client-side navigation', async ({ page }) => {
    await open(page, `${PAGE}?interceptlinks`);

    await page.locator('#router-link').click();
    await expect(page.locator('#intercept-links-target')).toBeVisible();
    await page.goBack();
    await page.locator('#plain').click();

    await expect(page.locator('#intercept-links-target')).toBeVisible();
    expect(await isSamePage(page)).toBe(true);
  });

  test('reloads the page for plain links when not enabled', async ({ page }) => {
    await page.goto(PAGE);
    await page.evaluate(() => ((window as any).__samePage = true));

    await page.locator('#plain').click();

    await expect(page.locator('#intercept-links-target')).toBeVisible();
    expect(await isSamePage(page)).toBe(false);
  });

  test('leaves new tab, external, download and file links to the browser', async ({ page }) => {
    await open(page, `${PAGE}?interceptlinks`);
    // Runs after the router's listener, then stops the browser from following the link.
    await page.evaluate(() => {
      window.addEventListener('click', (event) => {
        (window as any).__prevented = event.defaultPrevented;
        event.preventDefault();
      });
    });

    for (const id of ['new-tab', 'external', 'download', 'file']) {
      await page.locator(`#${id}`).click();
      expect(await page.evaluate(() => (window as any).__prevented), id).toBe(false);
    }
  });

  test('marks the navigating link and the links to the current page', async ({ page }) => {
    await open(page, `${PAGE}?interceptlinks`);
    await expect(page.locator('#self')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#plain')).not.toHaveAttribute('aria-current');
    await page.evaluate(() => {
      const plain = document.querySelector('#plain')!;
      new MutationObserver(() => {
        (window as any).__navigating ||= plain.hasAttribute('data-navigating');
      }).observe(plain, { attributes: true });
    });

    await page.locator('#plain').click();

    await expect(page.locator('#intercept-links-target')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__navigating)).toBe(true);
    await expect(page.locator('#target-self')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#back')).not.toHaveAttribute('aria-current');
  });

  test('prefetches the data of a plain link on hover', async ({ page }) => {
    await open(page, '/qwikrouter-test.prod/intercept-links/?interceptlinks');
    const prefetch = page.waitForResponse(
      (response) => response.url().includes('/intercept-links/target/q-loader-') && response.ok()
    );

    await page.locator('#plain').hover();

    await prefetch;
  });

  for (const id of ['endpoint', 'endpoint-link']) {
    test(`loads an endpoint under a catch-all route from #${id}`, async ({ page }) => {
      await open(page, `${PAGE}?interceptlinks`);

      await page.locator(`#${id}`).click();

      await expect(page.locator('body')).toContainText('registered');
      expect(new URL(page.url()).pathname).toBe(
        '/qwikrouter-test/server-func/eager-registration/check/'
      );
      expect(await isSamePage(page)).toBe(false);
    });
  }

  test('keeps the page usable when an endpoint answers with a download', async ({ page }) => {
    await open(page, `${PAGE}?interceptlinks`);

    const download = page.waitForEvent('download');
    await page.locator('#attachment').click();
    await download;

    await expect(page.locator('#attachment')).not.toHaveAttribute('data-navigating');
    expect(new URL(page.url()).pathname).toBe(PAGE);
    expect(await isSamePage(page)).toBe(true);
    const again = page.waitForEvent('download');
    await page.locator('#attachment').click();
    await again;
    expect(new URL(page.url()).pathname).toBe(PAGE);
    await page.locator('#plain').click();
    await expect(page.locator('#intercept-links-target')).toBeVisible();
  });

  test('lets the browser load a same-origin page of another app', async ({ page }) => {
    await open(page, `${PAGE}?interceptlinks`);
    const loaded: string[] = [];
    page.on('request', (request) => {
      if (request.isNavigationRequest()) {
        loaded.push(new URL(request.url()).pathname);
      }
    });

    await page.locator('#other-app').click();

    // The dev server builds the other app on its first request.
    await expect.poll(() => isSamePage(page).catch(() => true), { timeout: 60_000 }).toBe(false);
    // The browser gets the link as written, without the slash this app would add.
    expect(loaded[0]).toBe('/qwikrouter-test.prod/intercept-links');
  });

  test('going back to a page of another app at a #hash URL loads that page', async ({ page }) => {
    await open(page, `${PAGE}?interceptlinks`);
    // A history entry this app can't render, as a 404 page reached from a stale link would be.
    await page.evaluate(() =>
      history.replaceState(null, '', '/qwikrouter-test.prod/intercept-links/#x')
    );
    await page.locator('#plain-again').click();
    await expect(page.locator('#intercept-links-target')).toBeVisible();

    await page.goBack();

    // The dev server builds the other app on its first request.
    await expect.poll(() => isSamePage(page).catch(() => true), { timeout: 60_000 }).toBe(false);
    await expect(page.locator('#intercept-links-target')).toHaveCount(0);
  });

  test('asks usePreventNavigate$ with the destination of a plain link', async ({ page }) => {
    await open(page, '/qwikrouter-test/prevent-navigate/?interceptlinks');
    // The callback is registered by a visible task; a cancelled beforeunload proves it is in.
    await expect
      .poll(() =>
        page.evaluate(() => {
          window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
          return document.querySelector('#pn-runcount')?.textContent;
        })
      )
      .not.toBe('0');
    const toggleDirty = page.locator('#pn-button');
    await toggleDirty.click();
    await expect(toggleDirty).toHaveText('is dirty');

    await page.locator('#pn-a').click();

    await expect(page.locator('#pn-confirm-text')).toContainText('/qwikrouter-test/?');
    expect(new URL(page.url()).pathname).toBe('/qwikrouter-test/prevent-navigate/');
    expect(await isSamePage(page)).toBe(true);
  });
});
