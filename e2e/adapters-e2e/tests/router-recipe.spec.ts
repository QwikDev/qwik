import { expect, test } from '@playwright/test';

// Checks each line of the router recipe in packages/mcp/src/best-practices.ts.
test.describe('router recipe', () => {
  test('the index redirects to the products page', async ({ page }) => {
    await page.goto('/router-recipe/');

    await expect(page).toHaveURL(/\/router-recipe\/products\/$/);
    await expect(page.locator('#cart-count')).toHaveText('Cart: 0');
  });

  test('an action refreshes the layout loader that reads its cookie', async ({ page }) => {
    await page.goto('/router-recipe/');
    const button = page.getByRole('button', { name: 'Add to cart' });

    await button.click();
    await expect(page.locator('#cart-count')).toHaveText('Cart: 1');
    await button.click();
    await expect(page.locator('#cart-count')).toHaveText('Cart: 2');
  });

  test('client navigation to a product keeps the layout loader', async ({ page }) => {
    await page.goto('/router-recipe/products/');
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await expect(page.locator('#cart-count')).toHaveText('Cart: 1');

    await page.getByRole('link', { name: 'Mug' }).click();

    await expect(page.getByRole('heading', { name: 'Mug' })).toBeVisible();
    await expect(page.locator('#cart-count')).toHaveText('Cart: 1');
  });

  test('a loader answers 404 for an unknown product', async ({ request }) => {
    const response = await request.get('/router-recipe/products/teapot/');

    expect(response.status()).toBe(404);
  });

  test('a page URL without its trailing slash answers 301', async ({ request }) => {
    const response = await request.get('/router-recipe/products', { maxRedirects: 0 });

    expect(response.status()).toBe(301);
    expect(response.headers()['location']).toBe('/router-recipe/products/');
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('the form submits the action and shows the new count', async ({ page }) => {
      await page.goto('/router-recipe/products/');

      await page.getByRole('button', { name: 'Add to cart' }).click();

      await expect(page.locator('#cart-count')).toHaveText('Cart: 1');
    });
  });
});
