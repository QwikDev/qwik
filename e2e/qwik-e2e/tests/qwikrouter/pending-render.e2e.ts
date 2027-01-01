import { expect, test, type Page } from '@playwright/test';
import { collectPageErrors, loaderRequests, routeCheckOf, waitForQwikloader } from '../e2e-helpers';

const base = '/qwikrouter-test/server-checks/render/';
const next = base + 'next/';

const twoFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );

/** Opens the next page and holds its task. The returned function lets it finish. */
async function holdRender(page: Page, via: 'link' | 'forward' = 'link') {
  await page.evaluate(() => {
    const w = window as any;
    w.__holdRender = (signal: unknown, read: object) => {
      delete w.__holdRender;
      w.__next = { signal, read };
      return new Promise<void>((resolve) => (w.__release = resolve));
    };
  });
  if (via === 'forward') {
    await page.goForward();
  } else {
    await page.getByRole('link', { name: 'Next page' }).click();
  }
  await expect.poll(() => page.evaluate(() => !!(window as any).__release)).toBe(true);
  await expect(page.locator('#next-page')).toHaveCount(0);
  await expect(page.locator('#current-page')).toBeVisible();
  return async () => {
    await page.evaluate(() => (window as any).__release());
    await twoFrames(page);
  };
}

/** Clicks "Read page" and returns what its handler read. */
async function readVisiblePage(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    delete w.__read;
    w.__readPage = (signal: unknown, read: object) => {
      w.__signal ??= signal;
      w.__read = { sameSignal: signal === w.__signal, ...read };
    };
  });
  await page.getByRole('button', { name: 'Read page' }).click();
  await expect.poll(() => page.evaluate(() => !!(window as any).__read)).toBe(true);
  return page.evaluate(() => (window as any).__read);
}

const visibleRead = {
  sameSignal: true,
  path: base,
  url: base,
  title: base.toUpperCase(),
  headTitle: 'Qwik Router Test',
};

