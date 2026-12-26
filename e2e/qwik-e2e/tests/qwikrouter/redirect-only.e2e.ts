import { expect, test } from '@playwright/test';

const start = '/qwikrouter-test.prod/redirect-only/';
const final = '/qwikrouter-test.prod/redirect-only/final/';

test.describe('client navigation to an onGet-only route that redirects', () => {
  test('Link follows the redirect', async ({ page }) => {
    // `serverRewrites` is off here: a full page load, no `q-route.json`.
    const lookups: string[] = [];
    page.on('request', (r) => r.url().includes('q-route.json') && lookups.push(r.url()));
    await page.goto(start);
    await page.locator('[data-test-link="redirect-only"]').click();
    await expect(page.locator('#redirect-only-final')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${final}$`));
    expect(lookups).toEqual([]);
  });

  test('action redirecting to it follows the redirect', async ({ page }) => {
    await page.goto(start);
    await page.locator('#redirect-only-submit').click();
    await expect(page.locator('#redirect-only-final')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${final}$`));
  });
});
