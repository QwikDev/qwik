import { test, expect } from '@playwright/test';
import { createPlaygroundShareUrl } from '../../../packages/docs/src/repl/ui/repl-share-url';

test.describe('Sandbox smoke tests', () => {
  test('counter example page loads', async ({ page }) => {
    await page.goto('/examples/reactivity/counter/');
    await expect(page).toHaveTitle(/Counter/);
  });

  test.describe('REPL interactive', () => {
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

    test('counter click works in REPL', async ({ page }) => {
      await page.goto('/examples/reactivity/counter/');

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

    test('a truncated bundle stays expanded when its output path changes', async ({ page }) => {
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
              code: `import { renderToString, type RenderOptions } from '@qwik.dev/core/server';
import App from './app';
export default (opts: RenderOptions) => renderToString(<App />, opts);`,
            },
          ],
        })
      );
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
      await page.getByRole('combobox', { name: 'Mode', exact: true }).selectOption('production');
      await expect(bundlePath(originalBundle)).not.toHaveText(devPath);
      const prodPath = await bundlePath(originalBundle).innerText();
      await expect(originalBundle.getByRole('button', { name: 'Show less' })).toBeVisible();

      const editor = page.locator('.monaco-editor [role="textbox"]').first();
      await editor.focus();
      await page.keyboard.press('ControlOrMeta+A');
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
  });
});
