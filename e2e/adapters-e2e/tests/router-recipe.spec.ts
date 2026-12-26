import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));

/** Qwikloader drops clicks that arrive before it listens. */
const waitForQwikloader = async (page: Page) => {
  await expect
    .poll(() => page.evaluate(() => !!(window as any)._qwikEv?.roots).catch(() => false))
    .toBe(true);
};

const markDocument = (page: Page) =>
  page.evaluate(() => {
    (window as any).__recipeDocument = true;
  });

const expectSameDocument = (page: Page) =>
  expect.poll(() => page.evaluate(() => (window as any).__recipeDocument === true)).toBe(true);

const recipeFiles: Record<string, string> = {
  'src/routes/layout.tsx': 'layout.tsx',
  'src/routes/products/index.tsx': 'products/index.tsx',
  'src/routes/products/[id]/index.tsx': 'products/[id]/index.tsx',
  'src/routes/index.tsx': 'index.tsx',
};

const normalizeRecipe = (source: string) =>
  source
    .replaceAll('/router-recipe', '')
    .replace(' id="cart-count"', '')
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim();
      return (
        trimmed !== '<Link href="/products/teapot/">Teapot</Link>' &&
        trimmed !== '<Link href="/">Home</Link>' &&
        !trimmed.startsWith('//')
      );
    })
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();

// Checks each line of the router recipe in packages/mcp/src/best-practices.ts.
test.describe('router recipe', () => {
  test('the shipped recipe matches the e2e copy', () => {
    const guide = readFileSync(join(here, '../../../packages/mcp/src/best-practices.ts'), 'utf8');
    const block = guide.match(/\\`\\`\\`tsx\n([\s\S]*?)\\`\\`\\`/)?.[1];
    expect(block).toBeTruthy();
    const chunks = block!.split(/^\/\/ (src\/routes\/\S+)\n/m).slice(1);
    expect(chunks.length).toBe(Object.keys(recipeFiles).length * 2);
    for (let i = 0; i < chunks.length; i += 2) {
      const route = chunks[i];
      const relative = recipeFiles[route];
      expect(relative, route).toBeTruthy();
      const built = readFileSync(join(here, '../src/routes/router-recipe', relative), 'utf8');
      expect(normalizeRecipe(built), route).toBe(normalizeRecipe(chunks[i + 1]));
    }
  });

  test('the index redirects to the products page', async ({ page }) => {
    await page.goto('/router-recipe/');

    await expect(page).toHaveURL(/\/router-recipe\/products\/$/);
    await expect(page.locator('#cart-count')).toHaveText('Cart: 0');
  });

  test('an action refreshes the layout loader after a link hover', async ({ page }) => {
    await page.goto('/router-recipe/products/');
    await waitForQwikloader(page);
    const button = page.getByRole('button', { name: 'Add to cart' });

    await markDocument(page);
    await button.click();
    await expect(page.locator('#cart-count')).toHaveText('Cart: 1');
    await button.click();
    await expect(page.locator('#cart-count')).toHaveText('Cart: 2');
    const cartPrefetch = page.waitForResponse(
      (response) =>
        response.url().includes('/router-recipe/q-loader-') &&
        !response.url().includes('/products/') &&
        response.ok()
    );
    await page.getByRole('link', { name: 'Mug' }).hover();
    const prefetch = await cartPrefetch;
    const body = await prefetch.text();
    (globalThis as { __EXPERIMENTAL__?: { binaryState: boolean } }).__EXPERIMENTAL__ = {
      binaryState: body.startsWith('~'),
    };
    const { _deserialize } = await import('@qwik.dev/core/internal');
    expect((await _deserialize<{ d: number }>(body)).d).toBe(2);
    await button.click();
    await expect(page.locator('#cart-count')).toHaveText('Cart: 3');
    await expectSameDocument(page);
  });

  test('client navigation to a product keeps the layout loader', async ({ page }) => {
    await page.goto('/router-recipe/products/');
    await waitForQwikloader(page);
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await expect(page.locator('#cart-count')).toHaveText('Cart: 1');

    await markDocument(page);
    await page.getByRole('link', { name: 'Mug' }).click();

    await expect(page.getByRole('heading', { name: 'Mug' })).toBeVisible();
    await expect(page.locator('#cart-count')).toHaveText('Cart: 1');
    await expectSameDocument(page);
  });

  test('a client link to an unknown product shows the loader message', async ({ page }) => {
    await page.goto('/router-recipe/products/');
    await waitForQwikloader(page);
    await markDocument(page);

    await page.getByRole('link', { name: 'Teapot' }).click();

    await expect(page).toHaveURL(/\/router-recipe\/products\/teapot\/$/);
    await expect(page.getByText('Product not found')).toBeVisible();
    await expect(page.locator('#cart-count')).toBeVisible();
    await expectSameDocument(page);
  });

  test('a client link to the index does not run the index redirect', async ({ page }) => {
    await page.goto('/router-recipe/products/');
    await waitForQwikloader(page);
    await markDocument(page);

    await page.getByRole('link', { name: 'Home' }).click();

    await expect(page).toHaveURL(/\/router-recipe\/$/);
    await expect(page.locator('#cart-count')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to cart' })).toHaveCount(0);
    await expectSameDocument(page);
  });

  test('a malformed cart cookie reads as zero', async ({ page, context }) => {
    await context.addCookies([{ name: 'cart', value: 'abc', url: 'http://127.0.0.1:3000' }]);
    await page.goto('/router-recipe/products/');

    await expect(page.locator('#cart-count')).toHaveText('Cart: 0');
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
