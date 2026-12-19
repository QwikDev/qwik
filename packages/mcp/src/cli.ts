#!/usr/bin/env node
import { readdir, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createMcpServer } from './server';
import type { ToolName } from './protocol';
import { loadDocs } from './docs';
import { discoveryDirectory, projectDirectories } from './project-root';
import { isLiveDiscoveryFile, selectDevServer, selectPageServer } from './dev-servers';

const directories = projectDirectories(resolve(process.argv[2] ?? process.cwd()));
const root = directories[directories.length - 1];
async function readProjectInfo() {
  const require = createRequire(join(root, 'package.json'));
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
  try {
    const project = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    if (project.scripts && typeof project.scripts === 'object' && !Array.isArray(project.scripts)) {
      scripts = Object.keys(project.scripts).filter(
        (name) => typeof project.scripts[name] === 'string'
      );
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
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
    const directory = discoveryDirectory(directories);
    let files: string[];
    let skipped: number;
    try {
      const discovered = (await readdir(directory)).filter((file) => file.endsWith('.json'));
      files = discovered.filter(isLiveDiscoveryFile);
      skipped = discovered.length - files.length;
    } catch (error) {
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
    const sessions = await Promise.all(
      files.map(async (file) => {
        try {
          const session = JSON.parse(await readFile(join(directory, file), 'utf8'));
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
          return { session, reply };
        } catch {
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
      .map(({ session, reply }) => {
        const { devUrl, pages, ignoredAddresses } = reply.result ?? {};
        return {
          session,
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
    if (!servers.length && skipped) {
      throw new Error(
        `No running Qwik MCP server. Found ${skipped} discovery ${skipped === 1 ? 'file' : 'files'} whose Vite process has exited or runs where this agent cannot see it, such as in a container or WSL. Start Vite with qwikMcp(), or run the agent where Vite runs.`
      );
    }
    const { session } =
      name === 'list_routes'
        ? selectDevServer(servers, typeof args.devUrl === 'string' ? args.devUrl : undefined)
        : selectPageServer(servers, typeof args.url === 'string' ? args.url : undefined);
    const reply = await callVite(session, name, args);
    if (reply.error) {
      throw new Error(reply.error);
    }
    return reply.result!;
  })
);
