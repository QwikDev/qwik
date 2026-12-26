import { expect, test, type Page } from '@playwright/test';
import {
  chunkComesFrom,
  chunkHasClickHandler,
  chunkHoldsComponentFrom,
  chunkHoldsComputedFrom,
  chunkHoldsCreatedComputedFrom,
  chunkHoldsTaskFrom,
} from '../utils/app';
import {
  codeBeforeRun,
  fixtureById,
  TASK_READING_A_COMPUTED_FROM_A_RERENDERING_PARENT,
  TASK_READING_A_COMPUTED_FROM_CONTEXT,
  TASK_READING_A_COMPUTED_INSIDE_A_STORE,
  type Fixture,
} from '../utils/fixtures';
import { release, releaseAll, settle, type Gate } from '../utils/gate';
import {
  clickTrigger,
  coldClick,
  expectResult,
  fixtureResult,
  fixtureRoot,
  openFixture,
} from '../utils/scenarios';

const FIXTURES = 'src/components/fixtures/';
const CODE = `${FIXTURES}code-before-run/`;

const WRITE_THEN_READ = codeBeforeRun('write-then-read', '4');
const CAPTURED_COMPUTED = codeBeforeRun('captured-computed', '4');
const PROPS_NO_VALUE = codeBeforeRun('props-no-value', '2');
const NESTED_STORE = codeBeforeRun('nested-store', '5');
const HANDLER_IN_A_LIST = codeBeforeRun('handler-in-a-list', '3');
const CONDITIONAL_RENDER = codeBeforeRun('conditional-render', 'cart');
const SPINNER = codeBeforeRun('spinner', 'work 1');
const CLICK_AFTER_LOAD = codeBeforeRun('click-after-load', '1');
const SECOND_NAVIGATION = codeBeforeRun('second-navigation', '3');
const BIG_STORE_SERVER = codeBeforeRun('big-store-server');
const BIG_STORE = codeBeforeRun('big-store', '10000 rows');
const PARENT_SWITCH = codeBeforeRun('parent-switch', 'wishlist 3');
const UNSEEN_PUSH = codeBeforeRun('unseen-push', '10');
const MADE_IN_BROWSER = codeBeforeRun('made-in-browser', '9');
const TIMER_MADE = codeBeforeRun('timer-made', '20');
const COMPUTED_READS_COMPUTED = codeBeforeRun('computed-reads-computed', '5');
const PROPS_RESTORE = codeBeforeRun('props-restore', '7');
const MOUNTED_TASK = codeBeforeRun('mounted-task', '9');
const VISIBLE_TASK_COMPUTED = codeBeforeRun('visible-task-computed', '4');
const LABEL_AND_PANEL = codeBeforeRun('label-and-panel', 'panel');
const CONTEXT_IN_BROWSER = codeBeforeRun('context-in-browser', '3');
const SIGNAL_IN_BROWSER = codeBeforeRun('signal-in-browser', '3');
const LIST_IN_BROWSER = codeBeforeRun('list-in-browser', '3');
const WRAPPED_IN_BROWSER = codeBeforeRun('wrapped-in-browser', '8');
const SLOTTED_HANDLER = codeBeforeRun('slotted-handler', '3');
const LINK_TARGET = codeBeforeRun('link-target');
const LINK_TARGET_NEXT = codeBeforeRun('link-target-next', '3');
const AFTER_RERENDER = codeBeforeRun('after-rerender', 'open');

const PANEL_FILE = `${CODE}label-and-panel/panel.tsx`;
const isPanelChunk = (url: string) => chunkHoldsComponentFrom(url, PANEL_FILE);

const runsOf = (page: Page, counter: 'handlerRuns' | 'taskRuns') =>
  page.evaluate((name) => (globalThis as Record<string, number | undefined>)[name], counter);

const openHolding = async (page: Page, fixture: Fixture, isHeld: (url: string) => boolean) => {
  const { gate } = await openFixture(page, fixture, 'cold');
  gate.mode = 'pass';
  gate.holdWhilePassing = isHeld;
  return gate;
};

