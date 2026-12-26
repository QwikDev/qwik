import { createContext, runInContext, runInThisContext } from 'node:vm';
import perfRuntime from '../../virtualmodules/perfRuntime';
import { describe, expect, test } from 'vitest';
import {
  DEVTOOLS_MESSAGES,
  QWIK_DEVTOOLS_GLOBAL,
  QWIK_VNODE_PROTOCOL,
} from '@qwik.dev/devtools/kit';
import {
  attachSsrPerfInjectorMiddleware,
  collectSsrPreloadEntries,
  extractSsrPreloadEntriesFromHtml,
  injectSsrDevtoolsIntoHtml,
} from './ssrPerfMiddleware';

type TestMiddleware = (
  req: { headers: Record<string, string | string[] | undefined>; url?: string },
  res: {
    write: (...args: any[]) => any;
    end: (...args: any[]) => any;
    setHeader: (name: string, value: any) => void;
  },
  next: (err?: unknown) => void
) => void;

function createMiddleware() {
  let middleware: TestMiddleware | undefined;

  attachSsrPerfInjectorMiddleware({
    middlewares: {
      use(fn: TestMiddleware) {
        middleware = fn;
      },
    },
  });

  expect(middleware).toBeTypeOf('function');
  return middleware!;
}

const wrap = runInThisContext(`(() => {\n${perfRuntime}\nreturn __qwik_wrap__;\n})()`);

describe('ssrPerfMiddleware', () => {
  test('each HTML response only includes timings from its own render', async () => {
    const middleware = createMiddleware();
    const render = (page: string) =>
      new Promise<string>((resolve) => {
        const res = { write: resolve, end(_body: string) {}, setHeader() {} };
        middleware({ headers: { accept: 'text/html' }, url: '/' + page }, res, async () => {
          await wrap(async () => page, page, page + '.tsx')();
          res.end('<html><head></head></html>');
        });
      });
    const [cart, home] = await Promise.all([render('Cart'), render('Home')]);
    expect(cart).toContain('Cart.tsx');
    expect(home).toContain('Home.tsx');
    expect(home).not.toContain('Cart.tsx');
    expect(cart).not.toContain('Home.tsx');
    expect(await render('Login')).not.toContain('Home.tsx');
  });

  test('an SSR response with both scripts preserves renders, preloads and the VNode bridge', () => {
    const html = injectSsrDevtoolsIntoHtml(
      '<html><head></head></html>',
      {
        __QWIK_SSR_PERF__: [{ component: 'Cart', phase: 'ssr', duration: 2 }],
        __QWIK_SSR_PRELOADS__: [{ href: '/src/cart.js', phase: 'ssr' }],
      },
      '/'
    );
    const window = { dispatchEvent: () => true } as Record<string, any>;
    const context = createContext({ window, CustomEvent: class {} });
    for (const match of html.matchAll(/<script>([\s\S]+?)<\/script>/g)) {
      runInContext(match[1], context);
    }
    const state = window[QWIK_DEVTOOLS_GLOBAL.key];
    expect(state.perf.ssr[0].component).toBe('Cart');
    expect(state[QWIK_DEVTOOLS_GLOBAL.props.ssrPreloads][0].href).toBe('/src/cart.js');
    expect(html).toContain(QWIK_VNODE_PROTOCOL.bridgeVirtualModuleId);
  });
  test('prevents SSR entries from closing the injected script element', () => {
    const name = '</script><script>unexpected()</script>';
    const html = injectSsrDevtoolsIntoHtml(
      '<head></head>',
      {
        __QWIK_SSR_PERF__: [{ component: name, phase: 'ssr' }],
        __QWIK_SSR_PRELOADS__: [{ href: name, phase: 'ssr' }],
      },
      '/'
    );
    expect(html).not.toContain(name);
    const window = { dispatchEvent: () => true } as Record<string, any>;
    const context = createContext({ window, CustomEvent: class {} });
    for (const match of html.matchAll(/<script>([\s\S]+?)<\/script>/g)) {
      runInContext(match[1], context);
    }
    const state = window[QWIK_DEVTOOLS_GLOBAL.key];
    expect(state.perf.ssr[0].component).toBe(name);
    expect(state[QWIK_DEVTOOLS_GLOBAL.props.ssrPreloads][0].href).toBe(name);
  });
  test('uses the Vite base for the application VNode bridge', () => {
    const html = '<html><head></head><body></body></html>';
    expect(injectSsrDevtoolsIntoHtml(html, {}, '/docs/', '/docs/')).toContain(
      `src="/docs/${QWIK_VNODE_PROTOCOL.bridgeVirtualModuleId}"`
    );
  });

  test('escapes the application base in the bridge script attribute', () => {
    const html = '<html><head></head><body></body></html>';
    expect(injectSsrDevtoolsIntoHtml(html, {}, '/', '/a"&b/')).toContain(
      `src="/a&quot;&amp;b/${QWIK_VNODE_PROTOCOL.bridgeVirtualModuleId}"`
    );
  });

  test('does not instrument the hosted devtools iframe', () => {
    const middleware = createMiddleware();
    const response = {
      write: () => true,
      end: () => undefined,
      setHeader: () => undefined,
    };
    const originalEnd = response.end;
    let nextCalled = false;
    middleware(
      { headers: { accept: 'text/html' }, url: '/__qwik_devtools__/?base=%2Fdocs%2F' },
      response,
      () => {
        nextCalled = true;
      }
    );
    expect(nextCalled).toBe(true);
    expect(response.end).toBe(originalEnd);
  });

  test('injects protocol-defined ssr perf and preload names', () => {
    const html = '<html><head></head><body></body></html>';
    const nextHtml = injectSsrDevtoolsIntoHtml(
      html,
      {
        __QWIK_SSR_PERF__: [{ component: 'App', phase: 'ssr', duration: 1 }],
        __QWIK_SSR_PRELOADS__: [{ href: '/build/q-a.js', phase: 'ssr', loadDuration: 9 }],
      },
      '/demo'
    );

    expect(nextHtml).toContain(`window[${JSON.stringify(QWIK_DEVTOOLS_GLOBAL.key)}]`);
    expect(nextHtml).toContain(`[${JSON.stringify(QWIK_DEVTOOLS_GLOBAL.props.perf)}]`);
    expect(nextHtml).toContain(`CustomEvent('${DEVTOOLS_MESSAGES.events.ssrPerf}'`);
    expect(nextHtml).toContain(`[${JSON.stringify(QWIK_DEVTOOLS_GLOBAL.props.ssrPreloads)}]`);
    expect(nextHtml).not.toContain('window.__QWIK_PERF__');
    expect(nextHtml).not.toContain('window.__QWIK_SSR_PRELOADS__');
    expect(nextHtml).toContain(`CustomEvent('${DEVTOOLS_MESSAGES.events.ssrPreloads}'`);
    expect(nextHtml).toContain(`src="/${QWIK_VNODE_PROTOCOL.bridgeVirtualModuleId}"`);
    expect(nextHtml).toContain('/build/q-a.js');
  });
});

