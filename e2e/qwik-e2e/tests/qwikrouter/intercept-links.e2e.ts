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
