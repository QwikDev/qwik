import { afterEach, beforeAll, beforeEach, expect } from 'vitest';

// This has to run before qdev.ts loads. `beforeAll` is too late
(globalThis as any).qTest = true;
(globalThis as any).qRuntimeQrl = true;
(globalThis as any).qDev = true;
(globalThis as any).qInspector = false;

beforeAll(async () => {
  const { getTestPlatform } = await import('./packages/qwik/src/testing/platform');
  const { setPlatform } = await import('./packages/qwik/src/core/shared/platform/platform');
  setPlatform(getTestPlatform() as any);
});

beforeEach(async () => {
  const { startWalkCheck } = await import('./packages/qwik/src/testing/uncounted-writes.unit-util');
  startWalkCheck();
});

afterEach(async () => {
  const { takeUncountedWrites } =
    await import('./packages/qwik/src/testing/uncounted-writes.unit-util');
  expect(
    takeUncountedWrites(),
    'An object entered a signal, a store or props without noteWrite(), so answers the walk kept are stale. Write a signal with writeSignalValue(), or call noteWrite(value) at the write.'
  ).toEqual([]);
});
