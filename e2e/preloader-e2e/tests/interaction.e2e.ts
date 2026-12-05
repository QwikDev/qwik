import { expect, test } from '@playwright/test';
import { defineColdClickTest } from '../utils/click-tests';
import {
  bundleFile,
  chunkComesFrom,
  chunkHasComponent,
  chunkHasScopedStyles,
  chunkHoldsTaskFrom,
  getCoreBundle,
  getManifest,
  ORIGIN,
} from '../utils/app';
import {
  BARREL,
  MATRIX,
  MODAL,
  NEVER_SHOWS_RESULT,
  QRL_PROP,
  SCOPED_STYLES,
  SHARED_HELPER,
  SLOT,
  SYNC,
  TASKS_IN_PARENT_AND_CHILD,
  TASKS_IN_SIBLINGS,
  USER_IMPORT,
} from '../utils/fixtures';
import type { RoundTrip } from '../utils/gate';
import { coldClick, openFixture } from '../utils/scenarios';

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

const TASKS_DIR = 'src/components/fixtures/tasks/';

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