describe('ssr preload middleware helpers', () => {
  test('extracts preload links from html', () => {
    const html = `
      <html>
        <head>
          <link rel="modulepreload" href="/build/q-a.js">
          <link rel="preload" href="/build/q-b.css" as="style">
          <link rel="stylesheet" href="/build/app.css">
        </head>
      </html>
    `;

    expect(extractSsrPreloadEntriesFromHtml(html)).toEqual([
      expect.objectContaining({
        href: '/build/q-a.js',
        rel: 'modulepreload',
        resourceType: 'script',
        phase: 'ssr',
      }),
      expect.objectContaining({
        href: '/build/q-b.css',
        rel: 'preload',
        as: 'style',
        resourceType: 'style',
        phase: 'ssr',
      }),
    ]);
  });

  test('merges html preload links with optional server snapshot entries', () => {
    const html = `<head><link rel="modulepreload" href="/build/q-a.js"></head>`;
    const entries = collectSsrPreloadEntries(html, {
      __QWIK_SSR_PRELOADS__: [
        {
          href: '/build/q-a.js',
          loadDuration: 12,
          loadMatchQuality: 'best-effort',
          qrlSymbol: 's_q_a',
        },
      ],
    });

    expect(entries).toEqual([
      expect.objectContaining({
        href: '/build/q-a.js',
        phase: 'ssr',
        loadDuration: 12,
        loadMatchQuality: 'best-effort',
        qrlSymbol: 's_q_a',
      }),
    ]);
  });

  test('normalizes array accept headers before checking for html requests', () => {
    const middleware = createMiddleware();

    const html = '<html><head></head><body></body></html>';
    let written = '';
    let ended = false;
    const headers = new Map<string, number>();
    const res = {
      write(chunk: unknown) {
        written += String(chunk);
        return true;
      },
      end(chunk?: unknown) {
        if (chunk) {
          written += String(chunk);
        }
        ended = true;
        return this;
      },
      setHeader(name: string, value: number) {
        headers.set(name, value);
      },
    };
    middleware(
      { headers: { accept: ['application/xhtml+xml', 'text/html'] }, url: '/demo' },
      res,
      () => wrap(() => 'App', 'App', 'app.tsx')()
    );
    expect(ended).toBe(false);
    res.end(html);

    expect(headers.get('Content-Length')).toBeGreaterThan(0);
    expect(written).toContain('qwik:ssr-perf');
    expect(ended).toBe(true);
    expect(written).toContain('<html><head>');
    expect(written).toContain('<script>');
  });

  test('handles response write and end callbacks as callbacks, not body chunks', () => {
    const middleware = createMiddleware();
    const html = '<html><head></head><body></body></html>';
    let written = '';
    let writeCallbackCalled = false;
    let endCallbackCalled = false;
    let ended = false;

    const res = {
      write(chunk: unknown, callback?: (error?: Error | null) => void) {
        written += String(chunk);
        callback?.();
        return true;
      },
      end(callback?: (error?: Error | null) => void) {
        callback?.();
        ended = true;
        return this;
      },
      setHeader() {},
    };

    middleware(
      {
        headers: {
          accept: 'text/html',
        },
        url: '/callback-overload',
      },
      res,
      () => {}
    );

    res.write(html, () => {
      writeCallbackCalled = true;
    });
    res.end(() => {
      endCallbackCalled = true;
    });

    expect(writeCallbackCalled).toBe(true);
    expect(endCallbackCalled).toBe(true);
    expect(ended).toBe(true);
    expect(written).toContain('__QWIK_DEVTOOLS__');
    expect(written).toContain('"hook"');
    expect(written).not.toContain('endCallbackCalled');
  });

  test('handles buffer body chunks without losing injection', () => {
    const middleware = createMiddleware();
    const html = '<html><head></head><body></body></html>';
    let written = '';

    const res = {
      write(chunk: unknown) {
        written += String(chunk);
        return true;
      },
      end(_chunk?: unknown) {
        return this;
      },
      setHeader() {},
    };

    middleware(
      {
        headers: {
          accept: 'text/html',
        },
        url: '/buffer',
      },
      res,
      () => {}
    );

    res.end(Buffer.from(html));

    expect(written).toContain('<html><head>');
    expect(written).toContain('__QWIK_DEVTOOLS__');
    expect(written).toContain('"hook"');
  });
});
