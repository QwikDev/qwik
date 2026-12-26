import { expect, onTestFinished, test } from 'vitest';
import { createServer, build, type PluginOption, type ViteDevServer } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { chromium, type Page } from '@playwright/test';
import { qwikVite } from '@qwik.dev/core/optimizer';
import { qwikRouter } from '@qwik.dev/router/vite';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
  unlink,
} from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createServer as createHttpServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { qwikMcp } from '../dist/index.js';
import { readSections, type DocumentationSnapshot } from './docs';
import { QWIK_DEVTOOLS_GLOBAL } from '../../devtools/kit/src/protocol/globals';

/** Maps each hook recorded for the component in `file` to the `typeof` of its data. */
const readHookDataTypes = (page: Page, file: string) =>
  page.evaluate(
    ({ key, componentState, file }) => {
      const state: Record<string, { hooks: { variableName: string; data: unknown }[] }> =
        (window as any)[key]?.[componentState] ?? {};
      const component = Object.entries(state).find(([path]) => path.includes(file))?.[1];
      return Object.fromEntries(
        (component?.hooks ?? []).map((hook) => [hook.variableName, typeof hook.data])
      );
    },
    {
      key: QWIK_DEVTOOLS_GLOBAL.key,
      componentState: QWIK_DEVTOOLS_GLOBAL.props.componentState,
      file,
    }
  );

const connectOfflineClient = async () => {
  const client = new Client({ name: 'offline-docs', version: '1' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        fileURLToPath(new URL('../dist/cli.js', import.meta.url)),
        '/no-qwik-project-required',
      ],
      stderr: 'pipe',
    })
  );
  return client;
};

