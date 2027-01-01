import { expect, test } from '@playwright/test';
import { holdRequest } from './e2e-helpers';

test.describe('visible task order', () => {
  test.beforeEach(async ({ page }) => {
    page.on('pageerror', (err) => expect(err).toEqual(undefined));
  });

  test('should run a visible task after the render of the signal it tracks', async ({ page }) => {
    await page.goto('/e2e/visible-task-order');

    await expect(page.locator('#ref-status')).toHaveText('found');
    await expect(page.locator('#query-status')).toHaveText('found');
  });

  test('should not hold back other renders while a visible task chunk loads', async ({ page }) => {
    const visibleTaskChunk = await holdRequest(page, /SlowVisibleTask_component_useVisibleTask/);

    await page.goto('/e2e/visible-task-order');
    await visibleTaskChunk.requested;

    const counter = page.locator('#slow-task-counter');
    await counter.click();
    await expect(counter).toHaveText('1');
    await expect(page.locator('#slow-task-status')).toHaveText('pending');

    visibleTaskChunk.release();
    await expect(page.locator('#slow-task-status')).toHaveText('ran');
  });

  test('should load the chunks of several visible tasks in parallel', async ({ page }) => {
    // The second task's segment is suffixed with `_1_`.
    const firstTaskChunk = await holdRequest(
      page,
      /ParallelVisibleTasks_component_useVisibleTask_(?!1_)/
    );

    await page.goto('/e2e/visible-task-order');

    await expect(page.locator('#second-task-status')).toHaveText('ran');
    await expect(page.locator('#first-task-status')).toHaveText('pending');

    firstTaskChunk.release();
    await expect(page.locator('#first-task-status')).toHaveText('ran');
  });
});
