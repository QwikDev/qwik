import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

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
export function discoveryCaches(directories: string[]): string[] {
  return directories.map((directory) => join(directory, 'node_modules/.cache/qwik-mcp'));
}
