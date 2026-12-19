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

/** Vite writes discovery files under its own root, which may be above where the client started. */
export function discoveryDirectory(directories: string[]): string {
  const caches = directories.map((directory) => join(directory, 'node_modules/.cache/qwik-mcp'));
  const holds = (cache: string, live: boolean) => {
    try {
      return readdirSync(cache).some(
        (file) => file.endsWith('.json') && (!live || isLiveDiscoveryFile(file))
      );
    } catch {
      return false;
    }
  };
  // Vite leaves its folder behind on exit; dead files still explain why no server answers.
  return (
    caches.find((cache) => holds(cache, true)) ??
    caches.find((cache) => holds(cache, false)) ??
    caches[0]
  );
}