test('bundled documentation works over stdio without Vite or a project directory', async () => {
  const client = await connectOfflineClient();
  try {
    const practices = await client.callTool({ name: 'get_best_practices', arguments: {} });
    expect(practices.isError).not.toBe(true);
    expect(practices.structuredContent).toMatchObject({
      version: JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
        .version,
      content: expect.stringContaining('useVisibleTask$'),
    });
    expect(practices.structuredContent).toMatchObject({
      content: expect.stringContaining('@qwik.dev/core'),
    });
    const search = await client.callTool({
      name: 'search_docs',
      arguments: { query: 'useSignal', limit: 2 },
    });
    expect(search.isError).not.toBe(true);
    const result = search.structuredContent as { version: string; results: { id: string }[] };
    expect(result.results).toHaveLength(2);
    expect(result.version).toBe(
      JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version
    );
    expect(result.results[0].id).toMatch(/#usesignal/);
    const document = await client.callTool({
      name: 'get_doc',
      arguments: { id: result.results[0].id },
    });
    expect(document.structuredContent).toMatchObject({
      version: result.version,
      id: result.results[0].id,
      content: expect.stringMatching(/^##+ `?useSignal\b/),
      url: expect.stringMatching(/^https:\/\/next.qwik.dev\/.+#usesignal/),
    });
    expect(
      await client.callTool({ name: 'get_doc', arguments: { id: '../../package.json' } })
    ).toMatchObject({ isError: true });
    expect(
      await client.callTool({ name: 'search_docs', arguments: { query: ' ', limit: 21 } })
    ).toMatchObject({ isError: true });
    const caching = await client.callTool({
      name: 'search_docs',
      arguments: { query: 'route loaders and caching' },
    });
    expect(caching.structuredContent).toMatchObject({
      results: expect.arrayContaining([
        expect.objectContaining({ id: expect.stringMatching(/^\/docs\/caching\/(#|$)/) }),
      ]),
    });
    expect(
      (await client.callTool({ name: 'get_doc', arguments: { id: '/docs/caching/' } }))
        .structuredContent
    ).toMatchObject({ content: expect.stringContaining('cacheControl') });
    // The instructions send v1 ports to this page for its package and API renames.
    const upgrade = await client.callTool({ name: 'get_doc', arguments: { id: '/docs/upgrade/' } });
    expect(upgrade.structuredContent).toMatchObject({
      content: expect.stringContaining('@qwik.dev/core'),
    });
    expect(upgrade.structuredContent).toMatchObject({
      content: expect.stringContaining('QwikRouterProvider'),
    });
    expect(
      (await client.callTool({ name: 'get_doc', arguments: { id: '/docs/glossary/' } }))
        .structuredContent
    ).toMatchObject({ content: expect.stringContaining('## Resumability') });
    // Glossary anchors are the site's keys, not slugged titles.
    expect(
      (await client.callTool({ name: 'get_doc', arguments: { id: '/docs/glossary/#waterfall' } }))
        .structuredContent
    ).toMatchObject({ content: expect.stringMatching(/^## Network Waterfall\b/) });
    expect(
      (await client.callTool({ name: 'search_docs', arguments: { query: 'waterfall' } }))
        .structuredContent
    ).toMatchObject({
      results: expect.arrayContaining([
        expect.objectContaining({ id: '/docs/glossary/#waterfall' }),
      ]),
    });
    expect(
      (await client.callTool({ name: 'get_doc', arguments: { id: '/api/' } })).structuredContent
    ).toMatchObject({ content: expect.stringContaining('/api/qwik-router.md') });
    expect(await client.callTool({ name: 'get_project_info', arguments: {} })).toMatchObject({
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test('each search_docs query in the best practices finds the page it points to in its first results', async () => {
  const pages: Record<string, RegExp> = {
    routeLoader$: /^\/docs\/route-loader\/(?:#.*)?$/,
    'Form action': /^\/docs\/action\/#using-actions-with-form$/,
    'When does the loader re-run': /^\/docs\/route-loader\/#when-does-the-loader-re-run$/,
    Redirects: /^\/docs\/guides\/redirects\//,
    'Signaling failure from a loader': /^\/docs\/route-loader\/#signaling-failure-from-a-loader$/,
    trailingSlash: /^\/docs\/advanced\/vite\/#trailingslash$/,
  };
  const client = await connectOfflineClient();
  try {
    const practices = await client.callTool({ name: 'get_best_practices', arguments: {} });
    const { content } = practices.structuredContent as { content: string };
    const queries = [...content.matchAll(/search_docs "([^"]+)"/g)].map(([, query]) => query);
    expect(queries).toEqual(Object.keys(pages));
    for (const query of queries) {
      const search = await client.callTool({ name: 'search_docs', arguments: { query } });
      expect(search.structuredContent, query).toMatchObject({
        results: expect.arrayContaining([
          expect.objectContaining({ id: expect.stringMatching(pages[query]) }),
        ]),
      });
    }
  } finally {
    await client.close();
  }
});

test('bundled docs repeat no section anchor on a page, since get_doc opens the first section with an anchor: every page#anchor is unique', async () => {
  const snapshot = JSON.parse(
    await readFile(new URL('../dist/docs.json', import.meta.url), 'utf8')
  ) as DocumentationSnapshot;
  const repeated = snapshot.documents.flatMap(({ id, content }) => {
    const anchors = readSections(content).map(({ anchor }) => anchor);
    return anchors
      .filter((anchor, index) => anchors.indexOf(anchor) !== index)
      .map((anchor) => `${id}#${anchor}`);
  });
  expect(repeated).toEqual([]);
});

test('looks up the api offline: search_api and get_api answer from the bundled api reports without Vite', async () => {
  const client = new Client({ name: 'offline-api', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), '/no-qwik-project-required'],
    stderr: 'pipe',
  });
  const call = (name: string, args: Record<string, unknown>) =>
    client.callTool({ name, arguments: args });
  try {
    await client.connect(transport);
    expect((await call('search_api', { query: 'useSignal', limit: 1 })).structuredContent).toEqual({
      version: JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
        .version,
      results: [
        {
          entry: 'qwik.core',
          name: 'useSignal',
          text: expect.stringContaining('export const useSignal: UseSignal;'),
          importPath: '@qwik.dev/core',
          supported: true,
          truncated: false,
        },
      ],
    });
    // SVGAttributes alone is about 17 KB.
    const svg = (await call('search_api', { query: 'SVGAttributes', limit: 1 }))
      .structuredContent as { results: { text: string; truncated: boolean }[] };
    expect(svg.results[0].truncated).toBe(true);
    expect(svg.results[0].text.length).toBeLessThanOrEqual(600);
    const fullSvg = (await call('get_api', { name: 'SVGAttributes' })).structuredContent as {
      declarations: { text: string }[];
    };
    expect(fullSvg.declarations[0].text.length).toBeGreaterThan(10_000);
    expect(await call('search_api', { query: 'useSignal', limit: 51 })).toMatchObject({
      isError: true,
    });
    expect(await call('search_api', { query: 'a'.repeat(201) })).toMatchObject({ isError: true });
    expect((await call('get_api', { name: 'createQwikRouter' })).structuredContent).toMatchObject({
      declarations: expect.arrayContaining([
        expect.objectContaining({ importPath: '@qwik.dev/router/middleware/node' }),
        expect.objectContaining({ importPath: '@qwik.dev/router/middleware/bun' }),
      ]),
    });
    // public.d.ts leaves PropFunction out of the published core types.
    expect((await call('get_api', { name: 'PropFunction' })).structuredContent).toMatchObject({
      declarations: [
        { entry: 'qwik.core', importPath: '@qwik.dev/core/internal', supported: false },
      ],
    });
    expect((await call('get_api', { name: 'QwikCityProvider' })).structuredContent).toMatchObject({
      declarations: [{ importPath: '@qwik.dev/router', supported: false }],
    });
    for (const internal of ['_jsxSorted', 'routeLoaderQrl']) {
      expect(await call('get_api', { name: internal })).toMatchObject({ isError: true });
    }
    // The router report declares Loader as Loader_2 and renames it on export.
    expect((await call('get_api', { name: 'Loader' })).structuredContent).toMatchObject({
      declarations: [
        {
          entry: 'qwik-router.runtime',
          importPath: '@qwik.dev/router',
          text: expect.stringMatching(
            /type Loader_2<RETURN>[\s\S]*\nexport \{ Loader_2 as Loader \}/
          ),
        },
      ],
    });
    expect(await call('get_api', { name: 'useSignals' })).toMatchObject({
      isError: true,
      content: [
        { type: 'text', text: 'Unknown API symbol: useSignals. Use search_api to find one.' },
      ],
    });
  } finally {
    await client.close();
  }
});

test('project info reads installed versions and scripts without Vite', async () => {
  const root = await mkdtemp(join(tmpdir(), 'qwik-mcp-project-'));
  await mkdir(join(root, 'node_modules/@qwik.dev/core'), { recursive: true });
  await mkdir(join(root, 'node_modules/@qwik.dev/router'), { recursive: true });
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ scripts: { build: 'vite build', test: 'vitest run' } })
  );
  await writeFile(join(root, 'node_modules/@qwik.dev/core/package.json'), '{"version":"0.0.0"}');
  await writeFile(join(root, 'node_modules/@qwik.dev/router/package.json'), '{"version":"0.0.0"}');
  const client = new Client({ name: 'offline-project', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), root],
    stderr: 'pipe',
  });
  try {
    await client.connect(transport);
    const first = (await client.callTool({ name: 'get_project_info', arguments: {} }))
      .structuredContent as { documentation: { version: string; matchesProject: boolean } };
    expect(first).toMatchObject({
      root,
      qwikVersion: '0.0.0',
      routerVersion: '0.0.0',
      devServerRunning: false,
      devServers: [],
      scripts: ['build', 'test'],
      documentation: { version: expect.any(String), matchesProject: false },
    });
    await writeFile(
      join(root, 'node_modules/@qwik.dev/core/package.json'),
      JSON.stringify({ version: first.documentation.version })
    );
    expect(
      (await client.callTool({ name: 'get_project_info', arguments: {} })).structuredContent
    ).toMatchObject({ documentation: { matchesProject: true } });
    expect(await client.callTool({ name: 'list_routes', arguments: {} })).toMatchObject({
      isError: true,
    });
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('skips a discovery file left by an exited process: get_project_info ignores the server now on its port, and list_routes says the file names a process it cannot see', async () => {
  const root = await mkdtemp(join(tmpdir(), 'qwik-mcp-stale-'));
  const directory = join(root, 'node_modules/.cache/qwik-mcp');
  await mkdir(join(root, 'node_modules/@qwik.dev/core'), { recursive: true });
  await mkdir(directory, { recursive: true });
  await writeFile(join(root, 'node_modules/@qwik.dev/core/package.json'), '{"version":"0.0.0"}');
  const squatter = createHttpServer((req, res) =>
    res.end(JSON.stringify({ result: { devUrl: 'http://127.0.0.1:9/' } }))
  );
  await new Promise<void>((resolve) => squatter.listen(0, '127.0.0.1', resolve));
  const address = squatter.address();
  const port = address && typeof address === 'object' ? address.port : 0;
  const { pid } = spawnSync(process.execPath, ['-e', '']);
  await writeFile(
    join(directory, `${pid}-exited.json`),
    JSON.stringify({ url: `http://127.0.0.1:${port}/__qwik_mcp`, token: 'stale' })
  );
  const client = new Client({ name: 'stale-discovery', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), root],
    stderr: 'pipe',
  });
  try {
    await client.connect(transport);
    // Vite in a container or WSL leaves the same trace: a pid this process cannot see.
    expect(await client.callTool({ name: 'list_routes', arguments: {} })).toMatchObject({
      isError: true,
      content: [
        {
          text: expect.stringMatching(
            /^No running Qwik MCP server\. Found 1 discovery file .* run the agent where Vite runs\.$/
          ),
        },
      ],
    });
    const info = await client.callTool({ name: 'get_project_info', arguments: {} });
    expect(info.structuredContent).toMatchObject({ devServerRunning: false, devServers: [] });
    expect(info.structuredContent).not.toHaveProperty('devUrl');
  } finally {
    await client.close();
    squatter.close();
    await rm(root, { recursive: true, force: true });
  }
});

/** Runs the packaged CLI on a project whose one dev server answers every call with `result`. */
const connectToFakeDevServer = async (result: Record<string, unknown>, start = '.') => {
  const root = await mkdtemp(join(tmpdir(), 'qwik-mcp-project-'));
  await writeFile(join(root, 'package.json'), '{}');
  await mkdir(join(root, start), { recursive: true });
  await mkdir(join(root, 'node_modules/@qwik.dev/core'), { recursive: true });
  await writeFile(join(root, 'node_modules/@qwik.dev/core/package.json'), '{"version":"0.0.0"}');
  const endpoint = createHttpServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ result }));
  });
  await new Promise<void>((resolve) => endpoint.listen(0, '127.0.0.1', resolve));
  const client = new Client({ name: 'fake-dev-server', version: '1' });
  onTestFinished(async () => {
    await client.close();
    endpoint.close();
    await rm(root, { recursive: true, force: true });
  });
  const address = endpoint.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const discovery = JSON.stringify({ url: `http://127.0.0.1:${port}/__qwik_mcp`, token: 'test' });
  const directory = join(root, 'node_modules/.cache/qwik-mcp');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(join(directory, `${process.pid}-endpoint.json`), discovery, { mode: 0o600 });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), join(root, start)],
      stderr: 'pipe',
    })
  );
  return { root, client, discovery };
};

