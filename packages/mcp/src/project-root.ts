import { constants, readdirSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';

const isFile = (path: string) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/** From `directory` up to the nearest one with a package.json: clients may start in a subdirectory. */
export function projectDirectories(directory: string): string[] {
  // A wrong path should fail on that path, not select another project.
  try {
    if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
      return [directory];
    }
  } catch {
    return [directory];
  }
  const directories: string[] = [];
  for (let current = directory; ; current = dirname(current)) {
    directories.push(current);
    if (isFile(join(current, 'package.json'))) {
      return directories;
    }
    if (dirname(current) === current) {
      return [directory];
    }
  }
}

/** The folder whose scripts apply: the nearest one with a package.json or an installed node_modules. */
export function scriptsDirectory(directories: string[]): string {
  // Tools such as Vite create dot folders like node_modules/.cache, which install nothing.
  const installed = (directory: string) => {
    try {
      return readdirSync(join(directory, 'node_modules')).some((entry) => !entry.startsWith('.'));
    } catch {
      return false;
    }
  };
  return (
    directories.find(
      (directory) => isFile(join(directory, 'package.json')) || installed(directory)
    ) ?? directories[0]
  );
}

/** Rewrites a live tool's file paths from Vite's root to the reported root. */
export function rebaseResult(
  name: string,
  result: Record<string, any>,
  viteRoot: string,
  root: string
): Record<string, any> {
  // inspect_page reports absolute paths, so only these two tools need rebasing.
  const rebase = (file: unknown) =>
    typeof file === 'string' ? relative(root, join(viteRoot, file)) : file;
  // Dev locations are Vite URLs: /src/... inside its root, /@fs/... for absolute paths.
  const rebaseUrl = (url: unknown) => {
    // An absolute path can appear when Vite has no module URL for the file yet.
    if (
      typeof url !== 'string' ||
      !url.startsWith('/') ||
      url.startsWith('/@fs/') ||
      url.startsWith(viteRoot + '/')
    ) {
      return url;
    }
    const file = join(viteRoot, url.slice(1));
    const path = relative(root, file);
    // Vite's own form for a file outside the root: /@fs/ and its absolute path.
    return path === '..' || path.startsWith('../') ? '/@fs' + file : '/' + path;
  };
  if (name === 'list_routes' && Array.isArray(result.routes)) {
    return {
      ...result,
      routes: result.routes.map((route: Record<string, any>) => ({
        ...route,
        file: rebase(route.file),
        layouts: Array.isArray(route.layouts) ? route.layouts.map(rebase) : route.layouts,
      })),
    };
  }
  if (name === 'locate_element' && result.source) {
    return { ...result, source: { ...result.source, file: rebaseUrl(result.source.file) } };
  }
  return result;
}

/** Vite writes discovery files under its own root, which may be above where the client started. */
export function discoveryCaches(directories: string[]): string[] {
  const caches = directories.map((directory) => join(directory, 'node_modules/.cache/qwik-mcp'));
  // Without file owners to check, a parent folder's cache cannot be trusted.
  return process.getuid ? caches : caches.slice(0, 1);
}

/**
 * Reads a project file. A file from a parent folder, which may be shared, must be one that only
 * this user could have written; `blockedBits` are the permission bits it must not have.
 */
export async function readProjectFile(
  file: string,
  fromParent: boolean,
  blockedBits: number
): Promise<string> {
  const handle = await open(
    file,
    fromParent ? constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK : 'r'
  );
  try {
    if (fromParent) {
      const stats = await handle.stat();
      if (!stats.isFile() || stats.uid !== process.getuid!() || (stats.mode & blockedBits) !== 0) {
        throw new UntrustedFile();
      }
    }
    return await handle.readFile('utf8');
  } finally {
    await handle.close();
  }
}

export class UntrustedFile extends Error {}
