import type { ResolvedServerUrls } from 'vite';

/** Vite lists a specific non-loopback host under network, not local. */
export function devServerUrl(resolved: ResolvedServerUrls | undefined): string | undefined {
  return resolved?.local[0] ?? resolved?.network[0];
}

/** A stale discovery file's port may now belong to another process. */
export function isLiveDiscoveryFile(file: string): boolean {
  const pid = Number(/^(\d+)-/.exec(file)?.[1]);
  if (!pid) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    // ESRCH: the writer exited. EPERM: another user's process reuses its pid.
    return false;
  }
}

const noServer = 'No running Qwik MCP server. Start Vite with qwikMcp().';

/** Picks the dev server a tool acts on, and refuses to guess between several. */
export function selectDevServer<T extends { devUrl?: string }>(
  servers: T[],
  devUrl: string | undefined
): T {
  if (!servers.length) {
    throw new Error(noServer);
  }
  const running = servers.map((server) => server.devUrl ?? 'one without a devUrl').join(', ');
  if (devUrl !== undefined) {
    // Each server reports one url; only its origin names it.
    const origin = URL.parse(devUrl)?.origin;
    const matches = origin
      ? servers.filter((server) => server.devUrl && URL.parse(server.devUrl)?.origin === origin)
      : [];
    if (!matches.length) {
      throw new Error(`No Qwik dev server runs at ${devUrl}. Running: ${running}.`);
    }
    if (matches.length > 1) {
      throw new Error(`Several Qwik dev servers report ${origin}. Stop the extra servers.`);
    }
    return matches[0];
  }
  if (servers.length > 1) {
    throw new Error(
      `Several Qwik dev servers are running in this project. Pass devUrl with one of: ${running}.`
    );
  }
  return servers[0];
}

/** Page tools only see loopback pages, so the error names the addresses they ignored. */
export function noConnectedPage(ignoredAddresses: string[]): string {
  const ignored = ignoredAddresses.length
    ? ` Ignored pages connected from ${ignoredAddresses.join(', ')}: page tools only see pages connected from a loopback address.`
    : '';
  return `No connected page. Open the requested Qwik URL in a local browser.${ignored}`;
}

/** Picks the dev server holding the page a page tool acts on. */
export function selectPageServer<T extends { pages: string[]; ignoredAddresses: string[] }>(
  servers: T[],
  url: string | undefined
): T {
  if (!servers.length) {
    throw new Error(noServer);
  }
  // By the pages each server reports: a page may use another host name or a proxy.
  const matches = servers.flatMap((server) =>
    server.pages.filter((page) => !url || page === url).map((page) => ({ server, page }))
  );
  if (!matches.length) {
    throw new Error(
      noConnectedPage([...new Set(servers.flatMap((server) => server.ignoredAddresses))])
    );
  }
  if (matches.length > 1) {
    throw new Error(
      `Multiple pages are connected. Supply a unique url or close duplicate tabs: ${matches.map((match) => match.page).join(', ')}`
    );
  }
  return matches[0].server;
}