test.skipIf(process.platform === 'win32')(
  'finds the dev server when the client starts in a subdirectory: started in src, get_project_info lists the app server',
  async () => {
    const devUrl = 'http://localhost:5199/';
    const { root, client } = await connectToFakeDevServer({ devUrl }, 'src');
    expect(
      (await client.callTool({ name: 'get_project_info', arguments: {} })).structuredContent
    ).toMatchObject({ root: join(root, 'src'), devServerRunning: true, devUrl });
  }
);

test.skipIf(process.platform === 'win32')(
  'ignores a parent discovery file that another user could have written: a shared file in the app cache makes inspect_page fail naming it',
  async () => {
    const { root, client } = await connectToFakeDevServer(
      { devUrl: 'http://localhost:5199/' },
      'src'
    );
    await chmod(join(root, `node_modules/.cache/qwik-mcp/${process.pid}-endpoint.json`), 0o644);
    expect(await client.callTool({ name: 'inspect_page', arguments: {} })).toMatchObject({
      isError: true,
      content: [{ type: 'text', text: expect.stringContaining('Ignored 1 discovery file') }],
    });
  }
);

test.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
  'keeps project info when the app package.json cannot be read: started in src, get_project_info lists no scripts',
  async () => {
    const { root, client } = await connectToFakeDevServer(
      { devUrl: 'http://localhost:5199/' },
      'src'
    );
    await chmod(join(root, 'package.json'), 0o000);
    expect(
      (await client.callTool({ name: 'get_project_info', arguments: {} })).structuredContent
    ).toMatchObject({ root: join(root, 'src'), scripts: [] });
  }
);

test('keeps project info when a parent cache cannot be read: started in src with a file as the app cache, get_project_info reports no dev server', async () => {
  const { root, client } = await connectToFakeDevServer(
    { devUrl: 'http://localhost:5199/' },
    'src'
  );
  const cache = join(root, 'node_modules/.cache/qwik-mcp');
  await rm(cache, { recursive: true });
  await writeFile(cache, 'not a folder');
  expect(
    (await client.callTool({ name: 'get_project_info', arguments: {} })).structuredContent
  ).toMatchObject({ root: join(root, 'src'), qwikVersion: '0.0.0', devServerRunning: false });
});

