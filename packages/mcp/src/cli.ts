#!/usr/bin/env node
import { readdir, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createMcpServer } from './server';
import type { ToolName } from './protocol';
import { loadDocs } from './docs';
import {
  discoveryCaches,
  projectDirectories,
  scriptsDirectory,
  readProjectFile,
  rebaseResult,
  UntrustedFile,
} from './project-root';
import { isLiveDiscoveryFile, selectDevServer, selectPageServer } from './dev-servers';

const root = resolve(process.argv[2] ?? process.cwd());
const directories = projectDirectories(root);
async function readProjectInfo() {
  // Inside node_modules, since Node would otherwise fail on an unreadable parent package.json.
  const require = createRequire(join(root, 'node_modules/package.json'));
  const version = async (name: string) =>
    JSON.parse(await readFile(require.resolve(`${name}/package.json`), 'utf8')).version as string;
  let qwikVersion: string;
  try {
    qwikVersion = await version('@qwik.dev/core');
  } catch {
    throw new Error(`Cannot resolve @qwik.dev/core in ${root}.`);
  }
  let routerVersion: string | undefined;
  try {
    routerVersion = await version('@qwik.dev/router');
  } catch {
    // Router is optional.
  }
  let scripts: string[] = [];
  const directory = scriptsDirectory(directories);
  // Without file owners to check, a parent folder's package.json cannot be trusted.
  const fromParent = directory !== root && !!process.getuid;
  try {
    const project = JSON.parse(
      await readProjectFile(join(fromParent ? directory : root, 'package.json'), fromParent, 0o022)
    );
    if (project.scripts && typeof project.scripts === 'object' && !Array.isArray(project.scripts)) {
      scripts = Object.keys(project.scripts).filter(
        (name) => typeof project.scripts[name] === 'string'
      );
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    // An untrusted or unreadable parent package.json lists no scripts, like a missing one.
    const unreadableParent = fromParent && code === 'EACCES';
    if (
      !(error instanceof UntrustedFile) &&
      code !== 'ENOENT' &&
      code !== 'ELOOP' &&
      !unreadableParent
    ) {
      throw error;
    }
  }
  const documentationVersion = (await loadDocs()).version;
  return {
    root,
    qwikVersion,
    ...(routerVersion ? { routerVersion } : {}),
    scripts,
    documentation: {
      version: documentationVersion,
      matchesProject: documentationVersion === qwikVersion,
    },
  };
}

async function callVite(
  session: { url: string; token: string },
  name: ToolName,
  args: Record<string, unknown>
) {
  const response = await fetch(session.url, {
    method: 'POST',
    headers: { authorization: `Bearer ${session.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ name, args }),
    signal: AbortSignal.timeout(7000),
    redirect: 'error',
  });
  if (!response.ok) {
    throw new Error('Qwik MCP endpoint is unavailable.');
  }
  return (await response.json()) as { result?: Record<string, unknown>; error?: string };
}

serveStdio(() =>
  createMcpServer(async (name, args) => {
    const projectInfo = name === 'get_project_info' ? await readProjectInfo() : undefined;
    const files: { path: string; fromParent: boolean; viteRoot: string }[] = [];
    let skipped = 0;
    let read = false;
    let error: unknown;
    for (const [index, cache] of discoveryCaches(directories).entries()) {
      try {
        const discovered = (await readdir(cache)).filter((file) => file.endsWith('.json'));
        const live = discovered.filter(isLiveDiscoveryFile);
        // Vite writes to <vite root>/node_modules/.cache/qwik-mcp.
        const viteRoot = resolve(cache, '../../..');
        files.push(
          ...live.map((file) => ({ path: join(cache, file), fromParent: index > 0, viteRoot }))
        );
        skipped += discovered.length - live.length;
        read = true;
      } catch (cause) {
        // The given folder's own error decides, so a parent's cannot hide installed facts.
        error ??= cause;
      }
    }
    if (!read) {
      if (projectInfo && (error as NodeJS.ErrnoException).code === 'ENOENT') {
        return { ...projectInfo, devServers: [], devServerRunning: false };
      }
      if (projectInfo) {
        throw error;
      }
      throw new Error(
        `No Qwik MCP server in ${root}. Add qwikMcp() to Vite and start the development server.`
      );
    }
    let untrusted = 0;
    const sessions = await Promise.all(
      files.map(async ({ path, fromParent, viteRoot }) => {
        try {
          const session = JSON.parse(await readProjectFile(path, fromParent, 0o077));
          const url = new URL(session.url);
          if (
            url.protocol !== 'http:' ||
            url.hostname !== '127.0.0.1' ||
            url.pathname !== '/__qwik_mcp' ||
            url.search ||
            url.hash ||
            url.username ||
            url.password ||
            typeof session.token !== 'string'
          ) {
            return null;
          }
          const reply = await callVite(session, 'get_project_info', {});
          return { session, reply, viteRoot };
        } catch (error) {
          if (error instanceof UntrustedFile || (error as NodeJS.ErrnoException).code === 'ELOOP') {
            untrusted++;
          }
          return null;
        }
      })
    );
    const strings = (value: unknown) =>
      Array.isArray(value)
        ? value.filter((item: unknown): item is string => typeof item === 'string')
        : [];
    const servers = sessions
      .filter((entry) => entry !== null)
      // A symlinked cache can list one server twice.
      .filter(
        (entry, index, all) =>
          all.findIndex((other) => other.session.token === entry.session.token) === index
      )
      .map(({ session, reply, viteRoot }) => {
        const { devUrl, pages, ignoredAddresses } = reply.result ?? {};
        return {
          session,
          viteRoot,
          devUrl: typeof devUrl === 'string' ? devUrl : undefined,
          pages: strings(pages),
          ignoredAddresses: strings(ignoredAddresses),
        };
      });
    if (projectInfo) {
      const devServers = servers.flatMap((server) => (server.devUrl ? [server.devUrl] : []));
      // Servers add only devUrl, and only one server's devUrl is unambiguous.
      const devUrl = servers.length === 1 ? servers[0].devUrl : undefined;
      return {
        ...projectInfo,
        ...(devUrl ? { devUrl } : {}),
        devServers,
        devServerRunning: servers.length > 0,
      };
    }
    if (!servers.length && untrusted) {
      throw new Error(
        `No running Qwik MCP server. Ignored ${untrusted} discovery ${untrusted === 1 ? 'file' : 'files'} in a parent folder whose owner or permissions do not show that only this user wrote them, as on shared folders or drives without Unix permissions. Start the agent in Vite's root.`
      );
    }
    if (!servers.length && skipped) {
      throw new Error(
        `No running Qwik MCP server. Found ${skipped} discovery ${skipped === 1 ? 'file' : 'files'} whose Vite process has exited or runs where this agent cannot see it, such as in a container or WSL. Start Vite with qwikMcp(), or run the agent where Vite runs.`
      );
    }
    const { session, viteRoot } =
      name === 'list_routes'
        ? selectDevServer(servers, typeof args.devUrl === 'string' ? args.devUrl : undefined)
        : selectPageServer(servers, typeof args.url === 'string' ? args.url : undefined);
    const reply = await callVite(session, name, args);
    if (reply.error) {
      throw new Error(reply.error);
    }
    // Vite reports files from its own root; clients resolve them from the reported root.
    return viteRoot === root ? reply.result! : rebaseResult(name, reply.result!, viteRoot, root);
  })
);
