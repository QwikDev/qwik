import { expect, test } from '@playwright/test';

const VIEW_TRANSITION_STYLE = 'style#qwik-view-transition';

test.describe('view transitions', () => {
  test.use({ javaScriptEnabled: true });

  test('injects the stylesheet lazily on SPA nav when enabled', async ({ page }) => {
    await page.goto('/qwikrouter-test/?viewtransition=1');
    const style = page.locator(VIEW_TRANSITION_STYLE);

    // Opt-in apps still ship nothing at load; the CSS arrives only when a transition runs.
    await expect(style).toHaveCount(0);

    await page.locator('[data-test-link="docs-home"]').click();
    await expect(page).toHaveURL(/\/qwikrouter-test\/docs\/$/);

    await expect(style).toHaveCount(1);
  });

  test('never injects the stylesheet when disabled (default)', async ({ page }) => {
    await page.goto('/qwikrouter-test/');

    await page.locator('[data-test-link="docs-home"]').click();
    await expect(page).toHaveURL(/\/qwikrouter-test\/docs\/$/);

    await expect(page.locator(VIEW_TRANSITION_STYLE)).toHaveCount(0);
  });

  test('excludes the document root during SPA view transitions', async ({ page }) => {
    await page.goto('/qwikrouter-test/?viewtransition=1');
    test.skip(
      !(await page.evaluate(() => 'startViewTransition' in document)),
      'This browser does not implement view transitions.'
    );
    await page.waitForFunction(() => (window as any)._qwikEv?.roots);

    await page.evaluate(() => {
      document.addEventListener(
        'qviewtransition',
        (event) => {
          const transition = (event as CustomEvent<ViewTransition>).detail;
          void transition.ready.then(() => {
            const root = document.documentElement;
            root.dataset.transitionRoot = getComputedStyle(root).viewTransitionName;
          });
        },
        { once: true }
      );
    });

    await page.locator('[data-test-link="docs-home"]').click();
    await expect(page).toHaveURL(/\/qwikrouter-test\/docs\/$/);
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-transition-root', /.+/);
    expect(await root.getAttribute('data-transition-root')).toBe('none');
  });

  test('a navigation that outlasts the transition finishes without an error', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`${error.name}: ${error.message}`));
    await page.goto('/qwikrouter-test/slow-view-transition/?viewtransition=1');
    test.skip(
      !(await page.evaluate(() => 'startViewTransition' in document)),
      'This browser does not implement view transitions.'
    );
    // Chrome skips a transition whose DOM update takes over 4 seconds.
    await page.route('**/q-loader-slow-view-transition*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.continue();
    });
    await page.evaluate(() => {
      document.addEventListener('qviewtransition', (event) => {
        (event as CustomEvent<ViewTransition>).detail.ready.catch((reason) => {
          document.documentElement.dataset.skipped = reason.name;
        });
      });
    });

    await page.locator('#slow-link').click();
    await expect(page.locator('html')).toHaveAttribute('data-skipped', 'TimeoutError', {
      timeout: 10_000,
    });
    await expect(page.locator('#slow-content')).toHaveText('done', { timeout: 10_000 });
    expect(errors).toEqual([]);
  });
});
