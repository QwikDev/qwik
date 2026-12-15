import { expect, test } from '@playwright/test';
import { collectPageErrors } from './e2e-helpers';

test('keeps sibling panels in order when their fallbacks change during an async render', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let completeFirst!: () => void;
    let completeSecond!: () => void;
    const first = new Promise<void>((resolve) => {
      completeFirst = resolve;
    });
    const second = new Promise<void>((resolve) => {
      completeSecond = resolve;
    });
    window.asyncSiblingFallbacks = {
      firstPending: false,
      completeFirst,
      completeSecond,
      first,
      second,
    };
  });
  const errors = collectPageErrors(page);
  await page.goto('/e2e/async-sibling-fallbacks');
  await page.waitForFunction(() => window.asyncSiblingFallbacks.firstPending);
  await page.evaluate(() => window.asyncSiblingFallbacks.completeSecond());
  await expect(page.locator('#second')).toBeVisible();
  await page.evaluate(() => window.asyncSiblingFallbacks.completeFirst());

  await expect(page.locator('#async-sibling-fallbacks > *')).toHaveText([
    'first details',
    'first',
    'second',
  ]);
  expect(errors).toEqual([]);
});