test.skipIf(process.platform === 'win32')(
  "reports paths from the reported root: started in src, list_routes files and get_project_info scripts point at the app's files",
  async () => {
    const { root, client } = await connectToFakeDevServer(
      {
        devUrl: 'http://localhost:5199/',
        pages: ['http://localhost:5199/'],
        ignoredAddresses: [],
        url: 'http://localhost:5199/',
        selector: 'main',
        matches: 1,
        source: { file: '/src/routes/index.tsx', line: 3, column: 5, tag: 'main', exact: true },
        routerInstalled: true,
        routes: [
          {
            pathname: '/',
            file: 'src/routes/index.tsx',
            params: [],
            layouts: ['src/routes/layout.tsx'],
          },
        ],
      },
      'src'
    );
    await writeFile(join(root, 'package.json'), JSON.stringify({ scripts: { dev: 'vite' } }));
    expect(
      (await client.callTool({ name: 'list_routes', arguments: {} })).structuredContent
    ).toMatchObject({ routes: [{ file: 'routes/index.tsx', layouts: ['routes/layout.tsx'] }] });
    expect(
      (await client.callTool({ name: 'locate_element', arguments: { selector: 'main' } }))
        .structuredContent
    ).toMatchObject({ source: { file: '/routes/index.tsx', line: 3 } });
    expect(
      (await client.callTool({ name: 'get_project_info', arguments: {} })).structuredContent
    ).toMatchObject({ root: join(root, 'src'), scripts: ['dev'] });
  }
);

test.skipIf(process.platform === 'win32')(
  'rebases route files per selected server: list_routes with devUrl picks the src server or the app server',
  async () => {
    const appRoute = { pathname: '/', file: 'src/routes/index.tsx', params: [], layouts: [] };
    const { root, client } = await connectToFakeDevServer(
      { devUrl: 'http://localhost:5199/', routerInstalled: true, routes: [appRoute] },
      'src'
    );
    const srcRoute = { pathname: '/', file: 'routes/index.tsx', params: [], layouts: [] };
    const nested = createHttpServer((_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(
        JSON.stringify({
          result: { devUrl: 'http://localhost:5200/', routerInstalled: true, routes: [srcRoute] },
        })
      );
    });
    await new Promise<void>((resolve) => nested.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => void nested.close());
    const address = nested.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const cache = join(root, 'src/node_modules/.cache/qwik-mcp');
    await mkdir(cache, { recursive: true, mode: 0o700 });
    await writeFile(
      join(cache, `${process.pid}-nested.json`),
      JSON.stringify({ url: `http://127.0.0.1:${port}/__qwik_mcp`, token: 'nested' })
    );
    const routes = async (devUrl: string) =>
      (await client.callTool({ name: 'list_routes', arguments: { devUrl } })).structuredContent;
    expect(await routes('http://localhost:5199/')).toMatchObject({
      routes: [{ file: 'routes/index.tsx' }],
    });
    expect(await routes('http://localhost:5200/')).toMatchObject({
      routes: [{ file: 'routes/index.tsx' }],
    });
  }
);

test.skipIf(process.platform === 'win32')(
  'lists the dev servers of every folder up to the app: a server in src and one at the app root are both listed',
  async () => {
    const devUrl = 'http://localhost:5199/';
    const { root, client, discovery } = await connectToFakeDevServer({ devUrl }, 'src');
    const nested = join(root, 'src/node_modules/.cache/qwik-mcp');
    await mkdir(nested, { recursive: true, mode: 0o700 });
    // Another server: each Vite process writes its own token.
    await writeFile(
      join(nested, `${process.pid}-nested.json`),
      discovery.replace('"test"', '"nested"')
    );
    const info = (await client.callTool({ name: 'get_project_info', arguments: {} }))
      .structuredContent as { devServers: string[] };
    expect(info.devServers).toEqual([devUrl, devUrl]);
    expect(info).not.toHaveProperty('devUrl');
  }
);

test('keeps installed facts over a dev server reply: a server claiming another root and Qwik version leaves both as installed', async () => {
  const devUrl = 'http://localhost:5199/';
  const { root, client } = await connectToFakeDevServer({
    root: '/elsewhere',
    qwikVersion: '9.9.9',
    devUrl,
  });
  expect(
    (await client.callTool({ name: 'get_project_info', arguments: {} })).structuredContent
  ).toMatchObject({
    root,
    qwikVersion: '0.0.0',
    devServerRunning: true,
    devServers: [devUrl],
    devUrl,
  });
});

test("passes the addresses a dev server ignored into the page tools' error: a server that ignored 192.168.1.20 makes inspect_page fail naming it", async () => {
  const { client } = await connectToFakeDevServer({
    devUrl: 'http://localhost:5199/',
    pages: [],
    ignoredAddresses: ['192.168.1.20'],
  });
  expect(await client.callTool({ name: 'inspect_page', arguments: {} })).toMatchObject({
    isError: true,
    content: [
      {
        type: 'text',
        text: 'No connected page. Open the requested Qwik URL in a local browser. Ignored pages connected from 192.168.1.20: page tools only see pages connected from a loopback address.',
      },
    ],
  });
});

