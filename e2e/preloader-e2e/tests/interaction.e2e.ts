import { expect, test, type Page } from '@playwright/test';
import { defineColdClickTest } from '../utils/click-tests';
import {
  bundleFile,
  chunkComesFrom,
  chunkHasComponent,
  chunkHasScopedStyles,
  chunkHoldsComputedFrom,
  chunkHoldsTaskFrom,
  getCoreBundle,
  getManifest,
  ORIGIN,
} from '../utils/app';
import {
  BARREL,
  CLICK_AFTER_LOAD,
  HANDLER_READING_A_COMPUTED,
  MATRIX,
  MODAL,
  NEVER_SHOWS_RESULT,
  QRL_PROP,
  ROW_TASKS_SHARING_A_STORE,
  SCOPED_STYLES,
  SHARED_HELPER,
  SLOT,
  SPINNER,
  SYNC,
  TASK_READING_A_COMPUTED_FROM_A_RERENDERING_PARENT,
  TASK_READING_A_COMPUTED_FROM_CONTEXT,
  TASK_READING_A_COMPUTED_INSIDE_A_STORE,
  TASKS_IN_PARENT_AND_CHILD,
  TASKS_IN_SIBLINGS,
  USER_IMPORT,
  type Fixture,
} from '../utils/fixtures';
import { releaseAll, settle, type RoundTrip } from '../utils/gate';
import {
  coldClick,
  expectResult,
  fixtureResult,
  fixtureRoot,
  openFixture,
} from '../utils/scenarios';

for (const fixture of [...MATRIX, MODAL]) {
  if (!fixture.startsWhenVisible) {
    defineColdClickTest(fixture);
  }
}

const requestedUrls = (roundTrips: RoundTrip[]) =>
  roundTrips.flatMap((roundTrip) => roundTrip.urls);

const roundTripOf = (roundTrips: RoundTrip[], isWanted: (url: string) => boolean) =>
  roundTrips.findIndex((roundTrip) => roundTrip.urls.some(isWanted));

test("slot: a click inside projected content doesn't fetch the projecting component's render chunk", async ({
  page,
}) => {
  const roundTrips = await coldClick(page, SLOT);
  const panelChunks = requestedUrls(roundTrips).filter((url) =>
    chunkComesFrom(url, ['src/components/fixtures/slot/panel.tsx_'])
  );
  expect(panelChunks).toEqual([]);
});

test('scoped-styles: a component shown on click fetches its scoped styles with its render chunk', async ({
  page,
}) => {
  const roundTrips = await coldClick(page, SCOPED_STYLES);
  const stylesRoundTrip = roundTripOf(roundTrips, chunkHasScopedStyles);
  const renderRoundTrip = roundTripOf(roundTrips, (url) =>
    chunkComesFrom(url, [
      'src/components/fixtures/scoped-styles/styled-card.tsx_StyledCard_component',
    ])
  );
  expect(stylesRoundTrip).toBeGreaterThanOrEqual(0);
  expect(stylesRoundTrip).toBe(renderRoundTrip);
});

test('qrl-prop: a click calling a QRL passed down as a prop fetches it with the handler', async ({
  page,
}) => {
  const roundTrips = await coldClick(page, QRL_PROP);
  const handlerRoundTrip = roundTripOf(roundTrips, (url) =>
    chunkComesFrom(url, ['src/components/fixtures/qrl-prop/action-button.tsx_'])
  );
  const qrlRoundTrip = roundTripOf(roundTrips, (url) =>
    chunkComesFrom(url, ['src/components/fixtures/qrl-prop/index.tsx_'])
  );
  expect(handlerRoundTrip).toBeGreaterThanOrEqual(0);
  expect(qrlRoundTrip).toBeGreaterThanOrEqual(0);
  test.fail(
    true,
    "on main, the QRL from the parent's file is only requested once the child's handler runs it, a round trip later"
  );
  expect(qrlRoundTrip).toBe(handlerRoundTrip);
});

test('sync: a click handled only by sync$ shows the result with no request, even cold', async ({
  page,
}) => {
  const roundTrips = await coldClick(page, SYNC);
  expect(roundTrips).toHaveLength(0);
});

const RENDERS_NOTHING_ON_CLICK = [
  'jsx-binding',
  'store-chain',
  'task-chain',
  'computed-chain',
  'async-computed-chain',
  'mixed-computed-chain',
  'all',
];

