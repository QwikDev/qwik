import { test, expect, type Page } from '@playwright/test';
import { createPlaygroundShareUrl } from '../../../packages/docs/src/repl/ui/repl-share-url';

test.describe('Sandbox smoke tests', () => {
  test('counter example page loads', async ({ page }) => {
    await page.goto('/playground/counter/');
    await expect(page).toHaveTitle(/Counter/);
  });

  test('old example URLs open the example in the playground', async ({ page }) => {
    await page.goto('/examples/reactivity/counter/');
    await expect(page).toHaveURL(/\/playground\/counter\/$/);
  });

  test('choosing an example keeps the URL free of code', async ({ page }) => {
    await page.goto('/playground/');
    await page.getByLabel('Choose an example').selectOption('counter');
    await expect(page).toHaveURL(/\/playground\/counter\/$/);
    await expect(page).toHaveTitle(/Counter/);
  });

  test('going back after choosing an example shows the previous example', async ({ page }) => {
    await page.goto('/playground/');
    const editor = page.locator('.monaco-editor .view-lines').first();
    await expect(editor).toContainText('bind:value');
    await page.getByLabel('Choose an example').selectOption('counter');
    await expect(editor).toContainText('count.value');
    await page.goBack();
    await expect(page).toHaveURL(/\/playground\/$/);
    await expect(page.getByLabel('Choose an example')).toHaveValue('hello-world');
    await expect(editor).toContainText('bind:value');
    await expect(editor).not.toContainText('count.value');
  });

  test('going back to an edited example restores the edits', async ({ page }) => {
    await page.goto('/playground/counter/');
    const editor = page.locator('.monaco-editor .view-lines').first();
    await expect(editor).toContainText('useSignal');
    await page.locator('.monaco-editor textarea').first().focus();
    // One insertion, so the delayed URL update can't capture a half-typed edit.
    await page.keyboard.insertText('// my edit');
    await expect(page).toHaveURL(/#.*f=/);
    await page.getByLabel('Choose an example').selectOption('clock');
    await expect(editor).not.toContainText('my edit');
    await page.goBack();
    await expect(editor).toContainText('my edit');
  });

  test('switching examples right after an edit keeps the edit for going back', async ({ page }) => {
    await page.goto('/playground/counter/');
    const editor = page.locator('.monaco-editor .view-lines').first();
    await expect(editor).toContainText('useSignal');
    // Wait until the REPL is ready, so the edit is the only pending URL update.
    await expect(page.locator('iframe').contentFrame().locator('body')).toContainText('Count');
    await page.locator('.monaco-editor textarea').first().focus();
    await page.keyboard.insertText('// my edit');
    // Past the editor's 200ms change debounce, well inside the 1s URL update delay.
    await page.waitForTimeout(300);
    await page.getByLabel('Choose an example').selectOption('clock');
    await expect(editor).not.toContainText('my edit');
    await page.goBack();
    await expect(editor).toContainText('my edit');
  });

  test.describe('REPL interactive', () => {
    test('an example with a CSS file loads without errors', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('/playground/clock/');
      await expect(page.locator('iframe').contentFrame().locator('body')).not.toBeEmpty();
      const editor = page.locator('.monaco-editor .view-lines').first();
      await expect(editor).toContainText('clock.css');
      // Editing triggers the TypeScript diagnostics over every open file, including the CSS.
      await page.locator('.monaco-editor textarea').first().focus();
      await page.keyboard.type('// edit');
      await expect(page).toHaveURL(/#.*f=/);
      expect(errors).toEqual([]);
    });

    test('bundler failures appear in the preview', async ({ page }) => {
      await page.addInitScript(() => {
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker {
          constructor(url: string | URL, options?: WorkerOptions) {
            if (String(url).includes('repl-bundler-worker')) {
              url = URL.createObjectURL(
                new Blob(
                  [
                    'self.postMessage({type: "ready"}); self.onmessage = ({data}) => { if (data.type === "bundle") throw new Error("Bundler <failure>"); };',
                  ],
                  { type: 'text/javascript' }
                )
              );
            }
            super(url, options);
          }
        };
      });
      await page.goto('/playground/');
      await expect(page.frameLocator('iframe').locator('body')).toContainText('Bundler <failure>');
    });

    test('SSR worker startup errors appear in the preview', async ({ page }) => {
      await page.addInitScript(() => {
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker {
          constructor(url: string | URL, options?: WorkerOptions) {
            if (String(url).includes('repl-ssr-worker')) {
              url = URL.createObjectURL(
                new Blob(['throw new Error("SSR startup <failure>");'], {
                  type: 'text/javascript',
                })
              );
            }
            super(url, options);
          }
        };
      });
      await page.goto('/playground/');
      await expect(page.frameLocator('iframe').locator('body')).toContainText(
        'SSR startup <failure>'
      );
    });

    test('output tabs list the client bundles and SSR module', async ({ page }) => {
      await page.goto('/playground/');
      const preview = page.locator('iframe').contentFrame();
      await expect(preview.locator('body')).not.toBeEmpty();
      await expect(preview.getByRole('heading', { name: / Error$/ })).toHaveCount(0);

      // Each panel shows its own header only when it lists outputs.
      for (const [tab, header] of [
        ['Client Bundles', '/dist/'],
        ['SSR Module', '/server/'],
      ]) {
        await page.getByRole('button', { name: tab, exact: true }).click();
        await expect(page.locator('.output-modules .file-tree-header')).toHaveText(header);
        await expect(page.locator('.output-modules .file-item').first()).toBeVisible();
      }
    });

    test.describe('Rust optimizer', () => {
      // A share URL is only applied when it carries files; this is the default app.
      const appFiles = 'f=Q040psaDsymCJ20ZmmJNW6mJuShpCyaIkcZQvETlFIZmKa6UBlQxIlIaAA';

      const failFirstRequest = async (page: Page, url: RegExp) => {
        let hasFailed = false;
        await page.context().route(url, (route) => {
          if (hasFailed) {
            return route.continue();
          }
          hasFailed = true;
          return route.abort();
        });
      };

      const expectRetryRenders = async (page: Page) => {
        const preview = page.locator('iframe').contentFrame();
        await expect(preview.getByRole('heading', { name: / Error$/ })).toBeVisible();

        await page.getByRole('button', { name: 'Options', exact: true }).click();
        await page.getByLabel('Debug').check();
        await expect(preview.getByRole('heading', { name: / Error$/ })).toHaveCount(0, {
          timeout: 60_000,
        });
        await expect(preview.locator('body')).toContainText('Hello from Qwik');
      };

      test('builds again after its version lookup fails once', async ({ page }) => {
        // Without cached npm versions, the REPL swaps a shared version for the bundled one.
        await page.addInitScript(() => {
          const npmData = {
            tags: { latest: '2.0.0-rc.4' },
            versions: ['2.0.0-rc.4'],
            timestamp: Date.now(),
          };
          localStorage.setItem('qwikNpmData', JSON.stringify(npmData));
        });
        await failFirstRequest(page, /\/@qwik\.dev\/core@2\.0\.0-rc\.4\/package\.json$/);
        await page.goto(`/playground/#v=2.0.0-rc.4&rust=1&${appFiles}`);
        await expectRetryRenders(page);
      });

      test('builds again after its loader fails to download once', async ({ page }) => {
        // The bundled version loads the optimizer built with it; skip dev's module for its URL.
        await failFirstRequest(page, /^(?!.*raw-source:).*[/-]qwik\.wasm\.mjs(\?import)?$/);
        await page.goto(`/playground/#rust=1&${appFiles}`);
        await expectRetryRenders(page);
      });
    });

    test('counter click works in REPL', async ({ page }) => {
      await page.goto('/playground/counter/');

      // The REPL renders the app inside a single iframe
      const replFrame = page.locator('iframe').contentFrame();

      const countValue = replFrame.locator('main>p').first();
      const clickButton = replFrame.getByRole('button', { name: 'Click' });

      await expect(countValue).toHaveText('Count: 0', { timeout: 30_000 });
      await clickButton.click();
      await expect(countValue).toHaveText('Count: 1');
    });

    test('Client Bundles tab lists the bundles and shows their code', async ({ page }) => {
      await page.goto('/playground/');
      await page.getByRole('button', { name: 'Client Bundles' }).click();

      const bundlePaths = page.locator('.output-modules .file-tree-items a');
      const bundles = page.locator('.output-modules .file-item');
      await expect(bundlePaths.first()).not.toBeEmpty();
      await expect(bundles.first().locator('pre code')).not.toBeEmpty();
    });

    test('a truncated bundle expands when asked to show more', async ({ page }) => {
      await page.goto('/playground/');
      await page.getByRole('button', { name: 'Client Bundles' }).click();

      const longBundle = page
        .locator('.output-modules .file-item')
        .filter({ has: page.locator('.file-toggle-button') })
        .first();
      const toggle = longBundle.locator('.file-toggle-button');
      const code = longBundle.locator('pre code');
      await expect(toggle).toHaveText('Truncated - show more');
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      const truncatedLength = (await code.innerText()).length;

      await toggle.click();

      await expect(toggle).toHaveText('Show less');
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect
        .poll(async () => (await code.innerText()).length)
        .toBeGreaterThan(truncatedLength);
    });

    test('a truncated bundle stays expanded when its output path changes', async ({ page }) => {
      test.slow();
      const fixtureSource = (marker: string) => `import { component$ } from '@qwik.dev/core';
export default component$(() => (
  <button onClick$={() => console.log('${marker}${'x'.repeat(3500)}')}>Print</button>
));`;
      await page.goto(
        createPlaygroundShareUrl({
          version: 'bundled',
          buildMode: 'development',
          entryStrategy: 'segment',
          files: [
            { path: '/app.tsx', code: fixtureSource('longBundleBeforeEdit') },
            {
              path: '/entry.server.tsx',
              code: `import { renderToStream, type RenderToStreamOptions } from '@qwik.dev/core/server';
import App from './app';
export default (opts: RenderToStreamOptions) => renderToStream(<><head/><body><App/></body></>, opts);`,
            },
          ],
        })
      );
      await expect(
        page.frameLocator('iframe').getByRole('button', { name: 'Print' })
      ).toBeVisible();
      await page.getByRole('button', { name: 'Client Bundles' }).click();

      const bundleWith = (marker: string) =>
        page.locator('.output-modules .file-item').filter({
          has: page.locator('pre code').filter({ hasText: marker }),
        });
      const originalBundle = bundleWith('longBundleBeforeEdit');
      const bundlePath = (bundle: ReturnType<typeof bundleWith>) =>
        bundle.locator('.file-info > span').first();
      const originalToggle = originalBundle.getByRole('button', { name: 'Truncated - show more' });
      await expect(originalToggle).toHaveAttribute('aria-expanded', 'false');
      const devPath = await bundlePath(originalBundle).innerText();
      await originalToggle.click();
      await expect(originalBundle.getByRole('button', { name: 'Show less' })).toBeVisible();

      await page.getByRole('button', { name: 'Options', exact: true }).click();
      await page
        .getByRole('radiogroup', { name: 'Mode' })
        .getByText('Production', { exact: true })
        .click();
      await expect(bundlePath(originalBundle)).not.toHaveText(devPath);
      const prodPath = await bundlePath(originalBundle).innerText();
      await expect(originalBundle.getByRole('button', { name: 'Show less' })).toBeVisible();

      const editor = page.locator('.monaco-editor textarea').first();
      // Monaco uses Desktop Chrome's Windows shortcuts even on macOS.
      await editor.press('Control+a');
      await page.keyboard.insertText(fixtureSource('longBundleAfterEdit'));

      const editedBundle = bundleWith('longBundleAfterEdit');
      await expect(bundlePath(editedBundle)).not.toHaveText(prodPath);
      const expandedToggle = editedBundle.getByRole('button', { name: 'Show less' });
      await expect(expandedToggle).toHaveAttribute('aria-expanded', 'true');
      await expandedToggle.click();
      await expect(
        editedBundle.getByRole('button', { name: 'Truncated - show more' })
      ).toHaveAttribute('aria-expanded', 'false');
    });

    test('an expanded bundle stays expanded when switching output tabs', async ({ page }) => {
      await page.goto('/playground/');
      await page.getByRole('button', { name: 'Client Bundles' }).click();
      const toggle = page.locator('.output-modules .file-toggle-button').first();
      await toggle.click();
      await expect(toggle).toHaveText('Show less');

      await page.getByRole('button', { name: 'SSR Module', exact: true }).click();
      await expect(page.locator('.output-modules .file-tree-header')).toHaveText('/server/');
      await page.getByRole('button', { name: 'Client Bundles' }).click();

      await expect(toggle).toHaveText('Show less');
    });

    test('an expanded bundle stays expanded when the playground rebuilds', async ({ page }) => {
      await page.goto('/playground/');
      await page.getByRole('button', { name: 'Client Bundles' }).click();
      const toggle = page.locator('.output-modules .file-toggle-button').first();
      await toggle.click();
      await expect(toggle).toHaveText('Show less');

      const rebuilt = page.waitForEvent('console', (msg) => msg.text().includes('Client build:'));
      await page.getByRole('button', { name: 'Options' }).click();
      await page.getByLabel('Debug').click();
      await rebuilt;
      await page.getByRole('button', { name: 'Client Bundles' }).click();

      await expect(toggle).toHaveText('Show less');
    });
  });
});