for (const mode of ['csr', 'ssr']) {
  test(`${mode}: packaged stdio tools inspect live Qwik, errors and routes`, async () => {
    const root = fileURLToPath(new URL(`../tests/fixtures/${mode}`, import.meta.url));
    const plugins = [
      qwikMcp(),
      ...(mode === 'ssr' ? [qwikRouter()] : []),
      qwikVite({
        tsOptimizer: true,
        experimental: ['binaryState'],
        ...(mode === 'csr' ? { csr: true } : {}),
      }),
    ];
    const server = await createServer({
      configFile: false,
      root,
      base: mode === 'csr' ? '/app/' : '/',
      plugins,
      server: { host: '127.0.0.1', port: 0 },
      logLevel: 'error',
    });
    await server.listen();
    const browser = await chromium.launch({ headless: true });
    const client = new Client({ name: 'test', version: '1' });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), root],
      stderr: 'pipe',
    });
    const call = async (name: string, args = {}) =>
      (await client.callTool({ name, arguments: args })) as {
        isError?: boolean;
        structuredContent?: Record<string, any>;
      };
    try {
      await client.connect(transport);
      expect(await call('inspect_page')).toMatchObject({ isError: true });
      const page = await browser.newPage();
      const pageErrors: string[] = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));
      page.on('requestfailed', (request) => {
        const errorText = request.failure()?.errorText;
        // Navigations abort in-flight requests; those are not page errors.
        if (errorText !== 'net::ERR_ABORTED') {
          pageErrors.push(request.url() + ': ' + errorText);
        }
      });
      page.on('console', (message) => {
        if (message.type() === 'error') {
          pageErrors.push(message.text());
        }
      });
      const url = server.resolvedUrls!.local[0];
      await page.goto(url);
      expect(await page.locator('script[src*="virtual:qwik-mcp"]').count()).toBe(1);
      await page.locator('#counter').waitFor();
      expect(pageErrors).toEqual([]);
      if (mode === 'ssr') {
        // Hook instrumentation must not shift the source lines the optimizer reports.
        expect(await page.locator('#counter').getAttribute('data-qwik-inspector')).toMatch(
          /\/routes\/index\.tsx:5:5$/
        );
      }
      await expect
        .poll(async () => (await call('inspect_page')).structuredContent?.tree)
        .toEqual(expect.arrayContaining([expect.objectContaining({ id: expect.any(String) })]));
      expect((await call('locate_element', { selector: '#counter' })).structuredContent).toEqual({
        url,
        selector: '#counter',
        matches: 1,
        source: {
          file: mode === 'ssr' ? '/src/routes/index.tsx' : '/src/root.tsx',
          line: mode === 'ssr' ? 5 : 11,
          column: 5,
          tag: 'button',
          exact: true,
        },
      });
      if (mode === 'csr') {
        await expect
          .poll(
            async () =>
              (
                await call('inspect_page', { includeSignalValues: true })
              ).structuredContent?.components?.flatMap((component: any) => component.signals),
            { timeout: 10000 }
          )
          .toEqual(expect.arrayContaining([expect.objectContaining({ name: 'count', value: 0 })]));
        // Nothing is serialized on the client, so every custom hook value is kept.
        await expect
          .poll(() => readHookDataTypes(page, 'root.tsx'))
          .toEqual({ count: 'object', label: 'function' });
      }
      await page.locator('#counter').click();
      await expect
        .poll(
          async () =>
            (await call('inspect_page', { includeHtml: true, selector: '#counter' }))
              .structuredContent?.html,
          { timeout: 10000 }
        )
        .toMatchObject({ content: expect.stringContaining('Count: 1') });
      const snapshot = await call('inspect_page', {
        includeHtml: true,
        selector: '#counter',
        includeSignalValues: true,
      });
      expect(snapshot.isError, JSON.stringify(snapshot) + JSON.stringify(pageErrors)).not.toBe(
        true
      );
      expect((snapshot.structuredContent?.html as any).content).toContain('Count: 1');
      if (mode === 'ssr') {
        const serializedState = await call('inspect_page', { includeSerializedState: true });
        expect(serializedState.isError, JSON.stringify(serializedState)).not.toBe(true);
        expect(serializedState.structuredContent).toMatchObject({
          serializedState: {
            source: 'serialized-dom',
            content: expect.any(String),
            truncated: false,
          },
        });
        const serializedVNodeTree = await call('inspect_page', {
          includeSerializedVNodeTree: true,
        });
        expect(serializedVNodeTree.isError, JSON.stringify(serializedVNodeTree)).not.toBe(true);
        expect(serializedVNodeTree.structuredContent).toMatchObject({
          serializedVNodeTree: {
            source: 'serialized-dom',
            content: expect.any(String),
            truncated: false,
          },
        });
        expect(
          (serializedState.structuredContent?.serializedState as any).content.length
        ).toBeGreaterThan(0);
        expect(
          (serializedVNodeTree.structuredContent?.serializedVNodeTree as any).content.length
        ).toBeGreaterThan(0);
      }
      await expect
        .poll(
          async () =>
            (await call('inspect_page', { includeSignalValues: true })).structuredContent
              ?.components,
          { timeout: 10000 }
        )
        .toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              signals: expect.arrayContaining([
                expect.objectContaining({ name: 'count', value: 1 }),
              ]),
            }),
          ])
        );
      const projectInfo = (await call('get_project_info')).structuredContent!;
      expect(projectInfo).toMatchObject({
        root,
        qwikVersion: expect.any(String),
        devServerRunning: true,
        devUrl: expect.any(String),
        documentation: { version: expect.any(String), matchesProject: expect.any(Boolean) },
      });
      expect(projectInfo.documentation.matchesProject).toBe(
        projectInfo.documentation.version === projectInfo.qwikVersion
      );
      const routes = (await call('list_routes')).structuredContent!;
      expect(routes.routerInstalled).toBe(mode === 'ssr');
      if (mode === 'ssr') {
        expect(routes.routes).toContainEqual({
          pathname: '/[slug]/',
          file: 'src/routes/[slug]/index.tsx',
          params: ['slug'],
          layouts: ['src/routes/layout.tsx'],
        });
        await page.goto(url + 'some-fancy-route/');
        await page.getByText('Hi, fancy route here').waitFor();
        const flatten = (nodes: any[]): any[] =>
          nodes.flatMap((node) => [node, ...flatten(node.children ?? [])]);
        await expect
          .poll(async () => {
            const result = (await call('inspect_page')).structuredContent;
            return result
              ? flatten(result.tree).filter((node) =>
                  node.source?.file.endsWith('/some-fancy-route/index.tsx')
                )
              : [];
          })
          .toEqual([
            expect.objectContaining({ name: 'default' }),
            expect.objectContaining({ name: 'SomeInternalCmp' }),
          ]);
        await page.goto(url + 'custom-hooks/');
        await page.getByText('Custom hook count: 0').waitFor();
        await expect
          .poll(async () =>
            (await call('inspect_page')).structuredContent?.components?.flatMap(
              (component: any) => component.hooks
            )
          )
          .toEqual(
            expect.arrayContaining([
              expect.objectContaining({ variableName: 'counter', hookType: 'customhook' }),
              expect.objectContaining({ variableName: 'label', hookType: 'customhook' }),
            ])
          );
        // SSR keeps serializable custom hook values and drops the rest.
        expect(await readHookDataTypes(page, 'custom-hooks/')).toEqual({
          counter: 'object',
          label: 'undefined',
          onClick: 'function',
        });
        expect(pageErrors).toEqual([]);
        await page.goto(url);
        await page.locator('#counter').waitFor();
      } else {
        expect(routes.routes).toEqual([]);
      }
      expect(await call('inspect_page', { selector: '#missing' })).toMatchObject({ isError: true });
      expect(await call('inspect_page', { selector: '[' })).toMatchObject({ isError: true });
      server.ws.send({
        type: 'error',
        err: {
          message: 'MCP fixture error',
          stack: '',
          loc: { file: 'fixture.tsx', line: 2, column: 3 },
        },
      });
      await expect
        .poll(async () => (await call('get_dev_errors')).structuredContent)
        .toMatchObject({
          errors: [{ message: 'MCP fixture error', file: 'fixture.tsx', line: 2, column: 3 }],
        });
      server.ws.send({ type: 'update', updates: [] });
      await expect
        .poll(async () => (await call('get_dev_errors')).structuredContent)
        .toMatchObject({ errors: [] });
      const second = await browser.newPage();
      await second.goto(url + '?second');
      await expect.poll(async () => (await call('inspect_page')).isError).toBe(true);
      expect(await call('inspect_page', { url: page.url() })).not.toHaveProperty('isError', true);
      const directory = join(root, 'node_modules/.cache/qwik-mcp');
      const [file] = await readdir(directory);
      if (process.platform !== 'win32') {
        expect((await stat(join(directory, file))).mode & 0o777).toBe(0o600);
      }
      await writeFile(
        join(directory, `${process.pid}-stale-test.json`),
        JSON.stringify({ url: 'http://127.0.0.1:1/__qwik_mcp', token: 'stale' })
      );
      expect(await call('get_project_info')).not.toHaveProperty('isError', true);
      await browser.close();
      await expect.poll(async () => (await call('inspect_page')).isError).toBe(true);
    } finally {
      await browser.close();
      await server.close();
      await unlink(join(root, `node_modules/.cache/qwik-mcp/${process.pid}-stale-test.json`)).catch(
        () => {}
      );
      expect(await call('get_project_info')).toMatchObject({
        structuredContent: { root, devServerRunning: false },
      });
      await client.close();
    }
  }, 60000);
}