test.describe('clicks that render nothing', () => {
  for (const fixture of MATRIX) {
    const [setup, primitive] = fixture.id.split('/');
    if (
      setup === 'conditional' ||
      !RENDERS_NOTHING_ON_CLICK.includes(primitive) ||
      NEVER_SHOWS_RESULT[fixture.id]
    ) {
      continue;
    }
    test(`${fixture.id}: a cold click fetches no chunk holding a component qrl`, async ({
      page,
    }) => {
      const roundTrips = await coldClick(page, fixture);
      const componentChunks = requestedUrls(roundTrips).filter(chunkHasComponent);
      expect(componentChunks).toEqual([]);
    });
  }
});

const FIXTURES_DIR = 'src/components/fixtures/';
const TASKS_DIR = `${FIXTURES_DIR}tasks/`;

const countRunsWhenTheComputedArrivesLast = async (
  page: Page,
  fixture: Fixture,
  computedFile: string,
  counter: 'taskRuns' | 'handlerRuns' = 'taskRuns'
) => {
  const { gate } = await openFixture(page, fixture, 'cold');
  gate.mode = 'pass';
  gate.holdWhilePassing = (url) => chunkHoldsComputedFrom(url, `${FIXTURES_DIR}${computedFile}`);
  await fixtureRoot(page, fixture).locator('[data-testid=trigger]').click();
  await expect.poll(() => gate.held.length).toBe(1);
  await settle(page, gate);
  await expect(fixtureResult(page, fixture)).not.toHaveAttribute('data-done');
  await releaseAll(gate);
  await expectResult(page, fixture);
  return page.evaluate((name) => (globalThis as Record<string, number | undefined>)[name], counter);
};

test.describe('tasks in several components', () => {
  test("a click that makes a parent's and its child's tasks dirty fetches both task chunks in one round trip", async ({
    page,
  }) => {
    const roundTrips = await coldClick(page, TASKS_IN_PARENT_AND_CHILD);
    const parentRoundTrip = roundTripOf(roundTrips, (url) =>
      chunkHoldsTaskFrom(url, `${TASKS_DIR}parent-child/index.tsx`)
    );
    const childRoundTrip = roundTripOf(roundTrips, (url) =>
      chunkHoldsTaskFrom(url, `${TASKS_DIR}parent-child/child.tsx`)
    );
    expect(parentRoundTrip).toBeGreaterThanOrEqual(0);
    test.fail(
      true,
      "on main, core asks for a child's task chunk only once its parent's tasks have run"
    );
    expect(childRoundTrip).toBe(parentRoundTrip);
  });

  test("a click that makes two sibling components' tasks dirty fetches both task chunks in one round trip", async ({
    page,
  }) => {
    const roundTrips = await coldClick(page, TASKS_IN_SIBLINGS);
    const firstRoundTrip = roundTripOf(roundTrips, (url) =>
      chunkHoldsTaskFrom(url, `${TASKS_DIR}siblings/first.tsx`)
    );
    const secondRoundTrip = roundTripOf(roundTrips, (url) =>
      chunkHoldsTaskFrom(url, `${TASKS_DIR}siblings/second.tsx`)
    );
    expect(firstRoundTrip).toBeGreaterThanOrEqual(0);
    expect(secondRoundTrip).toBe(firstRoundTrip);
  });

  test.describe('task reading a computed from context', () => {
    test("a click runs the task once when the computed's chunk arrives last", async ({ page }) => {
      const taskRuns = await countRunsWhenTheComputedArrivesLast(
        page,
        TASK_READING_A_COMPUTED_FROM_CONTEXT,
        'tasks/computed-from-context/index.tsx'
      );
      expect(taskRuns).toBe(1);
    });
  });

  test.describe('task reading a computed from props while its parent re-renders', () => {
    test("a click runs the task once when the computed's chunk arrives last", async ({ page }) => {
      const taskRuns = await countRunsWhenTheComputedArrivesLast(
        page,
        TASK_READING_A_COMPUTED_FROM_A_RERENDERING_PARENT,
        'tasks/computed-from-rerendering-parent/index.tsx'
      );
      expect(taskRuns).toBe(1);
    });
  });
});

