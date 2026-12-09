import { expect, test } from '@playwright/test';
import { waitForQwikloader } from '../e2e-helpers';

const base = '/qwikrouter-test/server-checks/';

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
    await page.route('**/item/1/q-route.json', (route) =>
      route.fulfill({ json: { r: 'javascript:window.__unsafe=true' } })
    );

    const error = page.waitForEvent('pageerror', { timeout: 5000 });
    await page.locator('#server-checks-item-link').click();

    expect((await error).message).toContain('Unsupported redirect protocol: javascript:');
    expect(await page.evaluate(() => (window as any).__unsafe)).toBeUndefined();
  });
});