const clickWithTheChunkLast = async (
  page: Page,
  gate: Gate,
  fixture: Fixture,
  counter: 'handlerRuns' | 'taskRuns' = 'handlerRuns'
) => {
  await fixtureRoot(page, fixture).locator('[data-testid=trigger]').click();
  await expect.poll(() => gate.held.length).toBeGreaterThan(0);
  await settle(page, gate);
  gate.holdWhilePassing = undefined;
  await releaseAll(gate);
  await expectResult(page, fixture);
  return runsOf(page, counter);
};

const runsWhenTheComputedArrivesLast = async (
  page: Page,
  fixture: Fixture,
  computedFile: string,
  counter: 'handlerRuns' | 'taskRuns' = 'handlerRuns'
) => {
  const gate = await openHolding(page, fixture, (url) => chunkHoldsComputedFrom(url, computedFile));
  return clickWithTheChunkLast(page, gate, fixture, counter);
};

const listenForQErrors = (page: Page) =>
  page.evaluate(() => {
    const win = window as typeof window & { qerrors?: string[] };
    win.qerrors = [];
    document.addEventListener('qerror', (event) =>
      win.qerrors!.push((event as CustomEvent<{ importError: string }>).detail.importError)
    );
  });

const qerrorsOf = (page: Page) =>
  page.evaluate(() => (window as typeof window & { qerrors?: string[] }).qerrors ?? []);