test.describe('a click handler reading a computed from another component', () => {
  test("runs once when the computed's chunk arrives last", async ({ page }) => {
    const handlerRuns = await countRunsWhenTheComputedArrivesLast(
      page,
      HANDLER_READING_A_COMPUTED,
      'computeds/handler-in-a-list/index.tsx',
      'handlerRuns'
    );
    expect(handlerRuns).toBe(1);
  });
});

test.describe('task reading a computed inside a store', () => {
  test("a click runs the task once when the computed's chunk arrives last", async ({ page }) => {
    const taskRuns = await countRunsWhenTheComputedArrivesLast(
      page,
      TASK_READING_A_COMPUTED_INSIDE_A_STORE,
      'tasks/computed-inside-store/index.tsx'
    );
    expect(taskRuns).toBe(1);
  });
});

test.describe("row tasks sharing a store while a computed's chunk is held", () => {
  const ROWS = 50;
  type Counts = { looks?: number; taskRuns?: number };
  const typeIntoTheFilter = async (page: Page, keys: string) => {
    const { gate } = await openFixture(page, ROW_TASKS_SHARING_A_STORE, 'cold');
    gate.mode = 'pass';
    gate.holdWhilePassing = (url) =>
      chunkHoldsComputedFrom(url, `${FIXTURES_DIR}computeds/shared-store/index.tsx`);
    const root = fixtureRoot(page, ROW_TASKS_SHARING_A_STORE);
    await root.locator('[data-testid=count-looks]').click();
    await expect.poll(() => gate.held.length).toBe(1);
    const filter = root.locator('[data-testid=filter]');
    for (let typed = 1; typed <= keys.length; typed++) {
      await filter.press(keys[typed - 1]);
      await expect
        .poll(() => page.evaluate(() => (globalThis as Counts).taskRuns))
        .toBe(ROWS * typed);
    }
    const counts = await page.evaluate(() => {
      const { looks, taskRuns } = globalThis as Counts;
      return { looks, taskRuns };
    });
    await releaseAll(gate);
    return counts;
  };

  test('the store is looked through once for the whole list: one key typed into the filter of 50 rows counts 1 look', async ({
    page,
  }) => {
    const { looks } = await typeIntoTheFilter(page, '1');
    expect(looks).toBe(1);
  });

  test('later keys reuse that answer: 3 keys typed still count 1 look', async ({ page }) => {
    const { looks } = await typeIntoTheFilter(page, '123');
    expect(looks).toBe(1);
  });

  test("each row's task runs once per key: 3 keys run 50 tasks 3 times", async ({ page }) => {
    const { taskRuns } = await typeIntoTheFilter(page, '123');
    expect(taskRuns).toBe(ROWS * 3);
  });
});

const SPINNER_DIR = `${FIXTURES_DIR}computeds/spinner/`;

test.describe('a click that shows a spinner', () => {
  test('shows the spinner while a chunk the click sets off is still being preloaded', async ({
    page,
  }) => {
    // Pins today's behavior, which isn't necessarily the one we want.
    const { gate } = await openFixture(page, SPINNER, 'cold');
    gate.mode = 'pass';
    gate.holdWhilePassing = (url) => chunkHoldsTaskFrom(url, `${SPINNER_DIR}worker.tsx`);
    const root = fixtureRoot(page, SPINNER);
    await root.locator('[data-testid=trigger]').click();
    await expect.poll(() => gate.held.length).toBe(1);

    await expect(root.locator('[data-testid=spinner]')).toHaveText('loading');

    await releaseAll(gate);
    await expectResult(page, SPINNER);
    await expect(root.locator('[data-testid=spinner]')).toHaveText('idle');
  });

  test("shows the spinner even when its handler can reach a computed being preloaded that it doesn't read", async ({
    page,
  }) => {
    test.fail(
      true,
      'a run waits for every computed being preloaded that it can reach, read or not'
    );
    const { gate } = await openFixture(page, SPINNER, 'cold');
    gate.mode = 'pass';
    gate.holdWhilePassing = (url) =>
      chunkHoldsTaskFrom(url, `${SPINNER_DIR}worker.tsx`) ||
      chunkHoldsComputedFrom(url, `${SPINNER_DIR}index.tsx`);
    const root = fixtureRoot(page, SPINNER);
    await root.locator('[data-testid=trigger-with-report]').click();
    await expect.poll(() => gate.held.length).toBeGreaterThan(0);

    await expect(root.locator('[data-testid=spinner]')).toHaveText('loading', { timeout: 5_000 });

    await releaseAll(gate);
    await expectResult(page, SPINNER);
  });
});

