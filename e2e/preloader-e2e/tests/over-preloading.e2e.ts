import { expect, test, type Page } from '@playwright/test';
import {
  bundleFile,
  chunkComesFrom,
  chunkHasClickHandler,
  chunkHasComponent,
  chunkUrlsFrom,
  getManifest,
} from '../utils/app';
import {
  CLICK_RUNS_COMPUTED,
  CLICK_RUNS_TASK,
  CLICK_RUNS_TASK_CALLING_QRL,
  CONDITIONAL_CHAIN,
  READ_ONLY_STORE,
  VISIBLE_TASK_RUNS_COMPUTED,
  VISIBLE_TASK_RUNS_TASK,
  VISIBLE_TASK_RUNS_TASK_CALLING_QRL,
  type Fixture,
} from '../utils/fixtures';
import { releaseAll } from '../utils/gate';
import { coldClick, expectResult, openFixture } from '../utils/scenarios';

const isAppComponentChunk = (url: string) =>
  chunkHasComponent(url) && chunkComesFrom(url, ['src/']);

const chunksFetchedByClick = async (page: Page, fixture: Fixture) => {
  const roundTrips = await coldClick(page, fixture);
  return roundTrips.flatMap((roundTrip) => roundTrip.urls);
};

const componentChunksFetchedByClick = async (page: Page, fixture: Fixture) =>
  (await chunksFetchedByClick(page, fixture)).filter(isAppComponentChunk);

const CHAIN = 'src/components/fixtures/conditional-chain/';
const TEASER = [`${CHAIN}teaser.tsx_`];
const GRANDCHILD = [`${CHAIN}grandchild.tsx_`, `${CHAIN}grandchild-helpers.ts`];
const CHILD_AND_GRANDCHILD = [`${CHAIN}child.tsx_`, `${CHAIN}grandchild.tsx_`];
const THEMED = ['src/components/fixtures/read-only-store/themed.tsx_'];

const holdsCoreBindHandler = (file: string) =>
  (getManifest().bundles[file]?.origins ?? []).some((origin) =>
    /_bind_handlers_(chk|val)_/.test(origin)
  );

const NEEDS_THE_BRANCH_AHEAD =
  'on main, a render chunk asked as a prioritized preload brings every chunk its code can make, both sides of each condition included';

const componentChunksFetchedAtPageLoad = async (page: Page, fixture: Fixture) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  const { gate } = await openFixture(page, fixture, 'cold');
  await expectResult(page, fixture);
  const componentChunks = requests.filter(isAppComponentChunk);
  await releaseAll(gate);
  return componentChunks;
};

