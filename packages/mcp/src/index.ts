import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  createServer as createControlEndpoint,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { createRequire } from 'node:module';
import { rmSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { constants } from 'node:os';
import { join, relative } from 'node:path';
import type { Plugin, ViteDevServer, WebSocketClient } from 'vite';
import { transformComponentFile } from '../../devtools/plugin/src/transforms/component-transform';
import useCollectHooks from '../../devtools/plugin/src/virtualmodules/useCollectHooks';
import { createHookRuntime } from '../../devtools/plugin/src/runtime/create-hook-runtime';
import { createVNodeRuntime } from '../../devtools/plugin/src/runtime/create-vnode-runtime';
import { VIRTUAL_QWIK_DEVTOOLS_KEY } from '../../devtools/kit/src/protocol/hooks';
import { inspectInput, locateInput, type ToolName } from './protocol';
import { devServerUrl } from './dev-servers';
import { isLoopback } from './access';

const bridgeId = 'virtual:qwik-mcp';
const endpoint = '/__qwik_mcp';
// Remote pages are unauthenticated, so they must not fill the log.
const ignoredAddressReports = 20;
const controlHost = '127.0.0.1';
const exitSignals = ['SIGINT', 'SIGHUP'] as const;
/** Read-only inspection for local development, independent of the DevTools UI. */
export function qwikMcp(): Plugin {
  let server: ViteDevServer;
  const token = randomBytes(32).toString('hex');
  const expectedAuthorization = Buffer.from(`Bearer ${token}`);
  const pages = new Map<string, { url: string; client: WebSocketClient }>();
  const socketAddresses = new WeakMap<object, string | undefined>();
  const pending = new Map<
    string,
    {
      client: WebSocketClient;
      resolve: (result: Record<string, unknown>) => void;
      reject: (error: Error) => void;
    }
  >();
  /** False on a Vite server without its own HTTP server or HMR, such as Vitest's. */
  let enabled = true;
  const trackedClients = new WeakSet<WebSocketClient>();
  const ignoredAddresses = new Set<string>();
  // Logs the socket's address, since the page chooses its own url.
  const reportIgnoredPage = (address: string | undefined) => {
    if (
      !address ||
      ignoredAddresses.has(address) ||
      ignoredAddresses.size >= ignoredAddressReports
    ) {
      return;
    }
    ignoredAddresses.add(address);
    server.config.logger.warn(
      `Qwik MCP is ignoring pages connected from ${address}: page tools only see pages connected from a loopback address.`
    );
  };
  // Vite resolves its urls only once it listens.
  const devUrl = () => devServerUrl(server.resolvedUrls ?? undefined);
  const version = (name: string) => {
    const require = createRequire(join(server.config.root, 'package.json'));
    try {
      return require(`${name}/package.json`).version as string;
    } catch {
      throw new Error(`Cannot resolve ${name} in ${server.config.root}.`);
    }
  };
  const router = () =>
    server.config.plugins.find((plugin) => plugin.name === 'vite-plugin-qwik-router')?.api as
      | {
          getRoutes(): {
            pathname: string;
            filePath: string;
            paramNames: string[];
            layouts: { filePath: string }[];
          }[];
        }
      | undefined;
  const pageToolInputs = {
    get_dev_errors: inspectInput,
    inspect_page: inspectInput,
    locate_element: locateInput,
  };
  const call = async (name: ToolName, args: Record<string, unknown>) => {
    if (name === 'get_project_info') {
      const url = devUrl();
      return {
        root: server.config.root,
        qwikVersion: version('@qwik.dev/core'),
        ...(router() ? { routerVersion: version('@qwik.dev/router') } : {}),
        ...(url ? { devUrl: url } : {}),
      };
    }
    if (name === 'list_routes') {
      return {
        routerInstalled: !!router(),
        routes:
          router()
            ?.getRoutes()
            .map((route) => ({
              pathname: route.pathname,
              file: relative(server.config.root, route.filePath),
              params: route.paramNames,
              layouts: route.layouts.map((layout) => relative(server.config.root, layout.filePath)),
            })) ?? [],
      };
    }
    if (!Object.hasOwn(pageToolInputs, name)) {
      throw new Error('Unknown MCP tool.');
    }
    args = pageToolInputs[name as keyof typeof pageToolInputs].parse(args);
    const matches = [...pages.values()].filter((page) => !args.url || page.url === args.url);
    if (!matches.length) {
      const ignored = ignoredAddresses.size
        ? ` Ignored pages connected from ${[...ignoredAddresses].join(', ')}: page tools only see pages connected from a loopback address.`
        : '';
      throw new Error(
        `No connected page. Open the requested Qwik URL in a local browser.${ignored}`
      );
    }
    if (matches.length !== 1) {
      throw new Error(
        `Multiple pages are connected. Supply a unique url or close duplicate tabs: ${matches.map((page) => page.url).join(', ')}`
      );
    }
    const client = matches[0].client;
    const id = randomUUID();
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Page did not respond. Reload the page and retry.'));
      }, 5000);
      pending.set(id, {
        client,
        resolve: (result) => {
          clearTimeout(timeout);
          resolve(result);
        },
        reject: (error) => {
          clearTimeout(timeout);
          reject(error);
        },
      });
      client.send({ type: 'custom', event: 'qwik:mcp:request', data: { id, name, args } });
    });
  };
  // Constant time, so response timing cannot leak the token.
  const isAuthorized = (header: string | undefined) => {
    const given = Buffer.from(header ?? '');
    return (
      given.length === expectedAuthorization.length && timingSafeEqual(given, expectedAuthorization)
    );
  };
  const handleControlRequest = async (req: IncomingMessage, res: ServerResponse) => {
    if (req.url?.split('?')[0] !== endpoint) {
      res.writeHead(404).end();
      return;
    }
    if (
      !isLoopback(req.socket.remoteAddress) ||
      !isAuthorized(req.headers.authorization) ||
      req.headers.origin ||
      // A DNS-rebinding page sends its own host name.
      req.headers.host !== `${controlHost}:${req.socket.localPort}`
    ) {
      res.writeHead(403).end();
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    try {
      let body = Buffer.alloc(0);
      for await (const chunk of req) {
        body = Buffer.concat([body, chunk]);
        if (body.length > 8192) {
          throw new Error('MCP request is too large.');
        }
      }
      const { name, args } = JSON.parse(body.toString('utf8'));
      const result = await call(name, args ?? {});
      res.end(JSON.stringify({ result }));
    } catch (error) {
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
    }
  };
  return {
    name: 'qwik-mcp',
    apply: 'serve',
    enforce: 'pre',
    resolveId(id) {
      const normalized = id
        .replace(/^\/?@id\//, '')
        .replace(/^\//, '')
        .split('?')[0];
      if (normalized === bridgeId || normalized === VIRTUAL_QWIK_DEVTOOLS_KEY) {
        return `/${normalized}`;
      }
    },
    async load(id) {
      if (id === `/${VIRTUAL_QWIK_DEVTOOLS_KEY}`) {
        return useCollectHooks;
      }
      if (id === `/${bridgeId}`) {
        return (
          createHookRuntime() +
          createVNodeRuntime() +
          (await readFile(new URL('../dist/browser.js', import.meta.url), 'utf8'))
        );
      }
    },
    // Runs before the optimizer, which has no input sourcemap: never add or remove source lines.
    transform(code, id) {
      if (
        enabled &&
        /\.[jt]sx(?:\?|$)/.test(id) &&
        !id.includes('/node_modules/') &&
        code.includes('component$')
      ) {
        return { code: transformComponentFile(code, id), map: null };
      }
    },
    transformIndexHtml() {
      if (!enabled) {
        return;
      }
      return [
        {
          tag: 'script',
          attrs: { type: 'module', src: `${server.config.base}@id/${bridgeId}` },
          injectTo: 'head',
        },
      ];
    },
    configureServer(vite) {
      server = vite;
      const { httpServer } = server;
      if (!httpServer || server.config.server.hmr === false) {
        enabled = false;
        server.config.logger.info(
          'qwikMcp is off: it needs a Vite server with its own HTTP server and HMR enabled.'
        );
        return;
      }
      const directory = join(server.config.root, 'node_modules/.cache/qwik-mcp');
      // Per server: a restart starts the next server before closing this one.
      const discoveryFile = join(directory, `${process.pid}-${randomUUID()}.json`);
      // Its own plain-http listener, so Vite itself may serve https.
      const control = createControlEndpoint((req, res) => {
        handleControlRequest(req, res).catch(() => res.destroy());
      });
      // Unhandled, a listen error would crash the dev server.
      control.on('error', (error) => {
        server.config.logger.error(`Qwik MCP endpoint is unavailable: ${error}`);
      });
      // Synchronous, since the process exits right after a signal or Vite's close on SIGTERM.
      const removeDiscoveryFile = () => {
        for (const signal of exitSignals) {
          process.off(signal, onExitSignal);
        }
        rmSync(discoveryFile, { force: true });
      };
      // Ctrl+C and a closed terminal end the process without Vite's close.
      const onExitSignal = (signal: NodeJS.Signals) => {
        removeDiscoveryFile();
        if (process.listenerCount(signal)) {
          return;
        }
        // No other listener: end the process as the signal would have.
        try {
          process.kill(process.pid, signal);
        } catch {
          process.exit(128 + constants.signals[signal]);
        }
      };
      control.once('listening', async () => {
        const address = control.address();
        if (!address || typeof address === 'string') {
          return;
        }
        const url = `http://${controlHost}:${address.port}${endpoint}`;
        try {
          await mkdir(directory, { recursive: true, mode: 0o700 });
          await writeFile(discoveryFile, JSON.stringify({ url, token }), {
            mode: 0o600,
            flag: 'wx',
          });
        } catch (error) {
          server.config.logger.error(`Cannot write Qwik MCP discovery file: ${error}`);
          return;
        }
        for (const signal of exitSignals) {
          process.on(signal, onExitSignal);
        }
      });
      // Vite emits close only after listening, so start no earlier.
      httpServer.once('listening', () => {
        control.listen({ host: controlHost, port: 0 });
      });
      httpServer.once('close', () => {
        control.closeAllConnections();
        control.close();
        removeDiscoveryFile();
      });
      server.ws.on('connection', (socket, request) => {
        socketAddresses.set(socket, request.socket.remoteAddress);
      });
      server.ws.on('qwik:mcp:page', (page: { pageId: string; url: string }, client) => {
        const address = socketAddresses.get(client.socket);
        if (!isLoopback(address)) {
          reportIgnoredPage(address);
          return;
        }
        if (typeof page?.pageId !== 'string' || typeof page.url !== 'string') {
          return;
        }
        try {
          if (!['http:', 'https:'].includes(new URL(page.url).protocol)) {
            return;
          }
        } catch {
          return;
        }
        if (pages.has(page.pageId) && pages.get(page.pageId)!.client !== client) {
          return;
        }
        pages.set(page.pageId, { url: page.url, client });
        if (trackedClients.has(client)) {
          return;
        }
        trackedClients.add(client);
        client.socket.once('close', () => {
          for (const [id, page] of pages) {
            if (page.client === client) {
              pages.delete(id);
            }
          }
          for (const [id, request] of pending) {
            if (request.client === client) {
              pending.delete(id);
              request.reject(new Error('Page disconnected.'));
            }
          }
        });
      });
      server.ws.on('qwik:mcp:leave', (page: { pageId?: string }, client) => {
        if (page?.pageId && pages.get(page.pageId)?.client === client) {
          pages.delete(page.pageId);
        }
      });
      server.ws.on(
        'qwik:mcp:response',
        (response: { id: string; result: Record<string, unknown>; error?: string }, client) => {
          const request = pending.get(response?.id);
          if (!request || request.client !== client) {
            return;
          }
          pending.delete(response.id);
          if (response.error) {
            request.reject(new Error(response.error));
          } else {
            request.resolve(response.result);
          }
        }
      );
    },
  };
}