test.describe('a click right after load', () => {
  test("shows its result while a visible task's computed is still being preloaded", async ({
    page,
  }) => {
    const { gate } = await openFixture(page, CLICK_AFTER_LOAD, 'cold');
    gate.mode = 'pass';
    gate.holdWhilePassing = (url) =>
      chunkHoldsComputedFrom(url, `${FIXTURES_DIR}computeds/click-after-load/stats.tsx`);
    await page.locator('[data-testid=panel]').scrollIntoViewIfNeeded();
    await expect.poll(() => gate.held.length).toBe(1);

    await fixtureRoot(page, CLICK_AFTER_LOAD).locator('[data-testid=trigger]').click();

    await expectResult(page, CLICK_AFTER_LOAD);
    await expect(page.locator('[data-testid=panel]')).toHaveText('waiting');
    await releaseAll(gate);
    await expect(page.locator('[data-testid=panel]')).toHaveText('total 6');
  });
});

test.describe('user import()', () => {
  test('cold click: 2 round trips, the second fetching only the imported library', async ({
    page,
  }) => {
    const roundTrips = await coldClick(page, USER_IMPORT);
    expect(roundTrips).toHaveLength(2);
    const ownChunks = roundTrips[1].urls.filter((url) => chunkComesFrom(url, USER_IMPORT.sources));
    expect(ownChunks.length).toBeGreaterThan(0);
    expect(ownChunks.every((url) => chunkComesFrom(url, ['src/vendor-lib/']))).toBe(true);
  });
});

test.describe("helper shared from another component's file", () => {
  test("a cold click fetches the helper's module but none of the other component's chunks", async ({
    page,
  }) => {
    const roundTrips = await coldClick(page, SHARED_HELPER);
    const cardChunks = requestedUrls(roundTrips).filter((url) =>
      chunkComesFrom(url, [
        'src/components/fixtures/shared-helper/card.tsx_',
        'src/components/fixtures/shared-helper/sparkline.ts',
      ])
    );
    expect(cardChunks).toEqual([]);
  });
});

test.describe('component re-exported by a barrel file', () => {
  test("a cold click fetches that component but none of the barrel's other components", async ({
    page,
  }) => {
    const roundTrips = await coldClick(page, BARREL);
    const otherComponents = requestedUrls(roundTrips).filter((url) =>
      chunkComesFrom(url, [
        'src/components/fixtures/barrel/ui/beta',
        'src/components/fixtures/barrel/ui/gamma',
      ])
    );
    expect(otherComponents).toEqual([]);
  });
});

test.describe("core's handlers", () => {
  test("load from core's chunk: the manifest maps _run, _task, bind:value's and bind:checked's handlers, _res and _rsc to core's bundle", () => {
    const { symbols, mapping } = getManifest();
    const bundleOf = (handler: string) =>
      mapping[
        Object.keys(symbols).find((symbol) =>
          symbols[symbol].displayName?.endsWith(`.qwik.mjs_${handler}`)
        )!
      ];

    expect(
      [
        'run_qrl_run',
        'use_task_scheduleTask',
        'bind_handlers_val',
        'bind_handlers_chk',
        'bind_handlers_res',
        'use_resource_rsc',
      ].map(bundleOf)
    ).toEqual(Array(6).fill(getCoreBundle()));
  });

  test("a page whose click handler captures state requests no file for _run while it loads: /slot/ requests core's chunk and no chunk that only holds core's QRLs", async ({
    page,
  }) => {
    const holdsOnlyCoreQrls = (url: string) => {
      const origins = getManifest().bundles[bundleFile(url)]?.origins ?? [];
      return (
        origins.length > 0 &&
        origins.every((origin) => /core(\.prod|\.min)?\.qwik\.mjs_/.test(origin))
      );
    };
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));

    await openFixture(page, SLOT, 'cold');

    expect(requests).toContain(`${ORIGIN}/build/${getCoreBundle()}`);
    expect(requests.filter(holdsOnlyCoreQrls)).toEqual([]);
  });
});