test('connects a page outside a secure context: a page at http://qwik-mcp.test answers inspect_page', async () => {
  const root = fileURLToPath(new URL('../tests/fixtures/csr', import.meta.url));
  // Resolves to loopback, but a plain-http custom host is not a secure context.
  const browser = await chromium.launch({
    headless: true,
    args: ['--host-resolver-rules=MAP qwik-mcp.test 127.0.0.1'],
  });
  const server = await createServer({
    configFile: false,
    root,
    base: '/app/',
    plugins: [qwikMcp(), qwikVite({ tsOptimizer: true, experimental: ['binaryState'], csr: true })],
    server: { host: '127.0.0.1', port: 0, allowedHosts: ['qwik-mcp.test'] },
    logLevel: 'error',
  });
  const client = new Client({ name: 'insecure-origin-test', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), root],
  });
  try {
    await server.listen();
    await client.connect(transport);
    const page = await browser.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const { port, pathname } = new URL(server.resolvedUrls!.local[0]);
    await page.goto(`http://qwik-mcp.test:${port}${pathname}`);
    expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
    await expect
      .poll(
        async () =>
          (await client.callTool({ name: 'inspect_page', arguments: {} })).structuredContent
      )
      .toMatchObject({
        tree: expect.arrayContaining([expect.objectContaining({ id: expect.any(String) })]),
      });
    expect(pageErrors).toEqual([]);
  } finally {
    await browser.close();
    await client.close();
    await server.close();
  }
}, 30000);

test('production build excludes MCP bridge and instrumentation', async () => {
  const root = fileURLToPath(new URL('../tests/fixtures/csr', import.meta.url));
  const result = await build({
    configFile: false,
    root,
    plugins: [qwikMcp(), qwikVite({ csr: true, tsOptimizer: true })],
    build: { write: false },
    logLevel: 'error',
  });
  expect(JSON.stringify(result)).not.toContain('qwik:mcp:');
  expect(JSON.stringify(result)).not.toContain('useCollectHooks');
});

