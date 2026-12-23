import { expect, test } from '@playwright/test';
import { waitForQwikloader } from '../e2e-helpers';

const base = '/qwikrouter-test/infix-routes/';

test('server requests use the matching sibling page and trim its parameter', async ({ page }) => {
  for (const [segment, text] of [
    ['camera', 'Product camera'],
    ['camera-reviews', 'Reviews camera'],
    ['compare-camera', 'Compare camera'],
  ]) {
    const response = await page.goto(`${base}${segment}/`);
    expect(response?.status()).toBe(200);
    await expect(page.locator('#infix-result')).toHaveText(text);
  }
});

test('client navigation can move from a plain parameter route to its infix sibling', async ({
  page,
}) => {
  await page.goto(`${base}camera/`);
  await waitForQwikloader(page);
  await page.evaluate(() => ((window as any).__infixNavigation = true));
  await page.locator('#infix-reviews').click();
  await expect(page.locator('#infix-result')).toHaveText('Reviews camera');
  await expect(page).toHaveURL(new RegExp(`${base}camera-reviews/$`));
  expect(await page.evaluate(() => (window as any).__infixNavigation)).toBe(true);
});
