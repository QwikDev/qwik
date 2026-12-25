import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import {
  devServerUrl,
  isLiveDiscoveryFile,
  selectDevServer,
  selectPageServer,
} from './dev-servers';

describe('devServerUrl', () => {
  test('reports the local url first: a server on every interface gives its localhost url', () => {
    expect(
      devServerUrl({
        local: ['http://localhost:5173/'],
        network: ['http://192.168.1.20:5173/'],
        networkInterfaceNames: ['en0'],
      })
    ).toBe('http://localhost:5173/');
  });

  test('reports the network url when Vite lists no local one: a server bound to 192.168.1.20 gives that url', () => {
    expect(
      devServerUrl({
        local: [],
        network: ['http://192.168.1.20:5173/'],
        networkInterfaceNames: ['en0'],
      })
    ).toBe('http://192.168.1.20:5173/');
  });

  test('reports nothing before Vite listens: no resolved urls give undefined', () => {
    expect(devServerUrl(undefined)).toBeUndefined();
  });
});

describe('isLiveDiscoveryFile', () => {
  test('trusts a discovery file while its writer runs: a file named for this process gives true', () => {
    expect(isLiveDiscoveryFile(`${process.pid}-${randomUUID()}.json`)).toBe(true);
  });

  test('skips a discovery file whose writer exited: a file named for a finished child gives false', () => {
    const { pid } = spawnSync(process.execPath, ['-e', '']);
    expect(isLiveDiscoveryFile(`${pid}-${randomUUID()}.json`)).toBe(false);
  });

  test('skips a discovery file without a writer pid: stale.json and 0-x.json give false', () => {
    expect(isLiveDiscoveryFile('stale.json')).toBe(false);
    expect(isLiveDiscoveryFile('0-x.json')).toBe(false);
  });

  test("skips a discovery file whose pid another user's process holds: kill failing with EPERM gives false", () => {
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => {
      throw Object.assign(new Error('kill EPERM'), { code: 'EPERM' });
    });
    onTestFinished(() => kill.mockRestore());
    expect(isLiveDiscoveryFile(`${process.pid}-${randomUUID()}.json`)).toBe(false);
  });
});

describe('selectDevServer', () => {
  const first = { devUrl: 'http://localhost:5173/' };
  const second = { devUrl: 'http://localhost:5174/' };

  test('uses the only server when no devUrl is given: one server at :5173 picks it', () => {
    expect(selectDevServer([first], undefined)).toBe(first);
  });

  test('picks the server a devUrl names: servers at :5173 and :5174 with devUrl :5174 pick the second', () => {
    expect(selectDevServer([first, second], second.devUrl)).toBe(second);
  });

  test('matches the origin a server reports: devUrl :5174 without its slash, or a page url on it, picks the server at :5174', () => {
    expect(selectDevServer([first, second], 'http://localhost:5174')).toBe(second);
    expect(selectDevServer([first, second], 'http://localhost:5174/about?tab=1')).toBe(second);
  });

  test('refuses servers that report the same url: two servers at :5173 and devUrl :5173 throw an error naming it', () => {
    expect(() => selectDevServer([first, { ...first }], first.devUrl)).toThrow(
      'Several Qwik dev servers report http://localhost:5173. Stop the extra servers.'
    );
  });

  test('refuses to guess between servers: two servers and no devUrl throw an error naming both', () => {
    expect(() => selectDevServer([first, second], undefined)).toThrow(
      `Pass devUrl with one of: ${first.devUrl}, ${second.devUrl}.`
    );
  });

  test('refuses a devUrl that names no running server: devUrl :1 with one server at :5173 throws instead of using it', () => {
    expect(() => selectDevServer([first], 'http://localhost:1/')).toThrow(
      `No Qwik dev server runs at http://localhost:1/. Running: ${first.devUrl}.`
    );
  });

  test('says to start Vite when no server runs: no servers throw an error naming qwikMcp', () => {
    expect(() => selectDevServer([], undefined)).toThrow('Start Vite with qwikMcp().');
  });
});

describe('selectPageServer', () => {
  const idle = { pages: [], ignoredAddresses: [] };
  // Its server reports http://127.0.0.1:5174/, while the page uses localhost.
  const app = { pages: ['http://localhost:5174/about/'], ignoredAddresses: [] };
  const proxied = { pages: ['https://app.test/'], ignoredAddresses: [] };

  test('sends a page url to the server that reports the page: a localhost page on a 127.0.0.1 server, or a page behind a proxy, picks its server', () => {
    expect(selectPageServer([idle, app, proxied], 'http://localhost:5174/about/')).toBe(app);
    expect(selectPageServer([idle, app, proxied], 'https://app.test/')).toBe(proxied);
  });

  test('uses the server of the only connected page when no url is given: one page on the second of two servers picks it', () => {
    expect(selectPageServer([idle, app], undefined)).toBe(app);
  });

  test('refuses to guess between pages: two pages and no url, or one url on two servers, throw an error naming the pages', () => {
    expect(() => selectPageServer([app, proxied], undefined)).toThrow(
      'Multiple pages are connected. Supply a unique url or close duplicate tabs: http://localhost:5174/about/, https://app.test/'
    );
    expect(() => selectPageServer([app, { ...app }], app.pages[0])).toThrow(
      `close duplicate tabs: ${app.pages[0]}, ${app.pages[0]}`
    );
  });

  test('refuses a page no server reports: a url on no server, or no page at all, throws the no connected page error', () => {
    const message = 'No connected page. Open the requested Qwik URL in a local browser.';
    expect(() => selectPageServer([idle, app], 'http://localhost:5174/')).toThrow(message);
    expect(() => selectPageServer([idle], undefined)).toThrow(message);
  });

  test('names ignored addresses when no page matches: a server that ignored 192.168.1.20 and holds no page gives an error naming it', () => {
    const remote = { pages: [], ignoredAddresses: ['192.168.1.20'] };
    expect(() => selectPageServer([idle, remote], undefined)).toThrow(
      'No connected page. Open the requested Qwik URL in a local browser. Ignored pages connected from 192.168.1.20: page tools only see pages connected from a loopback address.'
    );
  });

  test('says to start Vite when no server runs: no servers throw an error naming qwikMcp', () => {
    expect(() => selectPageServer([], undefined)).toThrow('Start Vite with qwikMcp().');
  });
});
