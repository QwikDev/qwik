import { expect, test } from '@playwright/test';

test.describe('loaders', () => {
  test.describe('mpa', () => {
    test.use({ javaScriptEnabled: false });
    tests();
  });

  test.describe('spa', () => {
    test.use({ javaScriptEnabled: true });
    tests();

    test('nav() refreshes a retained loader after a hash link', async ({ page }) => {
      const token = page.locator('#search-cache-token');
      // Link keeps this attribute until its navigation settles.
      const navigating = page.locator('[data-navigating]');
      await page.goto('/qwikrouter-test/loaders/search-cache/alpha/?keep=one&noise=first');
      await page.waitForFunction(() => !!(window as any)._qwikEv?.roots);
      const firstToken = await token.innerText();

      await page.locator('#link-search-cache-alpha-second').click();
      await expect(page).toHaveURL(/noise=second$/);
      await expect(navigating).toHaveCount(0);
      await expect(token).toHaveText(firstToken);

      await page.locator('#link-search-cache-hash').click();
      await expect(page).toHaveURL(/noise=second#details$/);
      await expect(navigating).toHaveCount(0);
      await expect(token).toHaveText(firstToken);

      await page.locator('#search-cache-refresh').click();
      await expect(token).not.toHaveText(firstToken);
    });

    for (const child of [
      { link: 'static', path: 'child', title: 'static child' },
      { link: 'dynamic', path: '42', title: 'child 42' },
    ]) {
      test(`only fetches destination loaders when navigating to a ${child.link} child and back`, async ({
        page,
      }) => {
        const requests: string[] = [];
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto('/qwikrouter-test/loader-navigation/');
        await expect(page).toHaveTitle('parent - Qwik');
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => ((window as any).__loaderNavigationMarker = true));
        page.on('request', (request) => {
          if (request.url().includes('/q-loader-navigation-')) {
            requests.push(new URL(request.url()).pathname);
          }
        });

        for (let visit = 0; visit < 2; visit++) {
          requests.length = 0;
          await page.locator(`#loader-${child.link}-child`).click();
          await page.waitForURL(`**/loader-navigation/${child.path}/`);
          await expect(page).toHaveTitle(`${child.title} - Qwik`);
          await page.waitForLoadState('networkidle');
          expect(requests).toHaveLength(1);
          expect(requests[0]).toContain(`/q-loader-navigation-${child.link}-child.`);
          await page.locator('#inspect-loader-state').click();
          await expect(page.locator('#loader-state')).toContainText(
            `navigation-${child.link}-child`
          );
          await expect(page.locator('#loader-state')).not.toContainText('navigation-parent');
          await expect(page.locator('#shared-loader-path')).toHaveText(
            `/qwikrouter-test/loader-navigation/${child.path}/`
          );

          requests.length = 0;
          await page.locator('#loader-parent').click();
          await page.waitForURL('**/loader-navigation/');
          await expect(page).toHaveTitle('parent - Qwik');
          await page.waitForLoadState('networkidle');
          expect(requests).toHaveLength(1);
          expect(requests[0]).toContain('/q-loader-navigation-parent.');
          await page.locator('#inspect-loader-state').click();
          await expect(page.locator('#loader-state')).not.toContainText(
            `navigation-${child.link}-child`
          );
        }

        expect(await page.evaluate(() => (window as any).__loaderNavigationMarker)).toBe(true);
        expect(errors).toEqual([]);
      });
    }

    for (const destination of ['dynamic', 'parent']) {
      test(`retires abandoned loaders on rapid navigation to ${destination}`, async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto('/qwikrouter-test/loader-navigation/');
        await expect(page).toHaveTitle('parent - Qwik');
        await page.locator('#remove-loader-consumer').click();
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route('**/q-loader-navigation-static-child.*', async (route) => {
          const response = await route.fetch();
          await gate;
          await route.fulfill({ response });
        });
        const started = page.waitForRequest('**/q-loader-navigation-static-child.*');
        await page.locator('#navigate-static').click();
        await started;
        await page.locator(`#navigate-${destination}`).click();
        await expect(page).toHaveTitle(
          destination === 'parent' ? 'parent - Qwik' : 'child 42 - Qwik'
        );
        await expect(page.locator('#completed-loader-navigation')).toHaveText(
          `/qwikrouter-test/loader-navigation/${destination === 'parent' ? '' : '42/'}`
        );
        release();
        await page.waitForLoadState('networkidle');
        await page.locator('#inspect-loader-state').click();
        await expect(page.locator('#loader-state')).not.toContainText('navigation-static-child');
        await expect(page.locator('#shared-loader-path')).toHaveText(
          `/qwikrouter-test/loader-navigation/${destination === 'parent' ? '' : '42/'}`
        );
        expect(errors).toEqual([]);
      });
    }

    test('updates head after a hash-only navigation and manual loader refresh', async ({
      page,
    }) => {
      await page.goto('/qwikrouter-test/loader-navigation/');
      await page.locator('#loader-static-child').click();
      await expect(page).toHaveTitle('static child - Qwik');
      await page.locator('#loader-parent').click();
      await expect(page).toHaveTitle('parent - Qwik');
      const token = page.locator('meta[name="lifecycle-token"]');
      const previous = await token.getAttribute('content');
      await page.locator('#loader-hash').click();
      await expect(page).toHaveURL(/#anchor$/);
      await page.locator('#refresh-parent-loader').click();
      await expect(token).not.toHaveAttribute('content', previous!);
    });

    test('pathless group loaders avoid dynamic sibling routes', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('/qwikrouter-test.prod/group-loader/');
      await page.evaluate(() => ((window as any).__groupLoaderNavigation = true));
      await page.route('**/q-loader-group-layout.*', async (route) => {
        const headers = { ...route.request().headers() };
        // Exercise strict loaders despite the suite's legacy configuration.
        delete headers['x-qwik-fullpath'];
        delete headers['x-qwik-route-path'];
        await route.continue({ headers });
      });
      const response = page.waitForResponse((response) =>
        response.url().includes('/q-loader-group-layout.')
      );
      await page.getByRole('link', { name: 'Open group page' }).click();
      const loaderResponse = await response;
      expect(loaderResponse.status()).toBe(200);
      expect(new URL(loaderResponse.url()).pathname).toContain('/group-loader/area/page/q-loader-');
      await expect(page.getByRole('heading', { name: 'Group page' })).toBeVisible();
      await expect(page.locator('#group-user')).toHaveText('group user: Ada');
      expect(await page.evaluate(() => (window as any).__groupLoaderNavigation)).toBe(true);
      expect(errors).toEqual([]);

      await page.reload();
      await expect(page.locator('#group-user')).toHaveText('group user: Ada');
      await expect(page.getByRole('heading', { name: 'Group page' })).toBeVisible();
    });

    test('prefetches a custom-id loader under the url its navigation requests', async ({
      page,
    }) => {
      await page.goto('/qwikrouter-test.prod/custom-id-prefetch/');
      await expect.poll(() => page.evaluate(() => !!(window as any)._qwikEv?.roots)).toBe(true);
      const loaderRequests: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('/custom-id-prefetch/target/q-loader-')) {
          loaderRequests.push(new URL(request.url()).pathname);
        }
      });
      const link = page.getByRole('link', { name: 'Open target', exact: true });
      const prefetch = page.waitForRequest((request) =>
        request.url().includes('/custom-id-prefetch/target/q-loader-')
      );
      await link.hover();
      await prefetch;
      await link.click();
      await expect(page.getByRole('heading', { name: 'Custom id target' })).toBeVisible();

      expect(loaderRequests.length).toBeGreaterThan(0);
      for (const pathname of loaderRequests) {
        expect(pathname).toContain('/q-loader-custom-id-prefetch.');
      }
    });

    test('a link without its trailing slash prefetches what its click requests: one loader request', async ({
      page,
    }) => {
      await page.goto('/qwikrouter-test.prod/custom-id-prefetch/');
      await expect.poll(() => page.evaluate(() => !!(window as any)._qwikEv?.roots)).toBe(true);
      const loaderRequests: string[] = [];
      page.on('request', (request) => {
        if (
          request.url().includes('/custom-id-prefetch/target') &&
          request.url().includes('q-loader-')
        ) {
          loaderRequests.push(new URL(request.url()).pathname);
        }
      });
      const link = page.getByRole('link', { name: 'Open target without its slash' });
      const prefetched = page.waitForResponse(
        (response) => response.url().includes('/q-loader-custom-id-prefetch.') && response.ok()
      );
      await link.hover();
      await prefetched;
      await link.click();
      await expect(page.getByRole('heading', { name: 'Custom id target' })).toBeVisible();

      expect(loaderRequests).toHaveLength(1);
      expect(loaderRequests[0]).toContain(
        '/custom-id-prefetch/target/q-loader-custom-id-prefetch.'
      );
    });

    test('prefetches a loader the route imports and then re-exports, by its custom id', async ({
      page,
    }) => {
      await page.goto('/qwikrouter-test.prod/custom-id-prefetch/');
      await expect.poll(() => page.evaluate(() => !!(window as any)._qwikEv?.roots)).toBe(true);
      const loaderRequests: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('/custom-id-prefetch/reexported/q-loader-')) {
          loaderRequests.push(new URL(request.url()).pathname);
        }
      });
      const link = page.getByRole('link', { name: 'Open re-exported target' });
      const prefetched = page.waitForResponse(
        (response) => response.url().includes('/q-loader-custom-id-reexported.') && response.ok()
      );
      await link.hover();
      await prefetched;
      await link.click();
      await expect(page.getByRole('heading', { name: 'Re-exported target' })).toBeVisible();

      expect(loaderRequests).toHaveLength(1);
      expect(loaderRequests[0]).toContain('/q-loader-custom-id-reexported.');
    });

    test('catch-all q-loader requests run server plugins before route loaders', async ({
      page,
    }) => {
      await page.goto('/qwikrouter-test/q-loader-shared-map/one/');

      await expect(page.locator('#q-loader-shared-map-value')).toHaveText('shared loader value');
      await expect(page.locator('#q-loader-shared-map-slug')).toHaveText('one');

      const qLoaderResponse = page.waitForResponse((response) => {
        const url = response.url();
        return (
          url.includes('/qwikrouter-test/q-loader-shared-map/') &&
          url.includes('/q-loader-') &&
          url.endsWith('.json')
        );
      });

      await page.locator('#q-loader-shared-map-link-two').click();
      expect((await qLoaderResponse).ok()).toBe(true);

      await expect(page).toHaveURL('/qwikrouter-test/q-loader-shared-map/two/nested/');
      await expect(page.locator('#q-loader-shared-map-value')).toHaveText('shared loader value');
      await expect(page.locator('#q-loader-shared-map-slug')).toHaveText('two/nested');
    });

    test('should reuse filtered search loaders only for the same SPA route path', async ({
      page,
    }) => {
      const routePath = page.locator('#search-cache-route-path');
      const keep = page.locator('#search-cache-keep');
      const noise = page.locator('#search-cache-noise');
      const token = page.locator('#search-cache-token');

      await page.goto('/qwikrouter-test/loaders/search-cache/');
      await page.locator('#link-search-cache-alpha').click();
      await page.waitForURL(
        (url) =>
          url.pathname.endsWith('/loaders/search-cache/alpha/') &&
          url.searchParams.get('keep') === 'one' &&
          url.searchParams.get('noise') === 'first'
      );
      await expect(routePath).toHaveText('routePath: alpha');
      await expect(keep).toHaveText('keep: one');
      await expect(noise).toHaveText('noise: none');
      const alphaToken = await token.innerText();

      await page.locator('#link-search-cache-alpha-second').click();
      await page.waitForURL(
        (url) =>
          url.pathname.endsWith('/loaders/search-cache/alpha/') &&
          url.searchParams.get('keep') === 'one' &&
          url.searchParams.get('noise') === 'second'
      );
      await expect(routePath).toHaveText('routePath: alpha');
      await expect(keep).toHaveText('keep: one');
      await expect(noise).toHaveText('noise: none');
      await expect(token).toHaveText(alphaToken);

      await page.locator('#link-search-cache-beta').click();
      await page.waitForURL(
        (url) =>
          url.pathname.endsWith('/loaders/search-cache/beta/') &&
          url.searchParams.get('keep') === 'one' &&
          url.searchParams.get('noise') === 'second'
      );
      await expect(routePath).toHaveText('routePath: beta');
      await expect(keep).toHaveText('keep: one');
      await expect(noise).toHaveText('noise: none');
      await expect(token).not.toHaveText(alphaToken);
    });

    test('should refetch re-exported loaders on SPA route changes', async ({ page }) => {
      const loaderId = page.locator('#reexported-loader-id');

      await page.goto('/qwikrouter-test/reexported-loader/one/');
      await expect(loaderId).toHaveText('id: one');

      await page.locator('#reexported-loader-two').click();
      await page.waitForURL('**/reexported-loader/two/');
      await expect(loaderId).toHaveText('id: two');
    });

    test('loads a wrapped route loader session after an action redirect', async ({ page }) => {
      await page.goto('/qwikrouter-test/dynamic-session/login/');
      await page.evaluate(() => ((window as any).__dynamicSessionMarker = true));
      await page.getByRole('button', { name: 'Sign in' }).click();

      expect(await page.evaluate(() => (window as any).__dynamicSessionMarker)).toBe(true);
      await expect(page.locator('#dynamic-session-user')).toHaveText('admin');
    });

    test('loads routeLoaderQrl after production SPA navigation', async ({ page }) => {
      await page.goto('/qwikrouter-test.prod/');
      await page.evaluate(() => ((window as any).__prodLoaderMarker = true));
      await page.locator('#prod-loader-link').click();

      await expect(page.locator('#prod-qrl-loader')).toHaveText('qrl loader');
      expect(await page.evaluate(() => (window as any).__prodLoaderMarker)).toBe(true);
    });

    test('fetches a destination loader once on first SPA navigation', async ({ page }) => {
      const loaderRequests: string[] = [];
      page.on('request', (request) => {
        const pathname = new URL(request.url()).pathname;
        if (pathname.includes('/issue8966/b/q-loader-')) {
          loaderRequests.push(pathname);
        }
      });

      await page.goto('/qwikrouter-test.prod/issue8966/a/');
      await page.locator('#issue8966-b').click();
      await page.waitForURL('**/issue8966/b/');
      await page.waitForLoadState('networkidle');

      expect(loaderRequests).toHaveLength(1);
    });

    test('fetches goto loader data only from the loader signal', async ({ page }) => {
      await page.goto('/qwikrouter-test.prod/issue8966/a/');
      await page.evaluate(() => {
        const originalFetch = window.fetch;
        (window as any).__issue8966LoaderFetchSignals = [];
        window.fetch = (...args) => {
          const [input, init] = args;
          const url =
            typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
          if (url.includes('/issue8966/b/q-loader-')) {
            (window as any).__issue8966LoaderFetchSignals.push(!!init?.signal);
          }
          return originalFetch(...args);
        };
      });

      await page.locator('#issue8966-goto-b').click();
      await page.waitForURL('**/issue8966/b/');
      await page.waitForLoadState('networkidle');

      expect(await page.evaluate(() => (window as any).__issue8966LoaderFetchSignals)).toEqual([
        true,
      ]);
    });

    test('releases route loader tasks across SPA navigations', async ({ page }) => {
      const loaderRequests: string[] = [];
      page.on('request', (request) => {
        const pathname = new URL(request.url()).pathname;
        if (pathname.includes('/issue8966/a/q-loader-')) {
          loaderRequests.push(pathname);
        }
      });

      await page.goto('/qwikrouter-test.prod/issue8966/a/');
      await page.locator('#issue8966-b').click();
      await page.waitForURL('**/issue8966/b/');
      await page.waitForLoadState('networkidle');
      loaderRequests.length = 0;

      await page.locator('#issue8966-c').click();
      await page.waitForURL('**/issue8966/c/');
      await expect(page.locator('#issue8966-c-page')).toHaveText('C');
      await page.waitForLoadState('networkidle');
      expect(loaderRequests).toHaveLength(0);
    });

    test('loads a wrapped route loader session after a production action redirect', async ({
      page,
    }) => {
      await page.goto('/qwikrouter-test.prod/');
      await page.evaluate(() => ((window as any).__prodSessionMarker = true));
      await page.locator('#prod-session-sign-in').click();

      expect(await page.evaluate(() => (window as any).__prodSessionMarker)).toBe(true);
      await expect(page.locator('#prod-session-user')).toHaveText('admin');
    });
  });

  function tests() {
    test('should run loaders', async ({ page }) => {
      await page.goto('/qwikrouter-test/loaders/hola');

      const date = page.locator('#date');
      const slow = page.locator('#slow');

      const title = page.locator('title');
      const nestedDate = page.locator('#nested-date');
      const nestedDep = page.locator('#nested-dep');
      const nestedName = page.locator('#nested-name');
      const formName = page.locator('#form-name');
      const metaDate = page.locator('meta[name="date"]');
      const metaDep = page.locator('meta[name="dep"]');

      const submit = page.locator('#form-submit');

      await expect(title).toHaveText('Loaders - Qwik', { useInnerText: true });
      await expect(date).toHaveText('date: 2021-01-01T00:00:00.000Z');
      await expect(slow).toHaveText('slow: 123');
      await expect(nestedDate).toHaveText('date: 2021-01-01T00:00:00.000Z');
      await expect(nestedDep).toHaveText('dep: 84');
      await expect(metaDate).toHaveAttribute('content', '2021-01-01T00:00:00.000Z');
      await expect(metaDep).toHaveAttribute('content', '42');

      await expect(nestedName).toHaveText('name: hola');
      await formName.fill('Manuel');
      await submit.click();
      await expect(title).toHaveText('Loaders - ACTION: Manuel - Qwik', {
        useInnerText: true,
      });
      await expect(date).toHaveText('date: 2021-01-01T00:00:00.000Z');
      await expect(slow).toHaveText('slow: 123');
      await expect(nestedDate).toHaveText('date: 2021-01-01T00:00:00.000Z');
      await expect(nestedDep).toHaveText('dep: 84');
      // The loader-derived name is unchanged after the action: route loaders
      // refetched after an action submission run as standalone GETs without
      // action context, so they don't see action state via resolveValue().
      // Action state is observable directly via the action signal — see the title.
      await expect(nestedName).toHaveText('name: hola');

      await page.locator('#link-stuff').click();
      // Wait for URL to change first, then verify content
      await page.waitForURL('**/loaders/stuff/**');
      await expect(nestedName).toHaveText('name: stuff');
      await expect(title).toHaveText('Loaders - Qwik', { useInnerText: true });
      await expect(date).toHaveText('date: 2021-01-01T00:00:00.000Z');
      await expect(slow).toHaveText('slow: 123');
      await expect(nestedDate).toHaveText('date: 2021-01-01T00:00:00.000Z');
      await expect(nestedDep).toHaveText('dep: 84');

      await page.locator('#link-welcome').click();
      // Wait for URL to change first, then verify content
      await page.waitForURL('**/loaders/welcome/**');
      await expect(nestedName).toHaveText('name: welcome');
      await expect(title).toHaveText('Loaders - Qwik', { useInnerText: true });
      await expect(date).toHaveText('date: 2021-01-01T00:00:00.000Z');
      await expect(slow).toHaveText('slow: 123');
      await expect(nestedDate).toHaveText('date: 2021-01-01T00:00:00.000Z');
      await expect(nestedDep).toHaveText('dep: 84');
    });

    test('should pass reactivity issue', async ({ page }) => {
      await page.goto('/qwikrouter-test/issue-loader');

      const realDate = page.locator('#real-date');
      const value = await realDate.textContent();
      const submit = page.locator('#submit');

      await submit.click();

      await expect(realDate).not.toHaveText(value!);
    });

    test('serialization of loaders', async ({ page, javaScriptEnabled }) => {
      await page.goto('/qwikrouter-test/issue-loader-serialization/');
      const loaderData = page.locator('.loader-data');

      await expect(loaderData).toHaveText([
        javaScriptEnabled ? 'loader-cmp1' : 'empty',
        'empty',
        'loader-cmp4',
        '{"message":"loader-cmp5"}',
      ]);

      if (javaScriptEnabled) {
        await page.locator('#update-cmp2').click();
        await expect(loaderData).toHaveText([
          'loader-cmp1',
          'loader-cmp2',
          'loader-cmp4',
          '{"message":"loader-cmp5"}',
        ]);

        await page.locator('#update-cmp3').click();
        await expect(loaderData).toHaveText([
          'loader-cmp1',
          'loader-cmp2',
          'loader-cmp3',
          'loader-cmp4',
          '{"message":"loader-cmp5"}',
        ]);

        await page.locator('#update-cmp5').click();
        await expect(loaderData).toHaveText([
          'loader-cmp1',
          'loader-cmp2',
          'loader-cmp3',
          'loader-cmp4',
          '{"message":"loader-cmp5"}',
        ]);
      }
    });

    test('should work loader result as component prop', async ({ page }) => {
      await page.goto('/qwikrouter-test/loaders/prop');
      await expect(page.locator('#prop')).toHaveText('test');
      await expect(page.locator('#prop-unwrapped')).toHaveText('test');
    });

    test('should not rerun loader subscribers when the first client fetch matches SSR', async ({
      page,
      javaScriptEnabled,
    }) => {
      test.skip(!javaScriptEnabled, 'needs client resume');
      await page.goto('/qwikrouter-test/loaders/resume/');
      await expect(page.locator('#resume-label')).toHaveText('label:same');

      const qLoaderResponse = page.waitForResponse((r) => r.url().includes('/q-loader-'));
      await page.locator('#resume-read').click();
      await qLoaderResponse;
      await expect.poll(() => page.evaluate(() => (window as any).__resumeRead)).toBe('same');

      expect(await page.evaluate(() => (window as any).__resumeComputeRuns)).toBeUndefined();
      await expect(page.locator('#resume-label')).toHaveText('label:same');
    });

    test('should rerun loader subscribers when the first client fetch differs from SSR', async ({
      page,
      javaScriptEnabled,
    }) => {
      test.skip(!javaScriptEnabled, 'needs client resume');
      await page.goto('/qwikrouter-test/loaders/resume/?changed');
      const ssrLabel = await page.locator('#resume-label').textContent();

      const qLoaderResponse = page.waitForResponse((r) => r.url().includes('/q-loader-'));
      await page.locator('#resume-read').click();
      await qLoaderResponse;

      await expect(page.locator('#resume-label')).not.toHaveText(ssrLabel!);
      expect(await page.evaluate(() => (window as any).__resumeComputeRuns)).toBe(1);
    });

    test('should modify ServerError in middleware', async ({ page }) => {
      const response = await page.goto('/qwikrouter-test/loaders/loader-error');
      const contentType = await response?.headerValue('Content-Type');
      const status = response?.status();

      expect(status).toEqual(401);
      expect(contentType).toEqual('text/html; charset=utf-8');
      const body = page.locator('body');
      await expect(body).toContainText('loader-error-caught');
    });

    test('should return html with uncaught ServerErrors thrown in loaders', async ({ page }) => {
      const response = await page.goto('/qwikrouter-test/loaders/loader-error/uncaught-server');
      const contentType = await response?.headerValue('Content-Type');
      const status = response?.status();

      expect(status).toEqual(401);
      expect(contentType).toEqual('text/html; charset=utf-8');
      const body = page.locator('body');
      await expect(body).toContainText('server-error-data');
    });

    test('a blockSSR:false loader is isolated from the page response', async ({ page }) => {
      const response = await page.goto('/qwikrouter-test/loaders/non-blocking/');

      // Neither the unread error() nor the read fail() leaks its status onto the page response.
      expect(response?.status()).toEqual(200);
      await expect(page.locator('#non-blocking-rendered')).toBeVisible();
      await expect(page.locator('#non-blocking-fail')).toHaveText('background-fail');
    });

    test('should serialize small loaders by default and preserve serializationStrategy: always', async ({
      page,
      javaScriptEnabled,
    }) => {
      await page.goto('/qwikrouter-test/loaders-serialization/');
      const stateData = page.locator('script[type="qwik/state"]');

      expect(await stateData.textContent()).toContain('some test value');
      expect(await stateData.textContent()).toContain('should not serialize this');
      expect(await stateData.textContent()).toContain('some eager test value');
      expect(await stateData.textContent()).toContain('should serialize this');

      if (javaScriptEnabled) {
        await page.locator('#toggle-child').click();
        await expect(page.locator('#prop1')).toHaveText('some test value');
        await expect(page.locator('#prop2')).toHaveText('should not serialize this');
        await expect(page.locator('#prop3')).toHaveText('some eager test value');
        await expect(page.locator('#prop4')).toHaveText('should serialize this');
        await expect(page.locator('#prop5')).toHaveText('some test value nested');
        await expect(page.locator('#prop6')).toHaveText('should not serialize this nested');
      }
    });

    test('imported loaders keep sharedMap data after resume', async ({
      page,
      javaScriptEnabled,
    }) => {
      await page.goto('/qwikrouter-test/loaders-serialization/');

      await expect(page.locator('#imported-never-ssr')).toHaveText('shared loader value');
      await expect(page.locator('#imported-always-ssr')).toHaveText('shared loader value');

      if (javaScriptEnabled) {
        const qLoaderRequest = page.waitForRequest((request) => {
          const url = request.url();
          return url.includes('/q-loader-') && url.endsWith('.json');
        });
        await page.locator('#toggle-imported-child').click();
        await qLoaderRequest;
        await expect(page.locator('#imported-always-child')).toHaveText('shared loader value');
        await expect(page.locator('#imported-never-child')).toHaveText('shared loader value');
      }
    });
  }
});
