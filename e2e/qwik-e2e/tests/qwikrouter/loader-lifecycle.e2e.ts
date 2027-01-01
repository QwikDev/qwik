import {
  expect,
  test,
  type Page,
  type Request as PlaywrightRequest,
  type Route,
} from '@playwright/test';
import type { QwikManifest } from '@qwik.dev/core/optimizer';
import { rm } from 'node:fs/promises';
import { ignoreAbort, loaderRequests, routeCheckOf, waitForQwikloader } from '../e2e-helpers';

const base = '/qwikrouter-test/loader-navigation/';
type Snapshot = {
  signals: Record<string, number>;
  paths: string[];
};

async function snapshot(page: Page): Promise<Snapshot> {
  const output = page.locator('#loader-state');
  const previous = await output.textContent();
  await page.locator('#inspect-loader-state').click();
  await expect(output).not.toHaveText(previous!);
  return JSON.parse((await output.textContent())!);
}

async function completed(page: Page, path: string) {
  await expect(page.locator('#completed-loader-navigation')).toHaveText(base + path);
  await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
}

const loaderPagePath = (request: PlaywrightRequest) =>
  request.headers()['x-qwik-fullpath'] || new URL('.', request.url()).pathname;

async function holdLoader(page: Page, pattern: string, pagePath?: string) {
  const bodies: string[] = [];
  let release!: () => void;
  let started!: () => void;
  let delivered!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const requested = new Promise<void>((resolve) => (started = resolve));
  const finished = new Promise<void>((resolve) => (delivered = resolve));
  await page.route(pattern, async (route) => {
    if (pagePath && loaderPagePath(route.request()) !== pagePath) {
      return route.continue();
    }
    const response = await route.fetch();
    bodies.push(await response.text());
    started();
    await gate;
    await route.fulfill({ response });
    delivered();
  });
  return { requested, release, finished, bodies };
}

async function holdChildData(page: Page) {
  const held = await holdLoader(page, loaderRequests('navigation-dynamic-child'));
  const parent = await page.evaluateHandle(() => {
    (window as any).__loaderProbe.reads = [];
    return (window as any).__sharedLoader;
  });
  const [shared] = await Promise.all([
    page.waitForResponse(loaderRequests('lifecycle-layout')),
    held.requested,
    page.locator('#navigate-dynamic').click(),
  ]);
  const body = await shared.text();
  await expect(page.locator('#loader-navigation-status')).toHaveText('navigating');
  await expect(page.locator('#dynamic-loader-value')).toHaveCount(0);
  return {
    release: held.release,
    finished: held.finished,
    firstRead: async () => {
      const read = await page.evaluate(() => (window as any).__loaderProbe.firstChildRead);
      expect(read).toEqual({
        routePath: base + '42/',
        pathname: base + '42/',
        token: expect.any(String),
      });
      expect(body).toContain(read.token);
      expect(held.bodies).toHaveLength(1);
      expect(held.bodies[0]).toContain(await page.locator('#dynamic-loader-token').innerText());
      return read.token as string;
    },
    sameLayoutSignal: () => parent.evaluate((signal) => (window as any).__sharedLoader === signal),
    showDetails: async () => {
      await page.locator('#show-loader-details').click();
      await expect(page.locator('#loader-details')).toBeVisible();
    },
    checkLayoutReads: async (token: string) => {
      const reads = await page.evaluate(() => (window as any).__loaderProbe.reads);
      expect(reads.length).toBeGreaterThanOrEqual(2);
      for (const read of reads) {
        expect.soft(read).toEqual({ pathname: base, token });
      }
    },
    refreshOriginal: () =>
      parent.evaluate(async (signal) => {
        signal.invalidate(true);
        await signal.promise();
        return signal.value.token;
      }),
  };
}

async function holdActions(page: Page) {
  const releases: (() => void)[] = [];
  const starts: (() => void)[] = [];
  const requested = [0, 1].map(
    (i) =>
      new Promise<void>((resolve) => {
        starts[i] = resolve;
      })
  );
  const gates = [0, 1].map(
    (i) =>
      new Promise<void>((resolve) => {
        releases[i] = resolve;
      })
  );
  let calls = 0;
  await page.route('**/*qaction=*', async (route) => {
    const index = calls++;
    const response = await route.fetch();
    starts[index]();
    await gates[index];
    await route.fulfill({ response });
  });
  return { requested, releases, getCallCount: () => calls };
}

// WebKit's ephemeral contexts omit the network disk cache.
const cacheTest = test.extend({
  page: async ({ browser, launchOptions, baseURL }, use, testInfo) => {
    const profileDir = testInfo.outputPath('http-cache-profile');
    const context = await browser.browserType().launchPersistentContext(profileDir, {
      ...launchOptions,
      baseURL,
    });
    try {
      await use(await context.newPage());
    } finally {
      await context.close();
      await rm(profileDir, { recursive: true, force: true });
    }
  },
});

