import { test, expect, type Page } from '@playwright/test';

const assertNoBrowserErrors = (page: Page) => {
  page.on('pageerror', (err) => expect(err).toEqual(undefined));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      expect(msg.text()).toEqual(undefined);
    }
  });
};

const resolvePending = async (page: Page, id: string, resolveName: string) => {
  await page.waitForFunction(
    (name) => typeof (globalThis as any)[name] === 'function',
    resolveName
  );
  await page.locator(`#${id}-resolve`).click();
};

test.describe('<Pending>', () => {
  test.beforeEach(async ({ page }) => {
    assertNoBrowserErrors(page);
    await page.goto('/e2e/pending');
    // Leaving the page while qwikloader still loads makes Firefox report the aborted import
    await page.waitForFunction(() => (window as any)._qwikEv?.roots);
  });

  function tests() {
    test('should keep resolved content while a descendant update is blocked', async ({ page }) => {
      await expect(page.locator('#single-value')).toHaveText('value=0');
      await expect(page.locator('#single-fallback')).toBeHidden();

      await page.locator('#single-button').click();
      await page.waitForTimeout(40);
      await expect(page.locator('#single-fallback')).toBeHidden();
      await expect(page.locator('#single-value')).toHaveText('value=0');
      await expect(page.locator('#single-value')).toBeVisible();

      await resolvePending(page, 'single', '__resolveSingleBoundary');
      await expect(page.locator('#single-value')).toHaveText('value=1');
      await expect(page.locator('#single-fallback')).toBeHidden();
    });

    test('should keep nested resolved content while an update is blocked', async ({ page }) => {
      await expect(page.locator('#inner-value')).toHaveText('value=0');
      await expect(page.locator('#outer-fallback')).toBeHidden();
      await expect(page.locator('#inner-fallback')).toBeHidden();

      await page.locator('#inner-button').click();
      await page.waitForTimeout(40);
      await expect(page.locator('#inner-fallback')).toBeHidden();
      await expect(page.locator('#outer-fallback')).toBeHidden();
      await expect(page.locator('#inner-value')).toHaveText('value=0');
      await expect(page.locator('#inner-value')).toBeVisible();

      await resolvePending(page, 'inner', '__resolveInnerBoundary');
      await expect(page.locator('#inner-value')).toHaveText('value=1');
      await expect(page.locator('#inner-fallback')).toBeHidden();
      await expect(page.locator('#outer-fallback')).toBeHidden();
    });

    test('should show fallback when mounting <Pending> around async JSX', async ({ page }) => {
      await expect(page.locator('#mounted-async-fallback')).toBeHidden();

      await page.locator('#mounted-async-button').click();
      await page.waitForTimeout(40);
      await expect(page.locator('#mounted-async-fallback')).toBeVisible();

      await resolvePending(page, 'mounted-async', '__resolveMountedAsyncBoundary');
      await expect(page.locator('#mounted-async-value')).toHaveText('Async content');
      await expect(page.locator('#mounted-async-fallback')).toBeHidden();
    });
  }

  tests();

  test('shows fallback for a slot inside a resumed pending boundary', async ({ page }) => {
    const response = await page.request.get('/e2e/pending');
    expect(await response.text()).toContain('resumed-slot-ready');
    await expect(page.locator('#resumed-slot-ready')).toHaveText('Ready');

    await page.locator('#resumed-slot-button').click();
    await expect(page.locator('#resumed-slot-fallback')).toBeVisible();
    await expect(page.locator('#resumed-slot-resolve')).toBeVisible();

    await resolvePending(page, 'resumed-slot', '__resolveResumedSlotPending');
    await expect(page.locator('#resumed-slot-value')).toHaveText('Async slot content');
    await expect(page.locator('#resumed-slot-fallback')).toBeHidden();
  });

  test.describe('csr rendering', () => {
    test.beforeEach(async ({ page }) => {
      // The counter updates before the branch swaps, so tag the outgoing instance.
      await page.locator('#single-boundary').evaluate((el) => el.setAttribute('data-stale', ''));
      const toggleRender = page.locator('#force-rerender');
      await toggleRender.click();
      await expect(page.locator('#render-count')).toHaveText('1');
      await expect(page.locator('#single-boundary[data-stale]')).toHaveCount(0);
      await expect(page.locator('#single-boundary')).toHaveCount(1);
    });

    tests();
  });

  test.describe('pure csr rendering', () => {
    test.beforeEach(async ({ page }) => {
      const response = await page.goto('/e2e/pending?csr=1');
      expect(response).not.toBeNull();
      const html = await response!.text();
      expect(html).toContain('/e2e/build/entry.dev.js');
      expect(html).not.toContain('single-value');
      await expect(page.locator('#single-value')).toHaveText('value=0');
    });

    tests();
  });
});