test.describe('a cold click on what the server rendered', () => {
  test.describe('runs each piece of its code once', () => {
    test.describe('a handler reading a computed', () => {
      test('has the code of a computed it captures: count.value++ then double.value logs once', async ({
        page,
      }) => {
        const runs = await runsWhenTheComputedArrivesLast(
          page,
          CAPTURED_COMPUTED,
          `${CODE}use-double.ts`
        );
        expect(runs).toBe(1);
      });

      test('has the code of a computed inside props: props.item.count.value logs once', async ({
        page,
      }) => {
        const runs = await runsWhenTheComputedArrivesLast(
          page,
          PROPS_NO_VALUE,
          `${CODE}props-no-value/index.tsx`
        );
        expect(runs).toBe(1);
      });

      test("has the code of a computed fed by a nested store: store.rows[0].qty = 3 then store.total.value logs '5' once", async ({
        page,
      }) => {
        const runs = await runsWhenTheComputedArrivesLast(
          page,
          NESTED_STORE,
          `${CODE}nested-store/index.tsx`
        );
        expect(runs).toBe(1);
      });

      test('has the code of a computed another component made: a handler in a list reading it logs once', async ({
        page,
      }) => {
        const runs = await runsWhenTheComputedArrivesLast(
          page,
          HANDLER_IN_A_LIST,
          `${CODE}handler-in-a-list/index.tsx`
        );
        expect(runs).toBe(1);
      });

      test("has the code of a computed only another computed reads: total reads subtotal, the click logs '5' once", async ({
        page,
      }) => {
        const runs = await runsWhenTheComputedArrivesLast(
          page,
          COMPUTED_READS_COMPUTED,
          `${CODE}computed-reads-computed/index.tsx`
        );
        expect(runs).toBe(1);
      });

      test("has the code of a computed the event's props restore: store.deep.total.value logs '7' once, 5 of 5", async ({
        page,
      }) => {
        const runs: unknown[] = [];
        for (let i = 0; i < 5; i++) {
          const tab = await page.context().newPage();
          runs.push(
            await runsWhenTheComputedArrivesLast(
              tab,
              PROPS_RESTORE,
              `${CODE}props-restore/index.tsx`
            )
          );
          await tab.close();
        }
        expect(runs).toEqual([1, 1, 1, 1, 1]);
      });
    });

    test.describe('a task reading a computed', () => {
      test('runs once when the click sets it off: the task reading a computed inside a store logs once', async ({
        page,
      }) => {
        const runs = await runsWhenTheComputedArrivesLast(
          page,
          TASK_READING_A_COMPUTED_INSIDE_A_STORE,
          `${FIXTURES}tasks/computed-inside-store/index.tsx`,
          'taskRuns'
        );
        expect(runs).toBe(1);
      });

      test('runs once when its parent re-renders: the task reading a computed from props logs once', async ({
        page,
      }) => {
        const runs = await runsWhenTheComputedArrivesLast(
          page,
          TASK_READING_A_COMPUTED_FROM_A_RERENDERING_PARENT,
          `${FIXTURES}tasks/computed-from-rerendering-parent/index.tsx`,
          'taskRuns'
        );
        expect(runs).toBe(1);
      });

      test('runs once when it reads a context computed: the task reading the computed from context logs once', async ({
        page,
      }) => {
        const runs = await runsWhenTheComputedArrivesLast(
          page,
          TASK_READING_A_COMPUTED_FROM_CONTEXT,
          `${FIXTURES}tasks/computed-from-context/index.tsx`,
          'taskRuns'
        );
        expect(runs).toBe(1);
      });

      test("runs once in a component the click mounts: Child's task reading a context computed logs '9' once", async ({
        page,
      }) => {
        const runs = await runsWhenTheComputedArrivesLast(
          page,
          MOUNTED_TASK,
          `${CODE}mounted-task/index.tsx`,
          'taskRuns'
        );
        expect(runs).toBe(1);
      });

      test('runs once when no handler set it off: a visible task reading double logs once', async ({
        page,
      }) => {
        const gate = await openHolding(page, VISIBLE_TASK_COMPUTED, (url) =>
          chunkHoldsComputedFrom(url, `${CODE}visible-task-computed/index.tsx`)
        );
        await fixtureRoot(page, VISIBLE_TASK_COMPUTED)
          .locator('[data-testid=shown]')
          .scrollIntoViewIfNeeded();
        await expect.poll(() => gate.held.length).toBeGreaterThan(0);
        await settle(page, gate);

        gate.holdWhilePassing = undefined;
        await releaseAll(gate);

        await expectResult(page, VISIBLE_TASK_COMPUTED);
        expect(await runsOf(page, 'taskRuns')).toBe(1);
      });
    });
  });

  test.describe('round trips and timing', () => {
    test('fetches a task chain three components deep at once: tree/task-chain takes 1 round trip', async ({
      page,
    }) => {
      const roundTrips = await coldClick(page, fixtureById('tree/task-chain'));
      expect(roundTrips).toHaveLength(1);
    });

    test('fetches render functions with the logic: a click that mounts Cart takes 1 round trip, Wishlist included', async ({
      page,
    }) => {
      const roundTrips = await coldClick(page, CONDITIONAL_RENDER);
      expect(roundTrips).toHaveLength(1);
      const hasRenderOf = (file: string) =>
        roundTrips[0].urls.some((url) =>
          chunkHoldsComponentFrom(url, `${CODE}conditional-render/${file}`)
        );
      expect(hasRenderOf('cart.tsx')).toBe(true);
      expect(hasRenderOf('wishlist.tsx')).toBe(true);
    });

    test("still fetches render functions with the logic once a component re-rendered: a click after Shelf re-rendered takes 1 round trip, Panel's render function included", async ({
      page,
    }) => {
      const opened = await openFixture(page, AFTER_RERENDER, 'cold');
      opened.gate.mode = 'pass';
      const root = fixtureRoot(page, AFTER_RERENDER);
      await root.locator('[data-testid=rename]').click();
      await expect(root.locator('[data-testid=label]')).toHaveAttribute('data-renamed');
      await settle(page, opened.gate);

      const roundTrips = await clickTrigger(opened);
      await releaseAll(opened.gate);

      await expectResult(page, AFTER_RERENDER);
      expect(roundTrips).toHaveLength(1);
      expect(
        roundTrips[0].urls.some((url) =>
          chunkHoldsComponentFrom(url, `${CODE}after-rerender/panel.tsx`)
        )
      ).toBe(true);
    });

    test("starts the handler after all the logic it can reach, read or not: the spinner shows once the worker task's chunk arrives", async ({
      page,
    }) => {
      const gate = await openHolding(page, SPINNER, (url) =>
        chunkHoldsTaskFrom(url, `${CODE}spinner/worker.tsx`)
      );
      const root = fixtureRoot(page, SPINNER);
      await root.locator('[data-testid=trigger]').click();
      await expect.poll(() => gate.held.length).toBeGreaterThan(0);
      await settle(page, gate);

      await expect(root.locator('[data-testid=spinner]')).toHaveText('idle');
      gate.holdWhilePassing = undefined;
      await releaseAll(gate);
      await expectResult(page, SPINNER);
    });

    test("sends the logic first: the handler's and the computed's chunks are requested before Panel's", async ({
      page,
    }) => {
      const { gate } = await openFixture(page, LABEL_AND_PANEL, 'cold');
      gate.mode = 'pass';
      const requested: string[] = [];
      page.on('request', (request) => requested.push(request.url()));

      await fixtureRoot(page, LABEL_AND_PANEL).locator('[data-testid=trigger]').click();
      await expectResult(page, LABEL_AND_PANEL);

      const panel = requested.findIndex(isPanelChunk);
      const handler = requested.findIndex(
        (url) =>
          chunkHasClickHandler(url) && chunkComesFrom(url, [`${CODE}label-and-panel/index.tsx`])
      );
      const computed = requested.findIndex((url) =>
        chunkHoldsComputedFrom(url, `${CODE}label-and-panel/index.tsx`)
      );
      expect(panel).toBeGreaterThan(-1);
      expect(handler).toBeGreaterThan(-1);
      expect(computed).toBeGreaterThan(-1);
      expect(handler).toBeLessThan(panel);
      expect(computed).toBeLessThan(panel);
    });

    test("starts the handler before a held render function arrives: with Panel's chunk held, the handler starts before it's released", async ({
      page,
    }) => {
      const gate = await openHolding(page, LABEL_AND_PANEL, isPanelChunk);
      const root = fixtureRoot(page, LABEL_AND_PANEL);

      await root.locator('[data-testid=trigger]').click();
      await expect.poll(() => gate.held.length).toBeGreaterThan(0);
      await settle(page, gate);
      await page.evaluate(() => {
        (window as typeof window & { releasedAt?: number }).releasedAt = performance.now();
      });
      gate.holdWhilePassing = undefined;
      await releaseAll(gate);
      await expectResult(page, LABEL_AND_PANEL);

      const { releasedAt, startedAt } = await page.evaluate(() => {
        const win = window as typeof window & { releasedAt?: number; handlerStartedAt?: number };
        return { releasedAt: win.releasedAt!, startedAt: win.handlerStartedAt! };
      });
      expect(startedAt).toBeLessThan(releasedAt);
    });

    test("paints a label and a panel after the same round trip when nothing is held: both show once the click's first round trip lands", async ({
      page,
    }) => {
      const { gate } = await openFixture(page, LABEL_AND_PANEL, 'cold');
      const root = fixtureRoot(page, LABEL_AND_PANEL);

      await root.locator('[data-testid=trigger]').click();
      await settle(page, gate);
      await release(gate.held.splice(0));
      await settle(page, gate);

      await expect(root.locator('[data-testid=label]')).toHaveText('2');
      await expect(fixtureResult(page, LABEL_AND_PANEL)).toHaveAttribute('data-done');
      await releaseAll(gate);
    });

    test("paints the label first when the panel's render function is held: the label changes, then the panel shows", async ({
      page,
    }) => {
      const gate = await openHolding(page, LABEL_AND_PANEL, isPanelChunk);
      const root = fixtureRoot(page, LABEL_AND_PANEL);

      await root.locator('[data-testid=trigger]').click();

      await expect(root.locator('[data-testid=label]')).toHaveText('2');
      await expect.poll(() => gate.held.length).toBeGreaterThan(0);
      await expect(fixtureResult(page, LABEL_AND_PANEL)).toHaveCount(0);
      gate.holdWhilePassing = undefined;
      await releaseAll(gate);
      await expectResult(page, LABEL_AND_PANEL);
    });
  });

  test.describe('failed and stalled loads', () => {
    test('fires one qerror when the chunk holding the handler and the computed it reads fails to load: 1 qerror, at most 2 requests for that chunk, the handler shows no result', async ({
      page,
    }) => {
      const { gate } = await openFixture(page, WRITE_THEN_READ, 'cold');
      gate.mode = 'pass';
      await listenForQErrors(page);
      const isFailing = (url: string) =>
        chunkHoldsComputedFrom(url, `${CODE}write-then-read/index.tsx`);
      const requests: string[] = [];
      page.on('request', (request) => {
        if (isFailing(request.url())) {
          requests.push(request.url());
        }
      });
      await page.route(
        (url) => isFailing(url.href),
        (route) => route.abort()
      );

      await fixtureRoot(page, WRITE_THEN_READ).locator('[data-testid=trigger]').click();

      await expect.poll(() => qerrorsOf(page)).toEqual(['async']);
      await expect(fixtureResult(page, WRITE_THEN_READ)).not.toHaveAttribute('data-done');
      expect(requests.length).toBeLessThanOrEqual(2);
    });

    test('keeps the new label when a render function fails to load: the label shows 2, 1 qerror, the panel is absent', async ({
      page,
    }) => {
      const { gate } = await openFixture(page, LABEL_AND_PANEL, 'cold');
      gate.mode = 'pass';
      await listenForQErrors(page);
      await page.route(
        (url) => isPanelChunk(url.href),
        (route) => route.abort()
      );
      const root = fixtureRoot(page, LABEL_AND_PANEL);

      await root.locator('[data-testid=trigger]').click();

      await expect(root.locator('[data-testid=label]')).toHaveText('2');
      await expect.poll(() => qerrorsOf(page)).toEqual(['async']);
      await expect(fixtureResult(page, LABEL_AND_PANEL)).toHaveCount(0);
    });

    test('fires qerror and never runs the handler when a chunk never arrives: after 10 s, 1 qerror and no result', async ({
      page,
    }) => {
      test.slow();
      const gate = await openHolding(page, HANDLER_IN_A_LIST, (url) =>
        chunkHoldsComputedFrom(url, `${CODE}handler-in-a-list/index.tsx`)
      );
      await listenForQErrors(page);
      const root = fixtureRoot(page, HANDLER_IN_A_LIST);
      const clickedAt = Date.now();
      await root.locator('[data-testid=count-rows]').click();
      await expect.poll(() => gate.held.length).toBe(1);

      await expect.poll(() => qerrorsOf(page), { timeout: 20_000 }).toEqual(['async']);

      expect(Date.now() - clickedAt).toBeGreaterThan(8_000);
      gate.holdWhilePassing = undefined;
      await releaseAll(gate);
      await settle(page, gate);
      await expect(root.locator('[data-testid=row-count]')).not.toHaveAttribute('data-done');
    });
  });

  test.describe('main thread', () => {
    test('searches nothing on a later click: five more clicks on a 100,000-row store, CPU slowed 4 times, give no task over 50 ms', async ({
      page,
    }) => {
      const { gate } = await openFixture(page, BIG_STORE_SERVER, 'cold');
      await releaseAll(gate);
      gate.mode = 'pass';
      const trigger = fixtureRoot(page, BIG_STORE_SERVER).locator('[data-testid=trigger]');
      await trigger.click();
      await settle(page, gate);
      await slowCpu(page, 4);

      const longest = await longestTaskWhile(page, async () => {
        for (let click = 2; click <= 6; click++) {
          await trigger.click();
          await expect(fixtureResult(page, BIG_STORE_SERVER)).toHaveText(
            `100000 rows, click ${click}`
          );
        }
        await settle(page, gate);
      });

      expect(longest).toBeLessThan(50);
    });
  });

  test.describe('other work while a click waits', () => {
    const shownPage = (page: Page, name: string) =>
      page.locator(
        `[data-fixture="code-before-run/second-navigation-${name}"] [data-testid=result]`
      );

    const clickWaitingAfterOneNavigation = async (page: Page) => {
      const { gate } = await openFixture(page, SECOND_NAVIGATION, 'cold');
      gate.mode = 'pass';
      const root = fixtureRoot(page, SECOND_NAVIGATION);
      await root.locator('[data-testid=link-b]').click();
      await expect(shownPage(page, 'b')).toHaveAttribute('data-done');
      gate.holdWhilePassing = (url) =>
        chunkHoldsComputedFrom(url, `${CODE}second-navigation/index.tsx`);
      await root.locator('[data-testid=trigger]').click();
      await expect.poll(() => gate.held.length).toBe(1);
      return { gate, root };
    };

    test('lets a Link click through: the new page shows while the first click waits for a chunk', async ({
      page,
    }) => {
      const { gate, root } = await clickWaitingAfterOneNavigation(page);

      await root.locator('[data-testid=link-c]').click();

      await expect(shownPage(page, 'c')).toHaveAttribute('data-done');
      expect(gate.held).toHaveLength(1);
      await releaseAll(gate);
    });

    test('lets a nav() call through: the new page shows while the first click waits for a chunk', async ({
      page,
    }) => {
      const { gate, root } = await clickWaitingAfterOneNavigation(page);

      await root.locator('[data-testid=nav-c]').click();

      await expect(shownPage(page, 'c')).toHaveAttribute('data-done');
      expect(gate.held).toHaveLength(1);
      await releaseAll(gate);
    });

    test('runs the waiting click once after the navigation: its handler logs once when the chunk arrives', async ({
      page,
    }) => {
      const { gate, root } = await clickWaitingAfterOneNavigation(page);
      await root.locator('[data-testid=link-c]').click();
      await expect(shownPage(page, 'c')).toHaveAttribute('data-done');

      gate.holdWhilePassing = undefined;
      await releaseAll(gate);

      await expectResult(page, SECOND_NAVIGATION);
      expect(await runsOf(page, 'handlerRuns')).toBe(1);
    });

    test("shows a click right after load: the result shows while a visible task's computed is still loading", async ({
      page,
    }) => {
      const gate = await openHolding(page, CLICK_AFTER_LOAD, (url) =>
        chunkHoldsComputedFrom(url, `${CODE}click-after-load/stats.tsx`)
      );
      await page.locator('[data-testid=panel]').scrollIntoViewIfNeeded();
      await expect.poll(() => gate.held.length).toBe(1);

      await fixtureRoot(page, CLICK_AFTER_LOAD).locator('[data-testid=trigger]').click();

      await expectResult(page, CLICK_AFTER_LOAD);
      await expect(page.locator('[data-testid=panel]')).toHaveText('waiting');
      gate.holdWhilePassing = undefined;
      await releaseAll(gate);
      await expect(page.locator('[data-testid=panel]')).toHaveText('total 6');
    });
  });
});