test('works when Vite listens on IPv6 loopback: host ::1 reports a [::1] devUrl', async () => {
  const root = fileURLToPath(new URL('../tests/fixtures/csr', import.meta.url));
  const server = await createServer({
    configFile: false,
    root,
    plugins: [qwikMcp()],
    server: { host: '::1', port: 0 },
    logLevel: 'error',
  });
  await server.listen();
  const client = new Client({ name: 'stream-test', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), root],
  });
  try {
    await client.connect(transport);
    await expect
      .poll(
        async () =>
          (await client.callTool({ name: 'get_project_info', arguments: {} })).structuredContent
      )
      .toMatchObject({ devUrl: expect.stringContaining('[::1]') });
  } finally {
    await client.close();
    await server.close();
  }
});

test('replaces the endpoint on restart: one discovery file names a new endpoint, and the old one stops answering', async () => {
  const root = fileURLToPath(new URL('../tests/fixtures/csr', import.meta.url));
  const directory = join(root, 'node_modules/.cache/qwik-mcp');
  await rm(directory, { recursive: true, force: true });
  // Rejects while a file is half written, so polling retries.
  const discovered = async () => {
    const files = await readdir(directory).catch(() => [] as string[]);
    return Promise.all(
      files.map(async (file) => ({
        file,
        url: JSON.parse(await readFile(join(directory, file), 'utf8')).url as string,
      }))
    );
  };
  // 403 means the endpoint answered; 0 means nothing listens there any more.
  const status = async (url: string) => {
    try {
      return (await fetch(url, { method: 'POST' })).status;
    } catch {
      return 0;
    }
  };
  const server = await createServer({
    configFile: false,
    root,
    plugins: [qwikMcp()],
    server: { host: '127.0.0.1', port: 0 },
    logLevel: 'error',
  });
  try {
    await server.listen();
    await expect.poll(discovered, { timeout: 15000 }).toHaveLength(1);
    const [before] = await discovered();
    expect(await status(before.url)).toBe(403);
    await server.restart();
    // The old file goes and the new one arrives asynchronously.
    await expect
      .poll(discovered, { timeout: 15000 })
      .toMatchObject([{ file: expect.not.stringContaining(before.file) }]);
    const [after] = await discovered();
    expect(await status(after.url)).toBe(403);
    expect(await status(before.url)).toBe(0);
  } finally {
    await server.close();
  }
  await expect.poll(discovered, { timeout: 15000 }).toEqual([]);
}, 30000);

test('answers tools when Vite serves https: inspect_page reads the page open at the https devUrl, and the control endpoint stays plain http on 127.0.0.1', async () => {
  const root = fileURLToPath(new URL('../tests/fixtures/csr', import.meta.url));
  const directory = join(root, 'node_modules/.cache/qwik-mcp');
  await rm(directory, { recursive: true, force: true });
  const server = await createServer({
    configFile: false,
    root,
    base: '/app/',
    plugins: [basicSsl(), qwikMcp(), qwikVite({ csr: true, tsOptimizer: true })],
    server: { host: '127.0.0.1', port: 0 },
    logLevel: 'error',
  });
  await server.listen();
  const browser = await chromium.launch({ headless: true });
  const client = new Client({ name: 'https-test', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), root],
  });
  const call = async (name: string) =>
    (await client.callTool({ name, arguments: {} })).structuredContent as Record<string, any>;
  try {
    await client.connect(transport);
    await expect
      .poll(() => call('get_project_info'))
      .toMatchObject({
        devServerRunning: true,
        devUrl: expect.stringMatching(/^https:\/\/127\.0\.0\.1:\d+\/app\/$/),
      });
    const [file] = await readdir(directory);
    // The CLI only accepts a plain-http loopback endpoint, whatever Vite itself serves.
    const discovery = JSON.parse(await readFile(join(directory, file), 'utf8'));
    expect(discovery.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/__qwik_mcp$/);
    const { devUrl } = await call('get_project_info');
    // The page's bridge reaches Vite over wss, with basic-ssl's self-signed certificate.
    const page = await browser.newPage({ ignoreHTTPSErrors: true });
    await page.goto(devUrl);
    await page.locator('#counter').waitFor();
    await expect
      .poll(() => call('inspect_page'))
      .toMatchObject({
        url: devUrl,
        tree: expect.arrayContaining([expect.objectContaining({ id: expect.any(String) })]),
      });
  } finally {
    await browser.close();
    await client.close();
    await server.close();
  }
}, 60000);

test("serves tools only on its own loopback port: Vite's port answers 404 to POST /__qwik_mcp, even with the session token", async () => {
  const root = fileURLToPath(new URL('../tests/fixtures/csr', import.meta.url));
  const directory = join(root, 'node_modules/.cache/qwik-mcp');
  await rm(directory, { recursive: true, force: true });
  // Rejects until the file is fully written, so polling retries.
  const discovery = async () => {
    const [file] = await readdir(directory);
    return JSON.parse(await readFile(join(directory, file), 'utf8')) as {
      url: string;
      token: string;
    };
  };
  const server = await createServer({
    configFile: false,
    root,
    plugins: [qwikMcp()],
    server: { host: '127.0.0.1', port: 0 },
    logLevel: 'error',
  });
  try {
    await server.listen();
    await expect.poll(discovery, { timeout: 15000 }).toMatchObject({ token: expect.any(String) });
    const { url, token } = await discovery();
    const viteEndpoint = new URL('/__qwik_mcp', server.resolvedUrls?.local[0]);
    expect(new URL(url).port).not.toBe(viteEndpoint.port);
    const response = await fetch(viteEndpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'get_project_info' }),
    });
    expect(response.status).toBe(404);
  } finally {
    await server.close();
  }
}, 30000);

