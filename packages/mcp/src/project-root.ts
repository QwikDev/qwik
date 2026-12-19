import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isLiveDiscoveryFile } from './dev-servers';

/** From `directory` up to the nearest one with a package.json: clients may start in a subdirectory. */
export function projectDirectories(directory: string): string[] {
  const directories: string[] = [];
  for (let current = directory; existsSync(current); current = dirname(current)) {
    directories.push(current);
    if (existsSync(join(current, 'package.json'))) {
      return directories;
    }
    if (dirname(current) === current) {
      break;
    }
  }
  // A wrong path should fail on that path, not select another project.
  return [directory];
}

/** Vite writes discovery files under its own root, which may be below the project root. */
export function discoveryDirectory(directories: string[]): string {
  const caches = directories.map((directory) => join(directory, 'node_modules/.cache/qwik-mcp'));
  // Vite leaves the folder behind on exit, so an existing folder may hold no live server.
  const live = caches.find((cache) => {
    try {
      return readdirSync(cache).some((file) => file.endsWith('.json') && isLiveDiscoveryFile(file));
    } catch {
      return false;
    }
  });
  return live ?? caches[caches.length - 1];
}
