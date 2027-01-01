import { expect, type Page } from '@playwright/test';

export const assertNoBrowserErrors = (page: Page) => {
  page.on('pageerror', (err) => expect(err).toEqual(undefined));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      expect(msg.text()).toEqual(undefined);
    }
  });
};

export const collectPageErrors = (page: Page) => {
  const messages: string[] = [];
  page.on('pageerror', (err) => messages.push(err.message));
  return messages;
};

export const collectConsoleErrors = (page: Page) => {
  const messages: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      messages.push(msg.text());
    }
  });
  return messages;
};

/** Qwikloader drops clicks that arrive before it listens. */
export const waitForQwikloader = async (page: Page, timeout?: number): Promise<void> => {
  // WebKit can starve rAF-based waitForFunction while a stream is held.
  await expect
    .poll(() => page.evaluate(() => !!(window as any)._qwikEv?.roots).catch(() => false), {
      timeout,
    })
    .toBe(true);
};

/** Deliver late responses even after the router aborts a request. */
export async function ignoreAbort(page: Page, needle: string) {
  await page.evaluate((needle) => {
    const fetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      return fetch(input, url.includes(needle) ? { ...init, signal: undefined } : init);
    };
  }, needle);
}

/** URL glob of the requests for the route loader with this id; of every loader without one. */
export const loaderRequests = (id = '*') => `**/q-loader-${id}.*`;

/** URL glob of the route check for the page at this pathname, which ends with a slash. */
export const routeCheckOf = (pathname: string) => `**${pathname}q-route.json`;

export const isRouteCheck = (url: string) => url.includes('q-route.json');

/** Matches the script of a route in a dev build, named after the route's folder. */
export const routeCodeOf = (folder: string) => new RegExp(`/build/${folder}[^/]*\\.js$`);

export const releaseDeferred = async (page: Page, selector: string) => {
  const releaseButton = page.locator(selector);
  await expect(releaseButton).toBeVisible();
  const releaseUrl = await releaseButton.getAttribute('data-release-url');
  expect(releaseUrl).not.toBeNull();
  const response = await page.request.post(new URL(releaseUrl!, page.url()).toString());
  expect(response.ok()).toBeTruthy();
};

/** Holds the requests for `url` until `release()`. `requested` resolves once the first is sent. */
export const holdRequest = async (page: Page, url: string | RegExp) => {
  let release!: () => void;
  let markRequested!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  const requested = new Promise<void>((resolve) => (markRequested = resolve));
  await page.route(url, async (route) => {
    markRequested();
    await released;
    await route.continue();
  });
  return { requested, release };
};

/**
 * Replaces a string inside a serialized response body. The body is read and written with the
 * serializer, because binary state stores string lengths and a text replace would corrupt it.
 */
export const replaceSerializedString = async (
  body: string,
  from: string,
  to: string
): Promise<string> => {
  // The built core reads its feature flags at run time; match the format of the body.
  (globalThis as any).__EXPERIMENTAL__ = { binaryState: body.startsWith('~') };
  const { _deserialize } = await import('@qwik.dev/core/internal');
  const { _serialize } = await import('@qwik.dev/core/internal/serializer');
  const replaceIn = (value: unknown): unknown => {
    if (typeof value === 'string') {
      return value.replace(from, to);
    }
    if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record);
      for (let i = 0; i < keys.length; i++) {
        record[keys[i]] = replaceIn(record[keys[i]]);
      }
    }
    return value;
  };
  return _serialize(replaceIn(await _deserialize(body)));
};
