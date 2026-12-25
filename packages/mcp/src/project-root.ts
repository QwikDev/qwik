import { constants, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { dirname, join } from 'node:path';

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

/** Vite writes discovery files under its own root, which may be above where the client started. */
export function discoveryCaches(directories: string[]): string[] {
  const caches = directories.map((directory) => join(directory, 'node_modules/.cache/qwik-mcp'));
  // Without file owners to check, a parent folder's cache cannot be trusted.
  return process.getuid ? caches : caches.slice(0, 1);
}

/**
 * Reads a discovery file. A file from a parent folder's cache, which may be shared, must be one
 * that only this user could have written, as Vite does with mode 0o600.
 */
export async function readDiscoveryFile(file: string, fromParent: boolean): Promise<string> {
  const handle = await open(
    file,
    fromParent ? constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK : 'r'
  );
  try {
    if (fromParent) {
      const stats = await handle.stat();
      if (!stats.isFile() || stats.uid !== process.getuid!() || (stats.mode & 0o077) !== 0) {
        throw new UntrustedDiscoveryFile();
      }
    }
    return await handle.readFile('utf8');
  } finally {
    await handle.close();
  }
}

export class UntrustedDiscoveryFile extends Error {}