test.describe('while the next page waits for a task', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(base);
    await waitForQwikloader(page);
    await expect(page.locator('#current-page')).toHaveText(base);
  });

  test('keeps the visible counter interactive', async ({ page }) => {
    const release = await holdRender(page);
    const counter = page.getByRole('button', { name: /Clicks/ });
    await counter.click();
    await expect(counter).toHaveText('Clicks 1');
    await counter.click();
    await expect(counter).toHaveText('Clicks 2');
    await release();
    await expect(page.locator('#next-page')).toBeVisible();
    await expect(counter).toHaveCount(0);
  });

  test('gives each page its own location, loader data and shared computed', async ({ page }) => {
    expect(await readVisiblePage(page)).toEqual(visibleRead);
    const release = await holdRender(page);
    expect(await page.evaluate(() => (window as any).__next.read)).toEqual({
      path: next,
      url: next,
      title: next.toUpperCase(),
      headTitle: next,
      doubled: 0,
    });
    expect(
      await page.evaluate(() => (window as any).__next.signal === (window as any).__signal)
    ).toBe(true);
    expect(await readVisiblePage(page)).toEqual(visibleRead);
    await expect(page.locator('#current-page')).toHaveText(base);
    await expect(page.locator('#current-section')).toHaveText('render');
    await expect(page.locator('#active-path')).toHaveText(base);
    await release();
    await expect(page.locator('#next-page')).toHaveText(next + ' double 0');
    await expect(page.locator('#active-path')).toHaveText(next);
  });

  test('keeps the document title until the next page is shown', async ({ page }) => {
    const title = await page.title();
    const release = await holdRender(page);
    await twoFrames(page);
    expect(await page.title()).toBe(title);
    await release();
    await expect(page.locator('#next-page')).toBeVisible();
    await expect(page).toHaveTitle(next + ' - Qwik');
  });

  test('shows the next page a shared computed updated on the visible page', async ({ page }) => {
    const release = await holdRender(page);
    const counter = page.getByRole('button', { name: /Double/ });
    await counter.click();
    await expect(counter).toHaveText('Double 2');
    await release();
    await expect(page.locator('#next-page')).toHaveText(next + ' double 2');
  });

  test('shows the next page, its title and the active link together', async ({ page }) => {
    const title = await page.title();
    const release = await holdRender(page);
    await page.evaluate(() => {
      const w = window as any;
      w.__steps = [];
      const record = () => {
        const shows = document.querySelector('#next-page') ? 'next' : 'visible';
        const path = document.querySelector('#active-path')!.textContent;
        w.__steps.push(`${shows} | ${document.title} | ${path}`);
      };
      record();
      new MutationObserver(record).observe(document, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
    await release();
    await expect(page.locator('#active-path')).toHaveText(next);
    await twoFrames(page);
    const steps = await page.evaluate(() => [...new Set((window as any).__steps)]);
    expect(steps).toEqual([`visible | ${title} | ${base}`, `next | ${next} - Qwik | ${next}`]);
  });

  test('a cancelled page leaves the loader of the visible page as it was', async ({ page }) => {
    expect(await readVisiblePage(page)).toEqual(visibleRead);
    const release = await holdRender(page);
    await page.goBack();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    expect(await readVisiblePage(page)).toEqual(visibleRead);
    await release();
    expect(await readVisiblePage(page)).toEqual(visibleRead);
    await expect(page.locator('#current-page')).toHaveText(base);
  });

  test('allows the visible page to prevent another navigation', async ({ page }) => {
    const login = page.getByRole('link', { name: 'Login' });
    const blocked = page.locator('#blocked');
    await login.click();
    await expect(blocked).toHaveText('Blocked 1');
    const release = await holdRender(page);
    await login.click();
    await expect(blocked).toHaveText('Blocked 2');
    await expect(page).toHaveURL(next);
    await release();
    await expect(page.locator('#next-page')).toBeVisible();
    await expect(page).toHaveURL(next);
  });

  test('opens another link without reloading and ignores the late render', async ({ page }) => {
    const errors = collectPageErrors(page);
    const release = await holdRender(page);
    const item = page.locator('#server-checks-item');
    await page.getByRole('link', { name: 'Item 1' }).click();
    await expect(item).toHaveText('Item 1');
    expect(await page.evaluate(() => !!(window as any).__release)).toBe(true);
    await release();
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    await expect(page).toHaveURL('/qwikrouter-test/server-checks/item/1/');
    await expect(item).toHaveText('Item 1');
    await expect(page.locator('#next-page')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(base);
    await expect(page.locator('#current-page')).toHaveText(base);
    expect(errors).toEqual([]);
  });

  test('shows the next page when a link clicked meanwhile fails', async ({ page }) => {
    const release = await holdRender(page);
    await page.route(routeCheckOf('/qwikrouter-test/server-checks/item/1/'), (route) =>
      route.abort()
    );
    await page.getByRole('link', { name: 'Item 1' }).click();
    await expect(page).toHaveURL(next);
    await expect(page.locator('#current-page')).toHaveText(base);
    await release();
    await expect(page.locator('#next-page')).toHaveText(next + ' double 0');
    await expect(page.locator('#server-checks-navigating')).toHaveText('idle');
    await expect(page).toHaveURL(next);
    await page.goBack();
    await expect(page.locator('#current-page')).toHaveText(base);
  });

  test('shows the next page at its URL when a link clicked meanwhile starts a download', async ({
    page,
  }) => {
    const item = '/qwikrouter-test/server-checks/item/1/';
    const release = await holdRender(page);
    await page.route(routeCheckOf(item), (route) => route.fulfill({ json: { p: item, e: 1 } }));
    await page.route('**' + item, (route) => route.fulfill({ status: 204 }));
    const download = page.waitForRequest('**' + item);
    await page.getByRole('link', { name: 'Item 1' }).click();
    await download;
    await expect(page).toHaveURL(next);
    await release();
    await expect(page.locator('#next-page')).toHaveText(next + ' double 0');
    await expect(page).toHaveURL(next);
    await page.goBack();
    await expect(page.locator('#current-page')).toHaveText(base);
  });

  test('cancels the render with a link to the visible page', async ({ page }) => {
    const release = await holdRender(page);
    const status = page.locator('#server-checks-navigating');
    await expect(status).toHaveText('navigating');
    await page.getByRole('link', { name: 'This page' }).click();
    await expect(status).toHaveText('idle');
    await release();
    await expect(page.locator('#current-page')).toHaveText(base);
    await expect(page.locator('#next-page')).toHaveCount(0);
    await expect(page).toHaveURL(base);
  });

  test('cancels the render with Back and keeps the visible page usable', async ({ page }) => {
    const release = await holdRender(page);
    const status = page.locator('#server-checks-navigating');
    await expect(page).toHaveURL(next);
    await expect(status).toHaveText('navigating');
    await page.goBack();
    await expect(page).toHaveURL(base);
    await expect(status).toHaveText('idle');
    await page.getByRole('button', { name: 'Clicks 0' }).click();
    await expect(page.getByRole('button', { name: 'Clicks 1' })).toBeVisible();
    await release();
    await expect(page.locator('#current-page')).toHaveText(base);
    await expect(page.locator('#next-page')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Clicks 1' })).toBeVisible();
    await expect(page).toHaveURL(base);
  });

  test('keeps the visible page usable while Forward renders the destination', async ({ page }) => {
    const status = page.locator('#server-checks-navigating');
    await page.getByRole('link', { name: 'Next page' }).click();
    await expect(page.locator('#next-page')).toBeVisible();
    await expect(status).toHaveText('idle');
    await page.goBack();
    await expect(page.locator('#current-page')).toHaveText(base);
    await expect(status).toHaveText('idle');

    const release = await holdRender(page, 'forward');
    await expect(page).toHaveURL(next);
    await page.getByRole('button', { name: 'Clicks 0' }).click();
    await expect(page.getByRole('button', { name: 'Clicks 1' })).toBeVisible();
    await release();
    await expect(page.locator('#next-page')).toBeVisible();
    await expect(status).toHaveText('idle');
  });
});

test('a streamed loader read outside <Pending> holds the next page', async ({ page }) => {
  const streamed = base + 'streamed/';
  await page.goto(base);
  await waitForQwikloader(page);
  await expect(page.locator('#current-streamed')).toHaveText(base);
  const requests: string[] = [];
  let answer!: () => void;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(loaderRequests('server-checks-render-streamed'), async (route) => {
    requests.push(route.request().url());
    await held;
    await route.continue();
  });
  await page.getByRole('link', { name: 'Streamed page' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__pending)).toEqual([true]);
  await page.getByRole('button', { name: 'Clicks 0' }).click();
  await expect(page.getByRole('button', { name: 'Clicks 1' })).toBeVisible();
  await expect(page.locator('#current-streamed')).toHaveText(base);
  await expect(page.locator('#streamed-page')).toHaveCount(0);
  answer();
  await expect(page.locator('#streamed-page')).toHaveText(streamed);
  expect(await page.evaluate(() => (window as any).__streamed)).toBe(streamed);
  expect(requests).toHaveLength(1);
});

test('requests a loader once when the next page shows before it has loaded', async ({ page }) => {
  await page.goto(base);
  await waitForQwikloader(page);
  await expect(page.locator('#current-streamed')).toHaveText(base);
  const requests: string[] = [];
  let answer!: () => void;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(loaderRequests('server-checks-render-streamed'), async (route) => {
    requests.push(route.request().url());
    await held;
    await route.continue();
  });
  await page.getByRole('link', { name: 'Next page' }).click();
  await expect(page.locator('#next-page')).toHaveText(`${next} double 0`);
  await expect(page.locator('#next-loading')).toBeVisible();
  await expect(page.locator('#current-page')).toHaveCount(0);
  answer();
  await expect(page.locator('#next-streamed')).toHaveText(next);
  expect(requests).toHaveLength(1);
});
