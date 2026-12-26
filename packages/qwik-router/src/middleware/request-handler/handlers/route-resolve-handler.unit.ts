import { expect, test, vi } from 'vitest';
import { loadRoute } from '../../../runtime/src/routing';
import { IsQRoute } from '../request-path';
import { routeResolveHandler } from './route-resolve-handler';

const page = () => () => Promise.resolve({ default: () => null }) as any;
const routes: any = {
  products: { new: { _I: page() }, _W: { _P: 'id', _I: page() } },
  p: { _W: { _P: 'id', _G: '/products/_W/', _X: { n: 'products/[id]/' } } },
};
vi.mock('../../../runtime/src/router-config', () => ({
  findRouterConfig: () => ({ routes }),
}));

async function ask(pathname: string) {
  const json = vi.fn();
  const redirect = vi.fn((status: number, url: string) => ({ status, url }));
  const ev: any = {
    sharedMap: new Map([[IsQRoute, true]]),
    headers: new Headers(),
    cacheControl() {},
    url: new URL(pathname, 'https://x.dev'),
    json,
    redirect,
  };
  try {
    await routeResolveHandler(await loadRoute(routes, false, pathname))(ev);
  } catch (e) {
    return e;
  }
  return json.mock.calls[0];
}
test('answers with the destination', async () => {
  expect(await ask('/p/7/')).toEqual([200, { p: '/products/7/' }]);
  expect(await ask('/products/new/')).toEqual([200, { p: '/products/new/' }]);
});
test('redirects when another page wins at the destination pathname', async () => {
  expect(await ask('/p/new/')).toEqual({ status: 302, url: '/p/new/' });
});

test('stays synchronous, so page requests do not wait for it', async () => {
  const handler = routeResolveHandler(await loadRoute(routes, false, '/products/7/'));
  expect(handler({ sharedMap: new Map() } as any)).toBeUndefined();
});
