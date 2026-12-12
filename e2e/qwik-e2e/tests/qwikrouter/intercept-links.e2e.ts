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

test.describe('plain link interception', () => {
  test.use({ javaScriptEnabled: true });

  test('navigates plain links without reloading the page', async ({ page }) => {
    await open(page, `${PAGE}?interceptlinks`);

    await page.locator('#plain').click();

    await expect(page.locator('#intercept-links-target')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(TARGET);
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

  test('asks usePreventNavigate$ with the destination of a plain link', async ({ page }) => {
    await open(page, '/qwikrouter-test/prevent-navigate/?interceptlinks');
    const count = page.locator('#pn-runcount');
    // The callback is registered by a visible task; a cancelled beforeunload proves it is in.
    await expect
      .poll(() =>
        page.evaluate(() => {
          window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
          return document.querySelector('#pn-runcount')?.textContent;
        })
      )
      .not.toBe('0');
    const runs = Number(await count.textContent());
    const toggleDirty = page.locator('#pn-button');
    await toggleDirty.click();
    await expect(toggleDirty).toHaveText('is dirty');

    await page.locator('#pn-a').click();

    await expect(count).toHaveText(String(runs + 1));
    await expect(page.locator('#pn-confirm-text')).toContainText('/qwikrouter-test/?');
    expect(new URL(page.url()).pathname).toBe('/qwikrouter-test/prevent-navigate/');
    expect(await isSamePage(page)).toBe(true);
  });
});