test.describe('over-preloading', () => {
  test.describe('cold click on a handler', () => {
    test('triggers its computed QRL without pulling in the component QRL and all its transitive dependencies', async ({
      page,
    }) => {
      expect(await componentChunksFetchedByClick(page, CLICK_RUNS_COMPUTED)).toEqual([]);
    });

    test('triggers its task QRL without pulling in the component QRL and all its transitive dependencies', async ({
      page,
    }) => {
      const componentChunks = await componentChunksFetchedByClick(page, CLICK_RUNS_TASK);
      expect(componentChunks).toEqual([]);
    });

    test('triggers its task QRL, which calls an inline QRL, without pulling in the component QRL and all its transitive dependencies', async ({
      page,
    }) => {
      const componentChunks = await componentChunksFetchedByClick(
        page,
        CLICK_RUNS_TASK_CALLING_QRL
      );
      expect(componentChunks).toEqual([]);
    });
  });

  test.describe('cold click that mounts a component', () => {
    test('fetches only the side of a condition that renders: Toggle cart, which mounts Child, fetches no chunk of Teaser', async ({
      page,
    }) => {
      expect(chunkUrlsFrom(TEASER[0])).not.toEqual([]);
      const fetched = await chunksFetchedByClick(page, CONDITIONAL_CHAIN);
      test.fail(true, NEEDS_THE_BRANCH_AHEAD);
      expect(fetched.filter((url) => chunkComesFrom(url, TEASER))).toEqual([]);
    });

    test("fetches none of the branches the mounted component won't show: Toggle cart fetches no chunk of Grandchild while expanded is false", async ({
      page,
    }) => {
      expect(chunkUrlsFrom(GRANDCHILD[0])).not.toEqual([]);
      const fetched = await chunksFetchedByClick(page, CONDITIONAL_CHAIN);
      test.fail(true, NEEDS_THE_BRANCH_AHEAD);
      expect(fetched.filter((url) => chunkComesFrom(url, GRANDCHILD))).toEqual([]);
    });

    test("fetches no click handler of a mounted component before it is used: Toggle cart fetches no chunk holding Child's or Grandchild's onClick$", async ({
      page,
    }) => {
      const isHandlerChunk = (url: string) =>
        chunkHasClickHandler(url) && chunkComesFrom(url, CHILD_AND_GRANDCHILD);
      expect(chunkUrlsFrom(CHAIN).filter(isHandlerChunk)).not.toEqual([]);
      const fetched = await chunksFetchedByClick(page, CONDITIONAL_CHAIN);
      test.fail(
        true,
        "on main, a component's click handlers share a chunk with its tasks and computeds, which run when it mounts"
      );
      expect(fetched.filter(isHandlerChunk)).toEqual([]);
    });
  });

  test.describe('cold click that only reads state', () => {
    test('fetches no render function of the components subscribed to what it only reads: reading settings.theme fetches no render chunk of Header, Sidebar or Footer', async ({
      page,
    }) => {
      const isThemedRenderChunk = (url: string) =>
        chunkHasComponent(url) && chunkComesFrom(url, THEMED);
      expect(chunkUrlsFrom(THEMED[0]).filter(isThemedRenderChunk)).not.toEqual([]);
      const fetched = await chunksFetchedByClick(page, READ_ONLY_STORE);
      test.fail(
        true,
        'a click hints the render function of every component subscribed to what it can reach, whether it renders or not'
      );
      expect(fetched.filter(isThemedRenderChunk)).toEqual([]);
    });

    test('fetches no logic of the components subscribed to what it only reads: reading settings.theme fetches no computed chunk of Header, Sidebar or Footer', async ({
      page,
    }) => {
      const isThemedLogicChunk = (url: string) =>
        !chunkHasComponent(url) && chunkComesFrom(url, THEMED);
      expect(chunkUrlsFrom(THEMED[0]).filter(isThemedLogicChunk)).not.toEqual([]);
      const fetched = await chunksFetchedByClick(page, READ_ONLY_STORE);
      test.fail(
        true,
        "on main, restoring the handler's captures restores settings, which starts loading every computed subscribed to it"
      );
      expect(fetched.filter(isThemedLogicChunk)).toEqual([]);
    });
  });

  test.describe('core chunks', () => {
    test("fetches no bind handler chunk on a page without bind: a cold click on conditional-chain fetches neither core's _val nor _chk chunk", async ({
      page,
    }) => {
      expect(Object.keys(getManifest().bundles).filter(holdsCoreBindHandler)).not.toEqual([]);
      const fetched = await chunksFetchedByClick(page, CONDITIONAL_CHAIN);
      expect(fetched.map(bundleFile).filter(holdsCoreBindHandler)).toEqual([]);
    });
  });

  test.describe('visible task at page load', () => {
    test('triggers a computed QRL without pulling in the component QRL and all its transitive dependencies', async ({
      page,
    }) => {
      expect(await componentChunksFetchedAtPageLoad(page, VISIBLE_TASK_RUNS_COMPUTED)).toEqual([]);
    });

    test('triggers a task QRL without pulling in the component QRL and all its transitive dependencies', async ({
      page,
    }) => {
      const componentChunks = await componentChunksFetchedAtPageLoad(page, VISIBLE_TASK_RUNS_TASK);
      expect(componentChunks).toEqual([]);
    });

    test('triggers a task QRL, which calls an inline QRL, without pulling in the component QRL and all its transitive dependencies', async ({
      page,
    }) => {
      const componentChunks = await componentChunksFetchedAtPageLoad(
        page,
        VISIBLE_TASK_RUNS_TASK_CALLING_QRL
      );
      expect(componentChunks).toEqual([]);
    });
  });
});