const runsAfterAStep = async (
  page: Page,
  fixture: Fixture,
  options: {
    heldChunk: (url: string) => boolean;
    step: string;
    stepDone: () => Promise<unknown>;
    clicked?: Fixture;
  }
) => {
  const clicked = options.clicked ?? fixture;
  const gate = await openHolding(page, fixture, options.heldChunk);
  const root = fixtureRoot(page, fixture);
  await root.locator(`[data-testid=${options.step}]`).click();
  const isStepDone = await options.stepDone().then(
    () => true,
    () => false
  );
  if (!isStepDone) {
    gate.holdWhilePassing = undefined;
    await releaseAll(gate);
    await options.stepDone();
    gate.holdWhilePassing = options.heldChunk;
  }
  await fixtureRoot(page, clicked).locator('[data-testid=trigger]').click();
  await settle(page, gate);
  gate.holdWhilePassing = undefined;
  await releaseAll(gate);
  await expectResult(page, clicked);
  return runsOf(page, 'handlerRuns');
};

const triggerShows = (page: Page, fixture: Fixture) => () =>
  expect(fixtureRoot(page, fixture).locator('[data-testid=trigger]')).toBeVisible({
    timeout: 2_000,
  });

test.describe('a click after the browser changed the state', () => {
  test.describe('runs each piece of its code once', () => {
    test("runs once after a parent render pointed props at a restored computed: Row switched to the wishlist logs 'wishlist 3' once", async ({
      page,
    }) => {
      const runs = await runsAfterAStep(page, PARENT_SWITCH, {
        heldChunk: (url) => chunkHoldsComputedFrom(url, `${CODE}parent-switch/use-items.ts`),
        step: 'switch',
        stepDone: () =>
          expect(fixtureRoot(page, PARENT_SWITCH).locator('[data-testid=row-name]')).toHaveText(
            'wishlist',
            { timeout: 2_000 }
          ),
      });
      expect(runs).toBe(1);
    });

    test("runs once after another handler pushed a restored computed into a plain array: Reader after Pusher logs '10' once", async ({
      page,
    }) => {
      const runs = await runsAfterAStep(page, UNSEEN_PUSH, {
        heldChunk: (url) => chunkHoldsComputedFrom(url, `${CODE}unseen-push/index.tsx`),
        step: 'push',
        stepDone: () =>
          expect(fixtureRoot(page, UNSEEN_PUSH).locator('[data-testid=pushed]')).toHaveText(
            'pushed',
            { timeout: 2_000 }
          ),
      });
      expect(runs).toBe(1);
    });

    test("runs once when a component rendered in the browser put its computed in a store the server wrote: Reader after Late logs '9' once", async ({
      page,
    }) => {
      const runs = await runsAfterAStep(page, MADE_IN_BROWSER, {
        heldChunk: (url) => chunkHoldsComputedFrom(url, `${CODE}made-in-browser/late.tsx`),
        step: 'show',
        stepDone: () =>
          expect(fixtureRoot(page, MADE_IN_BROWSER).locator('[data-testid=late]')).toBeVisible({
            timeout: 2_000,
          }),
      });
      expect(runs).toBe(1);
    });

    test("runs twice after a timer put a computed it made in a server-written store: Reader logs '20' on its second run", async ({
      page,
    }) => {
      const runs = await runsAfterAStep(page, TIMER_MADE, {
        heldChunk: (url) => chunkHoldsCreatedComputedFrom(url, `${CODE}timer-made/index.tsx`),
        step: 'start',
        stepDone: async () => {
          await expect(fixtureRoot(page, TIMER_MADE).locator('[data-testid=started]')).toHaveText(
            'started',
            { timeout: 2_000 }
          );
          await page.waitForFunction(
            () => (globalThis as { timerPublished?: boolean }).timerPublished
          );
        },
      });
      expect(runs).toBe(2);
      await expect(fixtureResult(page, TIMER_MADE)).toHaveText('20');
    });

    test("runs once when a child rendered in the browser reads a restored computed from its context: Child logs '3' once", async ({
      page,
    }) => {
      const runs = await runsAfterAStep(page, CONTEXT_IN_BROWSER, {
        heldChunk: (url) => chunkHoldsComputedFrom(url, `${CODE}context-in-browser/index.tsx`),
        step: 'show',
        stepDone: triggerShows(page, CONTEXT_IN_BROWSER),
      });
      expect(runs).toBe(1);
    });

    test("runs once after a browser render put a restored computed in a signal: Reader logs '3' once", async ({
      page,
    }) => {
      const runs = await runsAfterAStep(page, SIGNAL_IN_BROWSER, {
        heldChunk: (url) => chunkHoldsComputedFrom(url, `${CODE}signal-in-browser/index.tsx`),
        step: 'show',
        stepDone: () =>
          expect(fixtureRoot(page, SIGNAL_IN_BROWSER).locator('[data-testid=put]')).toBeVisible({
            timeout: 2_000,
          }),
      });
      expect(runs).toBe(1);
    });

    test("runs once when a list rendered in the browser holds a restored computed: a row's handler logs '3' once", async ({
      page,
    }) => {
      const runs = await runsAfterAStep(page, LIST_IN_BROWSER, {
        heldChunk: (url) => chunkHoldsComputedFrom(url, `${CODE}list-in-browser/index.tsx`),
        step: 'show',
        stepDone: triggerShows(page, LIST_IN_BROWSER),
      });
      expect(runs).toBe(1);
    });

    test("runs once after a browser render made a computed outside a hook and wrapped it: Child logs '8' once", async ({
      page,
    }) => {
      const runs = await runsAfterAStep(page, WRAPPED_IN_BROWSER, {
        heldChunk: (url) =>
          chunkHoldsCreatedComputedFrom(url, `${CODE}wrapped-in-browser/child.tsx`),
        step: 'show',
        stepDone: triggerShows(page, WRAPPED_IN_BROWSER),
      });
      expect(runs).toBe(1);
    });

    test("runs once when a slotted handler reads a restored computed its parent holds: the handler logs '3' once", async ({
      page,
    }) => {
      const runs = await runsAfterAStep(page, SLOTTED_HANDLER, {
        heldChunk: (url) => chunkHoldsComputedFrom(url, `${CODE}slotted-handler/index.tsx`),
        step: 'show',
        stepDone: triggerShows(page, SLOTTED_HANDLER),
      });
      expect(runs).toBe(1);
    });

    test("runs once on a page reached by a Link click: a handler reading the new page's computed logs once", async ({
      page,
    }) => {
      const runs = await runsAfterAStep(page, LINK_TARGET, {
        heldChunk: (url) => chunkHoldsComputedFrom(url, `${CODE}link-target/next.tsx`),
        step: 'link-next',
        stepDone: triggerShows(page, LINK_TARGET_NEXT),
        clicked: LINK_TARGET_NEXT,
      });
      expect(runs).toBe(1);
    });
  });

  test.describe('main thread', () => {
    test('skips a big array the browser made when it searches after a render: a client-side rendered component whose signal holds 10,000 rows re-renders six times, CPU slowed 4 times, with no task over 50 ms', async ({
      page,
    }) => {
      const { gate } = await openFixture(page, BIG_STORE, 'cold');
      await releaseAll(gate);
      gate.mode = 'pass';
      const root = fixtureRoot(page, BIG_STORE);
      await root.locator('[data-testid=show]').click();
      await expect(root.locator('[data-testid=row-count]')).toHaveText('10000');
      const trigger = root.locator('[data-testid=trigger]');
      await trigger.click();
      await expectResult(page, BIG_STORE);
      await slowCpu(page, 4);

      const parity = root.locator('[data-testid=parity]');
      const longest = await longestTaskWhile(page, async () => {
        for (let render = 2; render <= 7; render++) {
          await trigger.click();
          await expect(parity).toHaveText(render % 2 ? 'odd' : 'even');
        }
        await settle(page, gate);
      });

      expect(longest).toBeLessThan(50);
    });
  });
});

const slowCpu = async (page: Page, rate: number) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
};

const longestTaskWhile = async (page: Page, action: () => Promise<void>) => {
  await page.evaluate(() => {
    const win = window as typeof window & { longTasks?: number[] };
    win.longTasks = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        win.longTasks!.push(entry.duration);
      }
    }).observe({ type: 'longtask' });
  });
  await action();
  const durations = await page.evaluate(
    () => (window as typeof window & { longTasks?: number[] }).longTasks ?? []
  );
  return Math.max(0, ...durations);
};
