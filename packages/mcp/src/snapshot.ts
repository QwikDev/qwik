import { readFile } from 'node:fs/promises';

/** Returns a loader that caches a good read of `dist/<file>`. */
export function snapshotLoader<T>(file: string): () => Promise<T> {
  let snapshot: Promise<T> | undefined;
  return () =>
    (snapshot ??= readFile(new URL(`../dist/${file}`, import.meta.url), 'utf8')
      .then((content) => JSON.parse(content) as T)
      .catch((error: unknown) => {
        // A cached failure would disable these tools for the rest of the session.
        snapshot = undefined;
        throw error;
      }));
}