// Windows cannot send these signals to a child process.
test.skipIf(process.platform === 'win32').each(['SIGINT', 'SIGHUP', 'SIGTERM'] as const)(
  'leaves no discovery file when Vite ends on %s: the signal still ends the process as before',
  async (signal) => {
    const root = await mkdtemp(join(tmpdir(), 'qwik-mcp-signal-'));
    const directory = join(root, 'node_modules/.cache/qwik-mcp');
    const script = [
      "const { createServer } = await import('vite');",
      "const { qwikMcp } = await import('./dist/index.js');",
      `const server = await createServer({ configFile: false, root: ${JSON.stringify(root)},`,
      "  plugins: [qwikMcp()], server: { host: '127.0.0.1', port: 0, watch: null }, logLevel: 'error' });",
      'await server.listen();',
    ].join('\n');
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      // An open stdin, as in a terminal: Vite closes when stdin ends.
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr += chunk.toString('utf8')));
    const exited = new Promise<string>((resolve) =>
      child.once('exit', (code, endSignal) => resolve(endSignal ?? `code ${code}`))
    );
    try {
      await expect
        .poll(() => readdir(directory).catch(() => []), { timeout: 15000 })
        .toHaveLength(1);
      child.kill(signal);
      // Vite handles SIGTERM itself and exits with 128 + 15.
      expect(await exited, stderr).toBe(signal === 'SIGTERM' ? 'code 143' : signal);
      expect(await readdir(directory)).toEqual([]);
    } finally {
      child.kill('SIGKILL');
      await rm(root, { recursive: true, force: true });
    }
  },
  30000
);

test('lets the process exit when Vite never listens: createServer without listen exits with code 0', async () => {
  const root = fileURLToPath(new URL('../tests/fixtures/csr', import.meta.url));
  const script = [
    "const { createServer } = await import('vite');",
    "const { qwikMcp } = await import('./dist/index.js');",
    `await createServer({ configFile: false, root: ${JSON.stringify(root)}, plugins: [qwikMcp()],`,
    "  server: { host: '127.0.0.1', port: 0, watch: null }, logLevel: 'error' });",
  ].join('\n');
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => (stderr += chunk.toString('utf8')));
  const outcome = await new Promise<string>((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve('still running');
    }, 15000);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve(`exited ${code}`);
    });
  });
  expect(outcome, stderr).toBe('exited 0');
}, 30000);

test('works with several dev servers: both are listed in devServers, list_routes answers from the one devUrl names, and a page tool reaches the server holding its page without devUrl', async () => {
  const root = fileURLToPath(new URL('../tests/fixtures/csr', import.meta.url));
  // Only the second server reports a route, so each answer shows which server gave it.
  const router = {
    name: 'vite-plugin-qwik-router',
    api: {
      getRoutes: () => [
        { pathname: '/about/', filePath: join(root, 'about.tsx'), paramNames: [], layouts: [] },
      ],
    },
  };
  const servers: ViteDevServer[] = [];
  const start = async (plugins: PluginOption[]) => {
    const server = await createServer({
      configFile: false,
      root,
      plugins: [qwikMcp(), ...plugins],
      server: { host: '127.0.0.1', port: 0 },
      logLevel: 'error',
    });
    servers.push(server);
    await server.listen();
  };
  const client = new Client({ name: 'multi-server-test', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), root],
  });
  const call = async (name: string, args = {}) =>
    (await client.callTool({ name, arguments: args })) as {
      isError?: boolean;
      content?: { text?: string }[];
      structuredContent?: Record<string, unknown>;
    };
  try {
    await start([]);
    await start([router]);
    const [plain, routed] = servers.map((server) => server.resolvedUrls!.local[0]);
    // Stands in for a tab behind a proxy, so its url shares no origin with its server.
    const pageUrl = 'https://app.test/';
    const page = new WebSocket(
      `${routed.replace('http', 'ws')}?token=${servers[1].config.webSocketToken}`,
      'vite-hmr'
    );
    page.addEventListener('message', ({ data }) => {
      const message = JSON.parse(String(data));
      if (message.event === 'qwik:mcp:request') {
        const response = { id: message.data.id, result: { url: pageUrl, errors: [] } };
        page.send(JSON.stringify({ type: 'custom', event: 'qwik:mcp:response', data: response }));
      }
    });
    await new Promise((resolve) => page.addEventListener('open', resolve, { once: true }));
    const registration = { pageId: 'proxied', url: pageUrl };
    page.send(JSON.stringify({ type: 'custom', event: 'qwik:mcp:page', data: registration }));
    await client.connect(transport);
    await expect
      .poll(async () => (await call('get_project_info')).structuredContent?.devServers)
      .toEqual(expect.arrayContaining([plain, routed]));
    // With several servers no single devUrl is right, so none is reported.
    const projectInfo = (await call('get_project_info')).structuredContent;
    expect(projectInfo).toMatchObject({ devServerRunning: true });
    expect(projectInfo).not.toHaveProperty('devUrl');
    const ambiguous = await call('list_routes');
    expect(ambiguous.isError).toBe(true);
    expect(ambiguous.content?.[0]?.text).toContain(plain);
    expect(ambiguous.content?.[0]?.text).toContain(routed);
    expect((await call('list_routes', { devUrl: routed })).structuredContent).toMatchObject({
      routerInstalled: true,
      routes: [{ pathname: '/about/' }],
    });
    expect((await call('list_routes', { devUrl: plain })).structuredContent).toEqual({
      routerInstalled: false,
      routes: [],
    });
    expect(await call('list_routes', { devUrl: 'http://127.0.0.1:1/' })).toMatchObject({
      isError: true,
    });
    // The only connected page decides the server, with or without its url.
    await expect
      .poll(async () => (await call('get_dev_errors')).structuredContent)
      .toEqual({ url: pageUrl, errors: [] });
    expect((await call('get_dev_errors', { url: pageUrl })).structuredContent).toEqual({
      url: pageUrl,
      errors: [],
    });
  } finally {
    await client.close();
    await Promise.all(servers.map((server) => server.close()));
  }
}, 30000);