test.describe('loader lifecycle', () => {
  const errors = new WeakMap<Page, string[]>();
  test.beforeEach(async ({ page }) => {
    errors.set(page, []);
    page.on('pageerror', (error) => errors.get(page)!.push(error.message));
  });

  test.afterEach(async ({ page }) => {
    expect(errors.get(page)).toEqual([]);
  });

  const openLoaderCache = async (page: Page) => {
    await page.goto('/qwikrouter-test.prod/loader-cache/');
    await waitForQwikloader(page);
    const link = page.locator('#prefetch-cache-loaders');
    const cachedId = (await link.getAttribute('data-cached-id'))!;
    const immutableId = (await link.getAttribute('data-immutable-id'))!;
    const loaderIds = [cachedId, immutableId].sort();
    const fetched: string[] = [];
    page.on('request', (request) => {
      const id = loaderIds.find((id) => request.url().includes(`q-loader-${id}.`));
      if (id) {
        fetched.push(id);
      }
    });
    return { link, cachedId, immutableId, loaderIds, fetched };
  };

  cacheTest('uses prefetched data when the hover finishes before the click', async ({ page }) => {
    const { link, cachedId, immutableId, fetched } = await openLoaderCache(page);
    const prefetch = page.waitForResponse(loaderRequests(cachedId));
    await link.hover();
    const prefetched = await (await prefetch).text();
    expect(fetched).toEqual([cachedId]);
    await link.click();
    await expect(page.locator('#cached-loader-token')).not.toBeEmpty();
    await expect(page.locator('#immutable-loader-token')).not.toBeEmpty();
    await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
    expect(prefetched).toContain(await page.locator('#cached-loader-token').innerText());
    expect(fetched.filter((id) => id === immutableId)).toHaveLength(1);
  });

  cacheTest(
    'reuses HTTP responses after disposing loader signals and refreshes once per action',
    async ({ page }) => {
      const { link, immutableId, loaderIds, fetched } = await openLoaderCache(page);
      const cached = page.locator('#cached-loader-token');
      const immutable = page.locator('#immutable-loader-token');
      const status = page.locator('#loader-navigation-status');
      // Dispatch clicks directly to avoid racing navigation with intent prefetch.
      await link.dispatchEvent('click');
      await expect(cached).not.toBeEmpty();
      await expect(immutable).not.toBeEmpty();
      await expect(status).toHaveText('idle');
      const firstCached = await cached.innerText();
      const firstImmutable = await immutable.innerText();
      const original = await snapshot(page);
      await page.locator('#navigate-parent').click();
      await expect(cached).toHaveCount(0);
      await expect(status).toHaveText('idle');
      expect((await snapshot(page)).signals).toEqual({});
      await link.dispatchEvent('click');
      await expect(cached).toHaveText(firstCached);
      await expect(immutable).toHaveText(firstImmutable);
      await expect(status).toHaveText('idle');
      const recreated = await snapshot(page);
      expect(recreated.signals[immutableId]).not.toBe(original.signals[immutableId]);
      for (let i = 0; i < 2; i++) {
        const previousCached = await cached.innerText();
        const previousImmutable = await immutable.innerText();
        fetched.length = 0;
        await page.locator('#loader-refresh-action').click();
        await expect(page.locator('#loader-action-result')).toHaveText('done');
        await expect(cached).not.toHaveText(previousCached);
        await expect(immutable).not.toHaveText(previousImmutable);
        await expect(status).toHaveText('idle');
        expect(fetched.sort()).toEqual(loaderIds);
      }
    }
  );

  test('cleans up after an interrupted view transition', async ({ page }) => {
    await page.goto(base + '?viewtransition');
    const transitions = await page.evaluate(() => {
      if (!document.startViewTransition) {
        return false;
      }
      const start = document.startViewTransition.bind(document);
      (window as any).__transitions = 0;
      document.startViewTransition = (...args) => {
        (window as any).__transitions++;
        const transition = start(...args);
        return transition;
      };
      return true;
    });
    test.skip(!transitions, 'This browser does not implement view transitions.');
    const held = await holdLoader(page, '**/q-loader-navigation-static-child.*');
    try {
      await page.locator('#navigate-static').click();
      await held.requested;
      await page.locator('#navigate-dynamic').dispatchEvent('click');
      held.release();
      await completed(page, '42/');
      await expect(page).toHaveTitle('child 42 - Qwik');
      expect(await page.evaluate(() => (window as any).__transitions)).toBeGreaterThan(0);
      expect((await snapshot(page)).signals['navigation-static-child']).toBeUndefined();
    } finally {
      held.release();
    }
  });

  test.describe('from the navigation page', () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(base);
      await expect(page).toHaveTitle('parent - Qwik');
    });

    for (const olderFinishesFirst of [true, false]) {
      test(`keeps the latest action state when older finishes ${olderFinishesFirst ? 'first' : 'last'}`, async ({
        page,
      }) => {
        const { requested, releases } = await holdActions(page);
        await page.evaluate(() => {
          (window as any).__completedSubmits = [];
          document.addEventListener(
            'submitcompleted',
            (event) => {
              (window as any).__completedSubmits.push((event as CustomEvent).detail.value.value);
            },
            true
          );
        });
        const input = page.getByRole('textbox', { name: 'Action value' });
        try {
          await input.fill('older');
          await page.locator('#loader-refresh-action').click();
          await requested[0];
          await page.locator('#navigate-static').click();
          await completed(page, 'child/');
          await input.fill('newer');
          await page.locator('#loader-refresh-action').click();
          await requested[1];
          await input.fill('unsent');
          releases[olderFinishesFirst ? 0 : 1]();
          if (olderFinishesFirst) {
            await expect
              .poll(() => page.evaluate(() => (window as any).__completedSubmits))
              .toEqual(['older']);
            await expect(page.locator('#loader-action-status')).toHaveText('running');
            await expect(input).toHaveValue('unsent');
            releases[1]();
          } else {
            await expect(page.locator('#loader-action-value')).toHaveText('newer');
            await input.fill('unsent');
            releases[0]();
          }
          await expect
            .poll(() => page.evaluate(() => (window as any).__completedSubmits.slice().sort()))
            .toEqual(['newer', 'older']);
          await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
          await expect(page.locator('#loader-action-value')).toHaveText('newer');
          await expect(page.locator('#loader-action-status')).toHaveText('idle');
          await expect(input).toHaveValue(olderFinishesFirst ? '' : 'unsent');
        } finally {
          releases.forEach((release) => release());
        }
      });
    }

    for (const responseType of ['data', 'redirect', 'http redirect']) {
      test(`ignores superseded same-page action ${responseType}`, async ({ page }) => {
        if (responseType === 'http redirect') {
          await page.evaluate(() => {
            const fetch = window.fetch.bind(window);
            let first = true;
            window.fetch = async (input, init) => {
              const response = await fetch(input, init);
              if (response.url.includes('qaction=') && first) {
                first = false;
                Object.defineProperties(response, {
                  redirected: { value: true },
                  url: {
                    value: new URL('/qwikrouter-test/loader-navigation/42/', location.href).href,
                  },
                });
              }
              return response;
            };
          });
        }
        const { requested, releases, getCallCount } = await holdActions(page);
        await page.evaluate(() => {
          (window as any).__completedActionCount = 0;
          document.addEventListener(
            'submitcompleted',
            () => {
              (window as any).__completedActionCount++;
            },
            true
          );
        });
        const requests: string[] = [];
        page.on('request', (request) => {
          if (/q-loader-(navigation-parent|lifecycle-layout)\./.test(request.url())) {
            requests.push(request.url());
          }
        });
        const input = page.getByRole('textbox', { name: 'Action value' });
        try {
          await input.fill(responseType === 'redirect' ? 'redirect' : 'older');
          await page.locator('#loader-refresh-action').click();
          await requested[0];
          await input.fill('newer');
          await page.locator('#loader-refresh-action').click();
          releases[0]();
          await requested[1];
          await expect
            .poll(() => page.evaluate(() => (window as any).__completedActionCount))
            .toBe(1);
          await expect(page).toHaveURL(base);
          expect(requests).toEqual([]);
          releases[1]();
          await expect(page.locator('#loader-action-value')).toHaveText('newer');
          await expect(page.locator('#loader-action-status')).toHaveText('idle');
          await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
          await expect
            .poll(() => page.evaluate(() => (window as any).__completedActionCount))
            .toBe(2);
          expect(getCallCount()).toBe(2);
          expect(
            requests.filter((url) => url.includes('q-loader-navigation-parent.'))
          ).toHaveLength(1);
          expect(requests.filter((url) => url.includes('q-loader-lifecycle-layout.'))).toHaveLength(
            1
          );
          await expect(page).toHaveURL(base);
        } finally {
          releases.forEach((release) => release());
        }
      });
    }

    test('rewrites to a layout stop retire source loaders', async ({ page, request }) => {
      const alias = base + 'projekte/';
      const response = await request.get(alias);
      expect(response.status()).toBe(200);
      const failed: string[] = [];
      const requests: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('q-loader-')) {
          requests.push(request.url());
        }
      });
      page.on('response', (response) => {
        if (response.url().includes('q-loader-') && response.status() === 404) {
          failed.push(response.url());
        }
      });
      await snapshot(page);
      await page.evaluate((alias) => (window as any).__navigateLoaderTest(alias), alias);
      await expect(page.locator('h1')).toHaveText(alias);
      await expect(page).toHaveTitle(alias + ' - Qwik');
      await page.waitForLoadState('networkidle');
      const state: Snapshot = await page.evaluate(() => (window as any).__readLoaderState());
      expect(Object.keys(state.signals)).toEqual(['navigation-rewritten']);
      expect(failed).toEqual([]);
      expect(requests).toHaveLength(1);
      expect(requests[0]).toContain('/projekte/q-loader-navigation-rewritten.');
    });

    test('completes both navigation promises when a pending route is superseded', async ({
      page,
    }) => {
      await waitForQwikloader(page);
      await snapshot(page);
      const first = await holdLoader(page, '**/42/q-loader-navigation-dynamic-child.*');
      const second = await holdLoader(page, '**/43/q-loader-navigation-dynamic-child.*');
      const completedNavigations = () => page.evaluate(() => (window as any).__navDone);
      try {
        await page.evaluate(() => {
          (window as any).__navDone = [];
          void (window as any)
            .__navigateLoaderTest('/qwikrouter-test/loader-navigation/42/')
            .then(() => (window as any).__navDone.push('first'));
        });
        await first.requested;
        await page.evaluate(() => {
          void (window as any)
            .__navigateLoaderTest('/qwikrouter-test/loader-navigation/43/')
            .then(() => (window as any).__navDone.push('second'));
        });
        await second.requested;
        await expect.poll(completedNavigations).toEqual(['first']);

        first.release();
        second.release();
        await expect(page).toHaveTitle('child 43 - Qwik');
        await expect.poll(completedNavigations).toEqual(['first', 'second']);
      } finally {
        first.release();
        second.release();
      }
    });

    for (const hash of ['', '#anchor']) {
      const change = hash ? 'a hash change' : 'a repeated navigation';
      test(`${change} waits for the pending page without restarting its loader`, async ({
        page,
      }) => {
        await waitForQwikloader(page);
        await snapshot(page);
        const held = await holdLoader(page, '**/42/q-loader-navigation-dynamic-child.*');
        try {
          await page.locator('#navigate-dynamic').click();
          await held.requested;
          const destination = base + '42/' + hash;
          const repeated = await page.evaluateHandle(
            (url) => ({
              title: (window as any).__navigateLoaderTest(url).then(() => document.title),
            }),
            destination
          );
          await expect(page).toHaveURL(destination);
          held.release();
          await completed(page, '42/');
          expect(await repeated.evaluate((result) => result.title)).toBe('child 42 - Qwik');
          expect(held.bodies).toHaveLength(1);
          await expect(page).toHaveURL(destination);
          const current = await snapshot(page);
          expect(current.signals['navigation-parent']).toBeUndefined();
          await page.goBack();
          await expect(page).toHaveURL(base);
        } finally {
          held.release();
        }
      });
    }

    test('restores the original URL when a route check fails after a hash change', async ({
      page,
    }) => {
      await snapshot(page);
      const child = base + '42/';
      await page.route(routeCheckOf(child), async (route) => {
        await page.waitForURL(child + '#anchor');
        await route.abort();
      });
      const check = page.waitForRequest(routeCheckOf(child));
      await page.evaluate((url) => {
        void (window as any).__navigateLoaderTest(url, { replaceState: true });
      }, child);
      await check;
      await expect(page.locator('#loader-navigation-status')).toHaveText('navigating');
      await page.evaluate((url) => (window as any).__navigateLoaderTest(url), child + '#anchor');
      await expect(page).toHaveURL(base);
    });

    test('a new page can render before superseded route modules arrive', async ({ page }) => {
      let release!: () => void;
      let started!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const requested = new Promise<void>((resolve) => {
        started = resolve;
      });
      await page.route('**/build/*.js', async (route) => {
        const response = await route.fetch();
        if ((await response.text()).includes('navigation-dynamic-child')) {
          started();
          await gate;
        }
        await route.fulfill({ response });
      });
      try {
        await page.locator('#navigate-dynamic').click();
        await requested;
        await page.locator('#navigate-static').click();
        await completed(page, 'child/');
        await expect(page).toHaveTitle('static child - Qwik');
      } finally {
        release();
        await page.unrouteAll({ behavior: 'wait' });
      }
    });

    test('a new page can render before an old action returns', async ({ page }) => {
      await snapshot(page);
      const held = await holdLoader(page, '**/*qaction=*');
      try {
        await page.locator('#loader-refresh-action').click();
        await held.requested;
        await page.locator('#navigate-dynamic').click();
        await expect(page).toHaveTitle('child 42 - Qwik');
      } finally {
        held.release();
      }
    });

    test('layout-stop routes remove inherited layout loaders', async ({ page }) => {
      await snapshot(page);
      const failed: string[] = [];
      page.on('response', (response) => {
        if (response.status() === 404 && response.url().includes('q-loader-')) {
          failed.push(response.url());
        }
      });
      await page.locator('#navigate-static').click();
      await completed(page, 'child/');
      await page.evaluate(() => {
        void (window as any).__navigateLoaderTest('/qwikrouter-test/loader-navigation/isolated/');
      });
      await expect(page.locator('h1')).toHaveText('Isolated page');
      await page.waitForLoadState('networkidle');
      expect(failed).toEqual([]);
      const current = await page.evaluate(() => (window as any).__readLoaderState());
      expect(current.signals['lifecycle-layout']).toBeUndefined();
    });

    test('named layout loaders stay scoped to the selected layout chain', async ({ page }) => {
      const first = await snapshot(page);
      expect(first.signals['lifecycle-selected']).toBeUndefined();
      await page.evaluate(() =>
        (window as any).__navigateLoaderTest('/qwikrouter-test/loader-navigation/selected/')
      );
      await expect(page.locator('#selected-layout-value')).toHaveText('selected layout');
      const selected = await page.evaluate(() => (window as any).__readLoaderState());
      expect(selected.signals['lifecycle-selected']).toBeDefined();
      expect(selected.signals['lifecycle-layout']).toBeUndefined();
      await page.evaluate(() =>
        (window as any).__navigateLoaderTest('/qwikrouter-test/loader-navigation/child/')
      );
      await expect(page).toHaveTitle('static child - Qwik');
      const child = await snapshot(page);
      expect(child.signals['lifecycle-selected']).toBeUndefined();
    });

    test('keeps the SSR page URL before destination modules finish loading', async ({ page }) => {
      let started!: () => void;
      let release!: () => void;
      const requested = new Promise<void>((resolve) => {
        started = resolve;
      });
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route('**/build/*.js', async (route) => {
        const response = await route.fetch();
        const source = await response.text();
        if (source.includes('navigation-dynamic-child')) {
          started();
          await gate;
        }
        await route.fulfill({ response });
      });
      try {
        await page.locator('#navigate-dynamic').click();
        await requested;
        await expect(page).toHaveURL(/loader-navigation\/42\//);
        const refreshed = page.waitForResponse((response) =>
          response.url().includes('q-loader-navigation-parent.')
        );
        await page.locator('#refresh-parent-loader').dispatchEvent('click');
        expect((await refreshed).status()).toBe(200);
      } finally {
        release();
      }
      await completed(page, '42/');
    });

    for (const responseType of ['data', 'http redirect']) {
      test(`ignores stale action ${responseType} after navigation`, async ({ page }) => {
        if (responseType === 'http redirect') {
          await page.evaluate(() => {
            const fetch = window.fetch.bind(window);
            window.fetch = async (input, init) => {
              const response = await fetch(input, init);
              if (response.url.includes('qaction=')) {
                Object.defineProperties(response, {
                  redirected: { value: true },
                  url: {
                    value: new URL('/qwikrouter-test/loader-navigation/child/', location.href).href,
                  },
                });
              }
              return response;
            };
          });
        }
        const held = await holdLoader(page, '**/*qaction=*');
        const requests: string[] = [];
        page.on('request', (request) => {
          if (request.url().includes('q-loader-navigation-parent.')) {
            requests.push(request.url());
          }
        });
        try {
          await page.locator('#loader-refresh-action').click();
          await held.requested;
          await page.locator('#navigate-dynamic').click();
          await expect(page).toHaveURL(/loader-navigation\/42\//);
          requests.length = 0;
          held.release();
          await held.finished;
          await completed(page, '42/');
          await page.waitForLoadState('networkidle');
          expect(requests).toEqual([]);
          const current = await snapshot(page);
          expect(current.signals['navigation-parent']).toBeUndefined();
          expect(current.signals['navigation-dynamic-child']).toBeDefined();
          await expect(page).toHaveTitle('child 42 - Qwik');
          await expect(page.locator('#loader-action-status')).toHaveText('idle');
        } finally {
          held.release();
        }
      });
    }

    test('keeps the layout loader when only an ignored search parameter changes', async ({
      page,
    }) => {
      await waitForQwikloader(page);
      const first = await snapshot(page);
      const token = await page.locator('#shared-loader-token').innerText();
      const meta = page.locator('meta[name="lifecycle-token"]');
      const previous = await meta.getAttribute('content');
      const url = base + '?view=details';
      await page.evaluate((url) => (window as any).__navigateLoaderTest(url), url);
      await expect(page).toHaveURL(url);
      const current = await snapshot(page);
      expect(current.signals).toEqual(first.signals);
      await expect(meta).not.toHaveAttribute('content', previous!);
      await expect(page.locator('#shared-loader-token')).toHaveText(token);
    });

    test('keeps layout state and retires only loaders that leave the page', async ({ page }) => {
      await waitForQwikloader(page);
      const first = await snapshot(page);
      await page.locator('#remove-loader-consumer').click();
      const consumer = page.locator('#extra-loader-consumer');
      await expect(consumer).toHaveCount(0);
      await page.locator('#save-parent-loader').click();
      await page.waitForFunction(() => (window as any).__savedParentLoader);
      await page.locator('#navigate-dynamic').click();
      await completed(page, '42/');
      await expect(consumer).toHaveCount(0);
      const child = await snapshot(page);
      const expected = Object.keys(first.signals).filter((id) => id !== 'navigation-parent');
      expect(Object.keys(child.signals).sort()).toEqual(
        [...expected, 'navigation-dynamic-child'].sort()
      );
      expect(child.signals['lifecycle-layout']).toBe(first.signals['lifecycle-layout']);
      expect(child.paths).toEqual(Object.keys(child.signals).sort());

      const requests: string[] = [];
      page.on('request', (request) => requests.push(request.url()));
      await page.evaluate(async () => {
        const signal = (window as any).__savedParentLoader;
        signal.invalidate(true);
        await signal.promise();
      });
      await snapshot(page);
      expect(requests.filter((url) => url.includes('/q-loader-'))).toEqual([]);

      await page.locator('#navigate-parent').click();
      await completed(page, '');
      await expect(consumer).toHaveCount(0);
      const returned = await snapshot(page);
      expect(Object.keys(returned.signals).sort()).toEqual(Object.keys(first.signals).sort());
      expect(returned.signals['navigation-parent']).not.toBe(first.signals['navigation-parent']);
      expect(returned.signals['lifecycle-layout']).toBe(first.signals['lifecycle-layout']);
    });

    test('keeps the original loaders when a blocking loader redirects to an offline page', async ({
      page,
    }) => {
      await waitForQwikloader(page);
      const original = await snapshot(page);
      const check = routeCheckOf(base + 'child/');
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      await page.route(check, async (route) => {
        await gate;
        await route.abort();
      });
      try {
        const redirected = page.waitForRequest(check);
        await page.locator('#navigate-old-redirect').click();
        await redirected;
        const current = await snapshot(page);
        expect(current.signals).toEqual(original.signals);
        expect(current.paths).toEqual(original.paths);
      } finally {
        release();
      }
      await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
      await expect(page).toHaveURL(base);
      await expect(page.locator('#shared-loader-path')).toHaveText(base);
      expect((await snapshot(page)).signals).toEqual(original.signals);
    });

    test('finishes navigation when a guard prevents a loader redirect', async ({ page }) => {
      await waitForQwikloader(page);
      const original = await snapshot(page);
      await page.locator('#block-loader-navigation').click();
      await expect(page.locator('#block-loader-navigation')).toHaveText('blocked');
      await page.evaluate((target) => {
        const original = window.fetch.bind(window);
        window.fetch = (input, init) =>
          String(input).includes('q-loader-navigation-static-child.')
            ? Promise.resolve(Response.redirect(target))
            : original(input, init);
      }, base + '42/');
      await page.locator('#navigate-static').click();
      await expect(page.locator('#blocked-loader-navigation')).toHaveText('1');
      await completed(page, 'child/');
      await expect(page).toHaveURL(base);
      expect((await snapshot(page)).signals).toEqual(original.signals);
    });

    test('redirects before a resumed shared loader has a client value', async ({ page }) => {
      await page.locator('#navigate-old-redirect').click();
      await expect(page).toHaveURL(base + 'child/');
      await expect(page.locator('#shared-loader-path')).toHaveText(base + 'child/');
      await expect(page.locator('#shared-loader-token')).not.toBeEmpty();
      await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
    });

    for (const oldPath of ['42', 'redirect']) {
      test(`ignores the late ${oldPath === '42' ? 'value' : 'redirect'} of the same loader`, async ({
        page,
      }) => {
        const needle = `${base}${oldPath}/q-loader-navigation-dynamic-child.`;
        await ignoreAbort(page, needle);
        const requested = page.waitForRequest((request) => request.url().includes(needle));
        const held = await holdLoader(page, '**/*q-loader-*', `${base}${oldPath}/`);
        try {
          await page
            .locator(oldPath === '42' ? '#navigate-dynamic' : '#navigate-old-redirect')
            .click();
          await requested;
          await held.requested;
          await expect(page).toHaveURL(`${base}${oldPath}/`);
          await page.locator('#navigate-next-dynamic').click();
          await expect(page).toHaveURL(base + '43/');
          held.release();
          await held.finished;
          await completed(page, '43/');
          await expect(page).toHaveTitle('child 43 - Qwik');
          await expect(page.locator('#dynamic-loader-value')).toHaveText('child 43');
          const state = await snapshot(page);
          expect(state.signals['navigation-static-child']).toBeUndefined();
          expect(state.signals['navigation-dynamic-child']).toBeDefined();
        } finally {
          held.release();
        }
      });
    }

    test('refreshes a shared loader read only by a retained layout task', async ({ page }) => {
      await waitForQwikloader(page);
      const task = page.locator('#extra-loader-consumer');
      const initial = await task.innerText();
      await page.locator('#hide-loader-value').click();
      await expect(page.locator('#shared-loader-token')).toHaveCount(0);
      await page.locator('#navigate-static').click();
      await completed(page, 'child/');
      await expect(page.locator('#shared-loader-token')).toHaveCount(0);
      await expect(task).not.toHaveText(initial);
      const current = await task.innerText();
      const refresh = page.waitForRequest(loaderRequests('lifecycle-layout'));
      await page.locator('#refresh-shared-loader').click();
      expect(loaderPagePath(await refresh)).toBe(base + 'child/');
      await expect(task).not.toHaveText(current);
    });

    test('keeps a shared request alive when one consumer disappears', async ({ page }) => {
      const token = await page.locator('#shared-loader-token').textContent();
      const before = await snapshot(page);
      const failed: string[] = [];
      page.on('requestfailed', (request) => failed.push(request.url()));
      const held = await holdLoader(page, '**/q-loader-lifecycle-layout.*');
      try {
        await page.locator('#refresh-shared-loader').click();
        await held.requested;
        await page.locator('#remove-loader-consumer').click();
        await expect(page.locator('#extra-loader-consumer')).toHaveCount(0);
        held.release();
        await held.finished;
        await expect(page.locator('#shared-loader-token')).not.toHaveText(token!);
        expect(failed.filter((url) => url.includes('q-loader-lifecycle-layout.'))).toEqual([]);
        expect((await snapshot(page)).signals['lifecycle-layout']).toBe(
          before.signals['lifecycle-layout']
        );
      } finally {
        held.release();
      }
    });

    test('finishes the allowed navigation when a later navigation is prevented', async ({
      page,
    }) => {
      const held = await holdLoader(page, '**/q-loader-navigation-static-child.*');
      try {
        await page.locator('#block-loader-navigation').click();
        await expect(page.locator('#block-loader-navigation')).toHaveText('blocked');
        await page.locator('#navigate-static').click();
        await held.requested;
        await page.locator('#navigate-dynamic').click();
        await page.waitForFunction(() => (window as any).__blockedLoaderNavigation);
        held.release();
        await completed(page, 'child/');
        await expect(page).toHaveTitle('static child - Qwik');
        expect((await snapshot(page)).signals['navigation-dynamic-child']).toBeUndefined();
      } finally {
        held.release();
      }
    });

    test('cancels a navigation when its confirmation disappears and asks the new page on retry', async ({
      page,
    }) => {
      await waitForQwikloader(page);
      await snapshot(page);
      const held = await holdLoader(page, loaderRequests('navigation-static-child'));
      try {
        await page.locator('#navigate-static').click();
        await held.requested;
        await page.evaluate((dest) => {
          const probe = (window as any).__loaderProbe;
          probe.attempts = [];
          probe.guard = (from: string, url?: URL) => {
            if (url?.pathname !== dest) {
              return false;
            }
            probe.attempts.push(from);
            if (from === 'parent') {
              return new Promise<boolean>((resolve) => (probe.leaveParent = resolve));
            }
            return true;
          };
          void (window as any).__navigateLoaderTest(dest).then(() => (probe.finished = true));
        }, base + '42/');
        await page.waitForFunction(() => !!(window as any).__loaderProbe.leaveParent);
      } finally {
        held.release();
      }
      await completed(page, 'child/');
      await expect(page.locator('#loader-static-child')).toHaveCount(0);
      await page.waitForFunction(() => (window as any).__loaderProbe.finished);
      await expect(page).toHaveURL(base + 'child/');
      await page.evaluate(() => (window as any).__loaderProbe.leaveParent(false));
      await expect(page.locator('#loader-parent')).toBeVisible();
      await expect(page).toHaveURL(base + 'child/');
      const attempts = () => page.evaluate(() => (window as any).__loaderProbe.attempts);
      expect(await attempts()).toEqual(['parent']);

      await page.locator('#navigate-dynamic').click();
      await completed(page, '42/');
      expect(await attempts()).toEqual(['parent', 'child']);
      await expect(page).toHaveURL(base + 'child/');
      await expect(page.locator('#loader-parent')).toBeVisible();
    });

    test('keeps current action results when an earlier loader response arrives', async ({
      page,
    }) => {
      await page.locator('#navigate-dynamic').click();
      await completed(page, '42/');
      await ignoreAbort(page, 'q-loader-navigation-dynamic-child.');
      const held = await holdLoader(page, '**/42/q-loader-navigation-dynamic-child.*');
      try {
        await page.locator('#navigate-next-dynamic').click();
        await completed(page, '43/');
        await page.locator('#navigate-dynamic').click();
        await held.requested;
        const staleToken = held.bodies[0].match(/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}/)![0];
        const posted = page.waitForRequest('**/*qaction=*');
        await page.locator('#loader-refresh-action').click();
        expect(new URL((await posted).url()).pathname).toBe(base + '43/');
        held.release();
        await held.finished;
        await expect(page.locator('#loader-action-result')).toHaveText('done');
        await expect(page.locator('#dynamic-loader-value')).toHaveText('child 43');
        await expect(page.locator('#dynamic-loader-token')).not.toHaveText(staleToken);
        await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
      } finally {
        held.release();
      }
    });

    test('keeps the parent interactive until the child data is ready', async ({ page }) => {
      await waitForQwikloader(page);
      const original = await snapshot(page);
      const token = await page.locator('#shared-loader-token').innerText();
      const layout = page.locator('#shared-loader-path, #shared-loader-token');
      const taskToken = page.locator('#extra-loader-consumer');
      const details = page.locator('#loader-details');
      const requests: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('/q-loader-lifecycle-layout.')) {
          requests.push(loaderPagePath(request));
        }
      });
      const child = await holdChildData(page);
      try {
        const [refresh] = await Promise.all([
          page.waitForResponse(loaderRequests('navigation-parent')),
          page.locator('#refresh-parent-loader').click(),
        ]);
        expect(loaderPagePath(refresh.request())).toBe(base);
        await expect(page).toHaveTitle('parent - Qwik');
        await child.showDetails();
        await expect(details).toHaveText(token);
        await expect(taskToken).toHaveText(token);
        expect(await layout.allTextContents()).toEqual([base, token]);
        await child.checkLayoutReads(token);
        const shared = page.waitForRequest(loaderRequests('lifecycle-layout'));
        await page.locator('#refresh-shared-loader').click();
        expect(loaderPagePath(await shared)).toBe(base);
        await expect(page.locator('#shared-loader-path')).toHaveText(base);
        const visible = await snapshot(page);
        expect(visible.signals).toEqual(original.signals);
        expect(visible.paths).toEqual(original.paths);
      } finally {
        child.release();
      }
      await completed(page, '42/');
      const first = await child.firstRead();
      expect(first).not.toBe(token);
      await expect(layout).toHaveText([base + '42/', first]);
      await expect(details).toHaveText(first);
      await expect(taskToken).toHaveText(first);
      await expect(page).toHaveTitle('child 42 - Qwik');
      const current = await snapshot(page);
      expect(await child.sameLayoutSignal()).toBe(true);
      expect(current.signals['lifecycle-layout']).toBe(original.signals['lifecycle-layout']);
      expect(requests).toEqual([base + '42/', base]);
      requests.length = 0;
      const childToken = page.locator('#refresh-shared-from-child');
      await expect(childToken).toHaveText(first);
      for (const button of [page.locator('#refresh-shared-loader'), childToken]) {
        const previous = await childToken.innerText();
        await button.click();
        await expect(childToken).not.toHaveText(previous);
        const refreshed = await childToken.innerText();
        await expect(layout).toHaveText([base + '42/', refreshed]);
        await expect(taskToken).toHaveText(refreshed);
        expect(requests).toEqual([base + '42/']);
        requests.length = 0;
      }
      const previous = await childToken.innerText();
      await page.locator('#navigate-next-dynamic').click();
      await completed(page, '43/');
      await expect(page).toHaveTitle('child 43 - Qwik');
      await expect(childToken).not.toHaveText(previous);
      const next = await childToken.innerText();
      await expect(layout).toHaveText([base + '43/', next]);
      await expect(taskToken).toHaveText(next);
      expect((await snapshot(page)).signals).toEqual(current.signals);
      expect(await child.sameLayoutSignal()).toBe(true);
      expect(requests).toEqual([base + '43/']);
      requests.length = 0;
      const refreshed = await child.refreshOriginal();
      expect(refreshed).not.toBe(next);
      await expect(layout).toHaveText([base + '43/', refreshed]);
      await expect(taskToken).toHaveText(refreshed);
      await expect(childToken).toHaveText(refreshed);
      expect(requests).toEqual([base + '43/']);

      // Revisit with the child component already loaded.
      await page.evaluate((url) => (window as any).__navigateLoaderTest(url), base);
      const parent = await child.refreshOriginal();
      const read = await page.evaluate(async (url) => {
        const probe = (window as any).__loaderProbe;
        delete probe.firstChildRead;
        await (window as any).__navigateLoaderTest(url);
        return probe.firstChildRead;
      }, base + '42/');
      const tokenAfterReturn = await childToken.innerText();
      expect(tokenAfterReturn).not.toBe(parent);
      expect(read).toEqual({
        routePath: base + '42/',
        pathname: base + '42/',
        token: tokenAfterReturn,
      });
    });

    test('ignores a late parent refresh redirect while loading child data', async ({ page }) => {
      await waitForQwikloader(page);
      await snapshot(page);
      const visited: string[] = [];
      page.on('framenavigated', (frame) => visited.push(new URL(frame.url()).pathname));
      let hold!: (route: Route) => void;
      const requested = new Promise<Route>((resolve) => (hold = resolve));
      await page.route(loaderRequests('lifecycle-layout'), (route) =>
        loaderPagePath(route.request()) === base ? hold(route) : route.continue()
      );
      await page.locator('#refresh-shared-loader').click();
      const refresh = await requested;
      const child = await holdChildData(page);
      try {
        const url = refresh
          .request()
          .url()
          .replace('q-loader-lifecycle-layout.', 'redirect/q-loader-navigation-dynamic-child.');
        await refresh.fulfill({ response: await refresh.fetch({ url }) });
        expect((await refresh.request().response())?.headers()['x-qwik-redirect']).toBe('1');
        await page.evaluate(() => (window as any).__sharedLoader.promise());
        expect(new URL(page.url()).pathname).toBe(base + '42/');
      } finally {
        child.release();
      }
      await completed(page, '42/');
      await expect(page).toHaveURL(base + '42/');
      await expect(page.locator('#shared-loader-token')).toHaveText(await child.firstRead());
      expect(visited).not.toContain(base + 'child/');
    });

    test('keeps the parent when a later route check fails before child data arrives', async ({
      page,
    }) => {
      await waitForQwikloader(page);
      const { signals, paths } = await snapshot(page);
      const token = await page.locator('#shared-loader-token').innerText();
      const layout = page.locator('#shared-loader-path, #shared-loader-token');
      const check = routeCheckOf(base + 'child/');
      await page.route(check, (route) => route.abort());
      await ignoreAbort(page, 'q-loader-navigation-dynamic-child.');
      const child = await holdChildData(page);
      try {
        const request = page.waitForRequest(check);
        await page.evaluate((url) => (window as any).__navigateLoaderTest(url), base + 'child/');
        expect(await (await request).response()).toBeNull();
        await expect(page).toHaveURL(base);
        expect(await page.evaluate(() => (window as any).__readLoaderState())).toEqual({
          signals,
          paths,
        });
        expect(await layout.allTextContents()).toEqual([base, token]);
        await child.showDetails();
        await child.checkLayoutReads(token);
      } finally {
        child.release();
      }
      await child.finished;
      await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
      await expect(page).toHaveURL(base);
      await expect(layout).toHaveText([base, token]);
      await expect(page.locator('#refresh-shared-from-child')).toHaveCount(0);
      expect((await snapshot(page)).signals).toEqual(signals);
      expect(
        await page.evaluate(() => (window as any).__loaderProbe.firstChildRead)
      ).toBeUndefined();
    });

    test('keeps the parent loader when a submission fails while loading child data', async ({
      page,
    }) => {
      await waitForQwikloader(page);
      await snapshot(page);
      const token = await page.locator('#shared-loader-token').innerText();
      const layout = page.locator('#shared-loader-path, #shared-loader-token');
      const requests: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('/q-loader-') && loaderPagePath(request) === base) {
          requests.push(request.url());
        }
      });
      await page.route('**/*qaction=*', (route) => route.abort());
      await page.evaluate(() => {
        (window as any).__onActionFailed = () => ((window as any).__actionFailed = true);
      });
      const child = await holdChildData(page);
      try {
        expect(await layout.allTextContents()).toEqual([base, token]);
        await child.showDetails();
        const submitted = page.waitForRequest('**/*qaction=*');
        await page.locator('#loader-refresh-action').click();
        const post = await submitted;
        expect(post.method()).toBe('POST');
        expect(new URL(post.url()).pathname).toBe(base);
        await page.waitForFunction(() => (window as any).__actionFailed);
        expect(await layout.allTextContents()).toEqual([base, token]);
        await child.checkLayoutReads(token);
      } finally {
        child.release();
      }
      await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
      await expect(page).toHaveURL(base);
      await expect(page).toHaveTitle('parent - Qwik');
      await expect(layout).toHaveText([base, token]);
      await expect(page.locator('#loader-details')).toHaveText(token);
      await snapshot(page);
      expect(await child.sameLayoutSignal()).toBe(true);
      expect(requests).toEqual([]);
      const refresh = page.waitForRequest(loaderRequests('lifecycle-layout'));
      await page.locator('#refresh-shared-loader').click();
      expect(loaderPagePath(await refresh)).toBe(base);
      await expect(page.locator('#shared-loader-token')).not.toHaveText(token);
      await expect(layout).toHaveText([base, /\S/]);
      expect(requests).toHaveLength(1);
    });

    test('nav() opens another page right after a page that did not answer', async ({ page }) => {
      await waitForQwikloader(page);
      await snapshot(page);
      await page.route(routeCheckOf(base + '43/'), (route) => route.abort());

      await page.evaluate(async (base) => {
        const nav = (window as any).__navigateLoaderTest;
        await nav(base + '43/');
        await nav(base + '42/');
      }, base);

      await expect(page).toHaveURL(base + '42/');
      await expect(page).toHaveTitle('child 42 - Qwik');
      await page.goBack();
      await expect(page).toHaveURL(base);
    });

    test('nav() settles when a newer nav() cancels its step back', async ({ page }) => {
      await waitForQwikloader(page);
      await snapshot(page);
      await page.route(routeCheckOf(base + '43/'), (route) => route.abort());
      await page.evaluate((base) => {
        // Firefox drops the step back when another page is pushed before it ends.
        history.back = history.go = () => ((window as any).__steppedBack = true);
        (window as any).__failedNav = (window as any).__navigateLoaderTest(base + '43/');
      }, base);
      await page.waitForFunction(() => (window as any).__steppedBack);

      await page.evaluate((base) => (window as any).__navigateLoaderTest(base + '42/'), base);

      await page.evaluate(() => (window as any).__failedNav);
      await expect(page).toHaveURL(base + '42/');
    });

    test('ignores the redirect of a form when a newer page still renders and another link fails', async ({
      page,
    }) => {
      const rendering = '/qwikrouter-test/server-checks/render/next/';
      await waitForQwikloader(page);
      await snapshot(page);
      const redirects: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes(base + '42/')) {
          redirects.push(request.url());
        }
      });
      const form = await holdLoader(page, '**/*qaction=*');
      await page.getByLabel('Action value').fill('redirect');
      await page.locator('#loader-refresh-action').click();
      await form.requested;
      await page.evaluate((url) => {
        const w = window as any;
        w.__holdRender = () => new Promise<void>((resolve) => (w.__release = resolve));
        w.__navigateLoaderTest(url);
      }, rendering);
      await page.waitForFunction(() => (window as any).__release);
      await page.route(routeCheckOf(base + '43/'), (route) => route.abort());
      await page.evaluate((url) => (window as any).__navigateLoaderTest(url), base + '43/');

      form.release();
      await form.finished;
      await expect(page.locator('#loader-action-status')).toHaveText('idle');
      await page.evaluate(() => (window as any).__release());

      await expect(page.locator('#next-page')).toBeVisible();
      await expect(page).toHaveURL(rendering);
      expect(redirects).toEqual([]);
    });

    test('Back skips a page that redirected on nav() before it showed', async ({ page }) => {
      const rendering = '/qwikrouter-test/server-checks/render/next/';
      await waitForQwikloader(page);
      await snapshot(page);
      await page.evaluate((url) => {
        const w = window as any;
        w.__holdRender = () => new Promise<void>((resolve) => (w.__release = resolve));
        w.__navigateLoaderTest(url);
      }, rendering);
      await page.waitForFunction(() => (window as any).__release);
      await page.route(routeCheckOf(rendering), (route) =>
        route.fulfill({ json: { r: base + '42/' } })
      );

      await page.evaluate(() => (window as any).__navigateLoaderTest());

      await expect(page).toHaveURL(base + '42/');
      await expect(page).toHaveTitle('child 42 - Qwik');
      await page.goBack();
      await expect(page).toHaveURL(base);
    });

    for (const first of ['link', 'form'] as const) {
      test(`finishes a form after a link clicked meanwhile fails, with the ${first} answered first`, async ({
        page,
      }) => {
        await waitForQwikloader(page);
        const token = await page.locator('#shared-loader-token').innerText();
        const head = page.locator('meta[name="lifecycle-token"]');
        const headToken = (await head.getAttribute('content'))!;
        await page.evaluate(() => {
          // Let the form's answer arrive before the step back ends.
          const go = history.go.bind(history);
          history.go = (delta) => {
            (window as any).__steppedBack = false;
            setTimeout(() => go(delta), 500);
          };
          history.back = () => history.go(-1);
          window.addEventListener('popstate', () => ((window as any).__steppedBack = true));
        });
        const submitAndFailLink = async (value: string) => {
          const form = await holdLoader(page, '**/*qaction=*');
          const check = new Promise<Route>((resolve) =>
            page.route(routeCheckOf(base + '43/'), resolve, { times: 1 })
          );
          await page.getByLabel('Action value').fill(value);
          await page.locator('#loader-refresh-action').click();
          await form.requested;
          await page.locator('#navigate-next-dynamic').click();
          const link = await check;
          if (first === 'form') {
            form.release();
            await expect(page.locator('#loader-action-status')).toHaveText('idle');
          }
          await link.abort();
          await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
          form.release();
          await form.finished;
          await page.waitForFunction(() => (window as any).__steppedBack);
        };

        await submitAndFailLink('saved');
        await expect(page.locator('#loader-action-value')).toHaveText('saved');
        await expect(page.locator('#shared-loader-token')).not.toHaveText(token);
        await expect(head).not.toHaveAttribute('content', headToken);
        await expect(page).toHaveURL(base);

        await page.unroute('**/*qaction=*');
        await submitAndFailLink('redirect');
        await expect(page).toHaveURL(base + '42/');
        await expect(page).toHaveTitle('child 42 - Qwik');
      });
    }

    test('refreshes the shared loader for the visible page when Back fails', async ({ page }) => {
      await waitForQwikloader(page);
      const original = await snapshot(page);
      const held = await holdLoader(page, loaderRequests('navigation-dynamic-child'));
      try {
        await page.locator('#navigate-dynamic').click();
        await held.requested;
        expect((await snapshot(page)).signals).toEqual(original.signals);
        await page.route(routeCheckOf(base), (route) => route.abort());

        await page.goBack();
        await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
        await expect(page).toHaveURL(base);

        const refresh = page.waitForRequest(loaderRequests('lifecycle-layout'));
        await page.locator('#refresh-shared-loader').click();
        expect(loaderPagePath(await refresh)).toBe(base);
        await expect(page.locator('#shared-loader-path')).toHaveText(base);
        expect((await snapshot(page)).signals).toEqual(original.signals);
      } finally {
        held.release();
      }
    });

    test('keeps loader data and registry correct across back and forward', async ({ page }) => {
      await page.locator('#navigate-dynamic').click();
      await completed(page, '42/');
      await page.locator('#navigate-next-dynamic').click();
      await completed(page, '43/');
      await expect(page).toHaveTitle('child 43 - Qwik');
      await page.goBack();
      await expect(page.locator('#dynamic-loader-value')).toHaveText('child 42');
      await expect(page).toHaveTitle('child 42 - Qwik');
      await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
      await page.goBack();
      await expect(page).toHaveTitle('parent - Qwik');
      await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
      expect((await snapshot(page)).signals['navigation-dynamic-child']).toBeUndefined();
      await page.goForward();
      await expect(page.locator('#dynamic-loader-value')).toHaveText('child 42');
      await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
      expect((await snapshot(page)).signals['navigation-parent']).toBeUndefined();
    });

    test('keeps the original loaders before falling back after a module failure', async ({
      page,
    }) => {
      const original = await snapshot(page);
      const manifest: QwikManifest = await (
        await page.request.get('/qwikrouter-test/q-manifest.json')
      ).json();
      const routeModule = Object.keys(manifest.bundles).find((file) =>
        manifest.bundles[file].origins?.includes('src/routes/loader-navigation/[id]/index.tsx')
      );
      expect(routeModule).toBeDefined();
      let failedModule = false;
      await page.route(
        `**/build/${routeModule}`,
        async (route) => {
          failedModule = true;
          await route.fulfill({
            contentType: 'text/javascript',
            body: "throw new Error('test route module failure');",
          });
        },
        { times: 1 }
      );
      const child = await holdLoader(page, '**/q-loader-navigation-static-child.*');
      let record!: (value: Snapshot) => void;
      const restoredState = new Promise<Snapshot>((resolve) => (record = resolve));
      await page.exposeFunction('recordRestoredLoaders', record);
      await page.evaluate(() => {
        window.addEventListener('beforeunload', () => {
          (window as any).recordRestoredLoaders((window as any).__readLoaderState());
        });
      });
      try {
        await page.locator('#navigate-static').click();
        await child.requested;
        await page.locator('#navigate-dynamic').click();
        const restored = await restoredState;
        expect(failedModule).toBe(true);
        expect(restored.signals).toEqual(original.signals);
        expect(restored.paths).toEqual(original.paths);
        child.release();
        await expect(page).toHaveTitle('child 42 - Qwik');
        await expect(page.locator('#dynamic-loader-value')).toHaveText('child 42');
        await expect(page.locator('#loader-navigation-status')).toHaveText('idle');
      } finally {
        child.release();
        await page.unrouteAll({ behavior: 'wait' });
      }
    });
  });
});