const QWIK_EV_CONTAINER_READY = 0;

const getOutOfOrderPendingUrl = (browserName: string, searchParams?: URLSearchParams): string => {
  const params = new URLSearchParams(searchParams);
  if (browserName === 'webkit') {
    params.set('webkitFlush', '1');
  }
  const search = params.toString();
  return search ? `/e2e/pending-ooos?${search}` : '/e2e/pending-ooos';
};

const releaseOutOfOrderPending = async (page: Page, selector: string) => {
  const releaseButton = page.locator(selector);
  await expect(releaseButton).toBeVisible();
  const releaseUrl = await releaseButton.getAttribute('data-release-url');
  expect(releaseUrl).not.toBeNull();
  const response = await page.request.post(new URL(releaseUrl!, page.url()).toString());
  expect(response.ok()).toBeTruthy();
};

test.describe('out-of-order pending streaming', () => {
  test.beforeEach(async ({ page }) => {
    assertNoBrowserErrors(page);
  });

  test('streams fallback, swaps resolved content, and keeps both interactive', async ({
    page,
    browserName,
  }, testInfo) => {
    // the content resolves on release, so a slow client cannot miss the fallback
    const releaseId = `swap-${testInfo.workerIndex}-${Date.now()}`;
    await page.goto(
      getOutOfOrderPendingUrl(browserName, new URLSearchParams({ release: releaseId })),
      { waitUntil: 'commit' }
    );

    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-footer')).toHaveText('Footer shell', { timeout: 10000 });
    await expect(page.locator('#ooos-resolved')).toHaveCount(0);

    await page.locator('#ooos-fallback-button').click();
    await expect(page.locator('#ooos-fallback-count')).toHaveText('1');

    await releaseOutOfOrderPending(page, '#ooos-default-release');
    await expect(page.locator('#ooos-resolved')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#ooos-fallback')).toBeHidden();
    await page.evaluate(() => (window as any)._qwikSP);
    await expect(page.locator('#ooos-resolved-button')).toHaveAttribute('q-e:click', /.+/);

    await page.locator('#ooos-resolved-button').click();
    await expect(page.locator('#ooos-resolved-count')).toHaveText('1');
    await page.locator('#ooos-shell-button').click();
    await expect(page.locator('#ooos-shell-count')).toHaveText('1');
    await expect(page.locator('#ooos-footer')).toHaveText('Footer shell');

    await page.waitForLoadState('load');
  });

  test('renders with ssr when out-of-order streaming is disabled', async ({
    page,
    browserName,
  }) => {
    await page.goto(
      getOutOfOrderPendingUrl(
        browserName,
        new URLSearchParams({
          delay: '10',
          outOfOrder: 'false',
        })
      )
    );

    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-fallback')).toBeHidden();

    await page.locator('#ooos-resolved-button').click();
    await expect(page.locator('#ooos-resolved-count')).toHaveText('1');
    await page.locator('#ooos-shell-button').click();
    await expect(page.locator('#ooos-shell-count')).toHaveText('1');

    expect(await page.content()).not.toContain('qO(');
  });

  test('renders streamed pending after a csr rerender', async ({ page, browserName }, testInfo) => {
    const releaseId = `rerender-csr-${testInfo.workerIndex}-${Date.now()}`;
    await page.goto(
      getOutOfOrderPendingUrl(browserName, new URLSearchParams({ release: releaseId })),
      { waitUntil: 'commit' }
    );

    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-fallback')).toBeVisible({ timeout: 10000 });
    await releaseOutOfOrderPending(page, '#ooos-default-release');
    await expect(page.locator('#ooos-resolved')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#ooos-fallback')).toBeHidden();

    await page.locator('#ooos-resolved-button').click();
    await expect(page.locator('#ooos-resolved-count')).toHaveText('1');

    await page.locator('#ooos-force-rerender').click();
    await expect(page.locator('#ooos-render-count')).toHaveText('1');
    await expect(page.locator('#ooos-resolved')).toBeVisible();
    await expect(page.locator('#ooos-fallback')).toBeHidden();
    await expect(page.locator('#ooos-resolved-count')).toHaveText('0');

    await page.locator('#ooos-resolved-button').click();
    await expect(page.locator('#ooos-resolved-count')).toHaveText('1');
    await page.waitForLoadState('load');
  });

  test('renders the pending fixture with a pure csr mount', async ({ page, browserName }) => {
    const response = await page.goto(
      getOutOfOrderPendingUrl(browserName, new URLSearchParams({ csr: '1' }))
    );
    expect(response).not.toBeNull();
    const html = await response!.text();
    expect(html).toContain('/e2e/build/entry.dev.js');
    expect(html).not.toContain('ooos-title');

    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-resolved')).toBeVisible();
    await expect(page.locator('#ooos-fallback')).toBeHidden();

    await page.locator('#ooos-resolved-button').click();
    await expect(page.locator('#ooos-resolved-count')).toHaveText('1');
  });

  test('keeps the streamed shell interactive while pending content is pending', async ({
    page,
    browserName,
  }, testInfo) => {
    const releaseId = `pending-shell-${testInfo.workerIndex}-${Date.now()}`;
    await page.goto(
      getOutOfOrderPendingUrl(browserName, new URLSearchParams({ release: releaseId })),
      { waitUntil: 'commit' }
    );

    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-shell-button')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-footer')).toHaveText('Footer shell', { timeout: 10000 });
    await expect(page.locator('#ooos-resolved')).toHaveCount(0);

    await expect(page.locator('#ooos-resolved')).toHaveCount(0);
    await page.locator('#ooos-fallback-button').click();
    await expect(page.locator('#ooos-fallback-count')).toHaveText('1');
    await page.locator('#ooos-shell-button').click();
    await expect(page.locator('#ooos-shell-count')).toHaveText('1');
    await expect(page.locator('#ooos-fallback-count')).toHaveText('1');
    await expect(page.locator('#ooos-fallback')).toBeVisible();
    await expect(page.locator('#ooos-resolved')).toHaveCount(0);

    await releaseOutOfOrderPending(page, '#ooos-default-release');
    await expect(page.locator('#ooos-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-fallback')).toBeHidden();
    await page.waitForLoadState('load');
  });

  test('streams and resolves multiple pending boundaries independently', async ({
    page,
    browserName,
  }, testInfo) => {
    const firstReleaseId = `multi-first-${testInfo.workerIndex}-${Date.now()}`;
    const secondReleaseId = `multi-second-${testInfo.workerIndex}-${Date.now()}`;
    const params = new URLSearchParams({
      scenario: 'multiple',
      multiFirst: firstReleaseId,
      multiSecond: secondReleaseId,
    });
    await page.goto(getOutOfOrderPendingUrl(browserName, params), {
      waitUntil: 'commit',
    });

    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-multi-first-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-multi-second-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-multi-first-resolved')).toHaveCount(0);
    await expect(page.locator('#ooos-multi-second-resolved')).toHaveCount(0);

    await page.locator('#ooos-multi-first-fallback-button').click();
    await page.locator('#ooos-multi-second-fallback-button').click();
    await expect(page.locator('#ooos-multi-first-fallback-count')).toHaveText('1');
    await expect(page.locator('#ooos-multi-second-fallback-count')).toHaveText('1');

    await releaseOutOfOrderPending(page, '#ooos-multi-second-release');
    await expect(page.locator('#ooos-multi-second-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-multi-second-fallback')).toBeHidden();
    await expect(page.locator('#ooos-multi-first-fallback')).toBeVisible();
    await expect(page.locator('#ooos-multi-first-resolved')).toHaveCount(0);

    await page.locator('#ooos-multi-second-resolved-button').click();
    await expect(page.locator('#ooos-multi-second-resolved-count')).toHaveText('1');

    await releaseOutOfOrderPending(page, '#ooos-multi-first-release');
    await expect(page.locator('#ooos-multi-first-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-multi-first-fallback')).toBeHidden();
    await page.locator('#ooos-multi-first-resolved-button').click();
    await expect(page.locator('#ooos-multi-first-resolved-count')).toHaveText('1');
    await page.waitForLoadState('load');

    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-multi-first-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-multi-second-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-multi-first-resolved')).toHaveCount(0);
    await expect(page.locator('#ooos-multi-second-resolved')).toHaveCount(0);

    await releaseOutOfOrderPending(page, '#ooos-multi-first-release');
    await releaseOutOfOrderPending(page, '#ooos-multi-second-release');
    await expect(page.locator('#ooos-multi-first-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-multi-second-resolved')).toBeVisible({ timeout: 10000 });
  });

  test('shares root state between fallback and resolved pending content', async ({
    page,
    browserName,
  }, testInfo) => {
    const releaseId = `cross-state-${testInfo.workerIndex}-${Date.now()}`;
    const params = new URLSearchParams({
      scenario: 'cross-state',
      cross: releaseId,
    });
    await page.goto(getOutOfOrderPendingUrl(browserName, params), {
      waitUntil: 'commit',
    });

    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-cross-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-cross-shell-count')).toHaveText('shared=0');
    await expect(page.locator('#ooos-cross-fallback-count')).toHaveText('shared=0');
    await expect(page.locator('#ooos-cross-resolved')).toHaveCount(0);

    await page.locator('#ooos-cross-fallback-button').click();
    await expect(page.locator('#ooos-cross-shell-count')).toHaveText('shared=1');
    await expect(page.locator('#ooos-cross-fallback-count')).toHaveText('shared=1');

    await releaseOutOfOrderPending(page, '#ooos-cross-release');
    await expect(page.locator('#ooos-cross-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-cross-fallback')).toBeHidden();
    await expect(page.locator('#ooos-cross-resolved-count')).toHaveText('shared=1');

    // The resolved HTML was rendered on the server before the fallback click. Processing the
    // segment metadata should merge and schedule the content subscription so it catches up before
    // the next user interaction.
    await page.locator('#ooos-cross-resolved-button').click();
    await expect(page.locator('#ooos-cross-shell-count')).toHaveText('shared=2');
    await expect(page.locator('#ooos-cross-resolved-count')).toHaveText('shared=2');
    await page.locator('#ooos-cross-shell-button').click();
    await expect(page.locator('#ooos-cross-shell-count')).toHaveText('shared=3');
    await expect(page.locator('#ooos-cross-resolved-count')).toHaveText('shared=3');
    await page.waitForLoadState('load');
  });

  test('reveals delayed fallback when delay resolves before content', async ({
    page,
    browserName,
  }, testInfo) => {
    const releaseId = `delay-before-content-${testInfo.workerIndex}-${Date.now()}`;
    const params = new URLSearchParams({
      scenario: 'delay',
      delayRelease: releaseId,
      fallbackDelay: '1000',
    });
    await page.goto(getOutOfOrderPendingUrl(browserName, params), {
      waitUntil: 'commit',
    });

    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-delay-fallback')).toHaveCount(1);
    await expect(page.locator('#ooos-delay-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-delay-resolved')).toHaveCount(0);

    await page.locator('#ooos-delay-fallback-button').click();
    await expect(page.locator('#ooos-delay-fallback-count')).toHaveText('1');

    await releaseOutOfOrderPending(page, '#ooos-delay-release');
    await expect(page.locator('#ooos-delay-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-delay-fallback')).toBeHidden();
    await page.waitForLoadState('load');
  });

  test('does not reveal delayed fallback when content resolves before delay', async ({
    page,
    browserName,
  }) => {
    await page.addInitScript(() => {
      (window as any).__ooosDelayFallbackWasVisible = false;
      const checkFallbackVisibility = () => {
        const fallback = document.querySelector('#ooos-delay-fallback');
        if (fallback && fallback.getClientRects().length > 0) {
          (window as any).__ooosDelayFallbackWasVisible = true;
        }
      };
      const observe = () => {
        checkFallbackVisibility();
        new MutationObserver(checkFallbackVisibility).observe(document.documentElement, {
          attributes: true,
          childList: true,
          subtree: true,
        });
        setInterval(checkFallbackVisibility, 50);
      };
      if (document.documentElement) {
        observe();
      } else {
        document.addEventListener('DOMContentLoaded', observe, { once: true });
      }
    });
    const params = new URLSearchParams({
      scenario: 'delay',
      fallbackDelay: '2000',
    });
    await page.goto(getOutOfOrderPendingUrl(browserName, params), {
      waitUntil: 'commit',
    });

    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-delay-resolved')).toBeVisible({ timeout: 10000 });
    // content won the race, so the fallback is never emitted at all
    await expect(page.locator('#ooos-delay-fallback')).toHaveCount(0);

    await page.waitForTimeout(2200);
    await expect(page.locator('#ooos-delay-resolved')).toBeVisible();
    await expect(page.locator('#ooos-delay-fallback')).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__ooosDelayFallbackWasVisible)).toBe(false);
    await page.waitForLoadState('load');
  });

  test('coordinates out-of-order pending boundaries inside collapsed reveal', async ({
    page,
    browserName,
  }, testInfo) => {
    const firstReleaseId = `reveal-first-${testInfo.workerIndex}-${Date.now()}`;
    const secondReleaseId = `reveal-second-${testInfo.workerIndex}-${Date.now()}`;
    const params = new URLSearchParams({
      scenario: 'reveal',
      revealFirst: firstReleaseId,
      revealSecond: secondReleaseId,
    });
    await page.goto(getOutOfOrderPendingUrl(browserName, params), {
      waitUntil: 'commit',
    });

    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-reveal-first-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-reveal-second-fallback')).toBeHidden({ timeout: 10000 });
    await expect(page.locator('#ooos-reveal-first-resolved')).toHaveCount(0);
    await expect(page.locator('#ooos-reveal-second-resolved')).toHaveCount(0);

    await releaseOutOfOrderPending(page, '#ooos-reveal-second-release');
    await page.waitForTimeout(300);
    await expect(page.locator('#ooos-reveal-first-fallback')).toBeVisible();
    await expect(page.locator('#ooos-reveal-second-fallback')).toBeHidden();
    await expect(page.locator('#ooos-reveal-first-resolved')).toHaveCount(0);
    await expect(page.locator('#ooos-reveal-second-resolved')).toBeHidden();

    await releaseOutOfOrderPending(page, '#ooos-reveal-first-release');
    await expect(page.locator('#ooos-reveal-first-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-reveal-second-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-reveal-first-fallback')).toBeHidden();
    await expect(page.locator('#ooos-reveal-second-fallback')).toBeHidden();

    await page.locator('#ooos-reveal-first-resolved-button').click();
    await page.locator('#ooos-reveal-second-resolved-button').click();
    await expect(page.locator('#ooos-reveal-first-resolved-count')).toHaveText('1');
    await expect(page.locator('#ooos-reveal-second-resolved-count')).toHaveText('1');
    await page.waitForLoadState('load');
  });

  test('keeps DOM structure stable when resolved pending content is keyed rerendered', async ({
    page,
    browserName,
  }, testInfo) => {
    const releaseId = `rerender-${testInfo.workerIndex}-${Date.now()}`;
    const params = new URLSearchParams({
      scenario: 'rerender',
      rerender: releaseId,
    });
    await page.goto(getOutOfOrderPendingUrl(browserName, params), {
      waitUntil: 'commit',
    });

    await expect(page.locator('#ooos-title')).toHaveText('OOOS Pending', { timeout: 10000 });
    await expect(page.locator('#ooos-rerender-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-rerender-resolved')).toHaveCount(0);
    await expect(page.locator('#ooos-rerender-keyed')).toHaveAttribute('data-value', '0');

    await releaseOutOfOrderPending(page, '#ooos-rerender-release');
    await expect(page.locator('#ooos-rerender-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-rerender-fallback')).toBeHidden();
    await expect(page.locator('#ooos-rerender-resolved-label')).toHaveText('Resolved rerender 0');

    await page.locator('#ooos-rerender-resolved-button').click();
    await expect(page.locator('#ooos-rerender-resolved-count')).toHaveText('1');

    await page.locator('#ooos-rerender-button').click();
    await expect(page.locator('#ooos-rerender-count')).toHaveText('1');
    await expect(page.locator('#ooos-rerender-keyed')).toHaveAttribute('data-value', '1');
    await expect(page.locator('#ooos-rerender-resolved')).toBeVisible();
    await expect(page.locator('#ooos-rerender-resolved-label')).toHaveText('Resolved rerender 1');
    await expect(page.locator('#ooos-rerender-resolved-count')).toHaveText('0');

    await page.locator('#ooos-rerender-resolved-button').click();
    await expect(page.locator('#ooos-rerender-resolved-count')).toHaveText('1');
    await page.waitForLoadState('load');
  });

  // TODO(v3): the `containers` scenario needs SSRStream, out of scope until the raw-output entry lands.
  test.skip('keeps out-of-order swaps scoped to streamed containers', async ({
    page,
    browserName,
  }, testInfo) => {
    const firstReleaseId = `container-first-${testInfo.workerIndex}-${Date.now()}`;
    const secondReleaseId = `container-second-${testInfo.workerIndex}-${Date.now()}`;
    const params = new URLSearchParams({
      scenario: 'containers',
      first: firstReleaseId,
      second: secondReleaseId,
    });
    await page.goto(getOutOfOrderPendingUrl(browserName, params), {
      waitUntil: 'commit',
    });

    await expect(page.locator('#ooos-container-first-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-container-first-resolved')).toHaveCount(0);

    await releaseOutOfOrderPending(page, '#ooos-container-first-release');
    await expect(page.locator('#ooos-container-first-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-container-first-fallback')).toBeHidden();

    await expect(page.locator('#ooos-container-second-fallback')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-container-second-resolved')).toHaveCount(0);

    await releaseOutOfOrderPending(page, '#ooos-container-second-release');
    await expect(page.locator('#ooos-container-second-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-container-second-fallback')).toBeHidden();
    await expect(page.locator('#ooos-container-first-resolved')).toBeVisible();

    await page.locator('#ooos-container-first-resolved-button').click();
    await page.locator('#ooos-container-second-resolved-button').click();
    await expect(page.locator('#ooos-container-first-resolved-count')).toHaveText('1');
    await expect(page.locator('#ooos-container-second-resolved-count')).toHaveText('1');
    await page.waitForLoadState('load');
  });

  // TODO(v3): the `containers` scenario needs SSRStream, out of scope until the raw-output entry lands.
  test.skip('keeps streamed container readiness scoped by instance', async ({
    page,
    browserName,
  }, testInfo) => {
    const firstReleaseId = `container-ready-first-${testInfo.workerIndex}-${Date.now()}`;
    const secondReleaseId = `container-ready-second-${testInfo.workerIndex}-${Date.now()}`;
    const params = new URLSearchParams({
      scenario: 'containers',
      first: firstReleaseId,
      second: secondReleaseId,
    });
    await page.goto(getOutOfOrderPendingUrl(browserName, params), {
      waitUntil: 'commit',
    });

    await expect(page.locator('#ooos-container-first-fallback')).toBeVisible({ timeout: 10000 });
    await releaseOutOfOrderPending(page, '#ooos-container-first-release');
    await expect(page.locator('#ooos-container-first-resolved')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ooos-container-second-fallback')).toBeVisible({ timeout: 10000 });

    const hashes = await page.evaluate(() => {
      const getHash = (selector: string) => {
        const container = document
          .querySelector(selector)
          ?.closest('[q\\:container]') as Element | null;
        return container?.getAttribute('q:instance') || null;
      };
      return {
        first: getHash('#ooos-container-first-resolved'),
        second: getHash('#ooos-container-second-fallback'),
      };
    });
    expect(hashes.first).toBeTruthy();
    expect(hashes.second).toBeTruthy();
    expect(hashes.first).not.toBe(hashes.second);

    await page.waitForFunction(() => !!(window as any)._qwikEv?.roots);

    const blockedSecondHash = await page.evaluate(({ second }) => {
      const documentWithQwik = document as any;
      const secondButton = document.querySelector('#ooos-container-second-fallback-button') as any;
      const secondContainer = secondButton.closest('[q\\:container]') as Element;
      const blockedSecond = `${second}-blocked`;
      secondContainer.setAttribute('q:instance', blockedSecond);
      const qFuncsName = 'qFuncs_' + blockedSecond;
      const qFuncs = (documentWithQwik[qFuncsName] ||= []);
      const qFuncIndex = qFuncs.length;
      secondButton._qDispatch = undefined;
      secondButton.setAttribute('q-e:click', `#${qFuncIndex}#`);
      (window as any).__ooosSecondQFuncIndex = qFuncIndex;
      return blockedSecond;
    }, hashes);

    await page.locator('#ooos-container-first-resolved-button').click();
    await expect(page.locator('#ooos-container-first-resolved-count')).toHaveText('1');

    await page.locator('#ooos-container-second-fallback-button').click();
    await page.evaluate(({ ready, first }) => (window as any)._qwikEv.push(ready, first), {
      ready: QWIK_EV_CONTAINER_READY,
      first: hashes.first,
    });
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
    await expect(page.locator('#ooos-container-second-fallback-count')).toHaveText('0');

    await page.evaluate(
      ({ ready, second }) => {
        const documentWithQwik = document as any;
        documentWithQwik['qFuncs_' + second][(window as any).__ooosSecondQFuncIndex] = () => {
          document.querySelector('#ooos-container-second-fallback-count')!.textContent = '1';
        };
        (window as any)._qwikEv.push(ready, second);
      },
      { ready: QWIK_EV_CONTAINER_READY, second: blockedSecondHash }
    );
    await expect(page.locator('#ooos-container-second-fallback-count')).toHaveText('1');

    await releaseOutOfOrderPending(page, '#ooos-container-second-release');
    await expect(page.locator('#ooos-container-second-resolved')).toBeVisible({ timeout: 10000 });
    await page.waitForLoadState('load');
  });
});
