import { afterEach, describe, expect, test, vi } from 'vitest';
import { getDoc, searchDocs, type DocumentationSnapshot } from './docs';

const readFile = vi.hoisted(() => vi.fn());
vi.mock('node:fs/promises', () => ({ readFile }));

const snapshot: DocumentationSnapshot = {
  version: '2.0.0-test',
  documents: [
    {
      id: '/tasks/',
      title: 'Tasks',
      description: 'Side effects',
      url: 'https://qwik.dev/tasks/',
      content: 'Read useSignal() before using a task.',
    },
    {
      id: '/signals/',
      title: 'useSignal()',
      description: 'Reactive state',
      url: 'https://qwik.dev/signals/',
      content: '# useSignal()\n\n' + 'Example useSignal() updates. '.repeat(100),
    },
  ],
};

test('search ranks title matches, ignores case, bounds snippets and respects the limit', () => {
  const result = searchDocs(snapshot, 'USESIGNAL()', 1);
  expect(result.version).toBe(snapshot.version);
  expect(result.results).toHaveLength(1);
  expect(result.results[0]).toMatchObject({
    id: '/signals/',
    title: 'useSignal()',
    url: 'https://qwik.dev/signals/',
  });
  expect(result.results[0].snippet.length).toBeLessThanOrEqual(320);
  expect(searchDocs(snapshot, 'useSignal nonexistent').results).toEqual([]);
  expect(searchDocs(snapshot, '!!!').results).toEqual([]);
});

test('get_doc returns the full versioned document and rejects unknown IDs', () => {
  expect(getDoc(snapshot, '/signals/')).toEqual({
    version: snapshot.version,
    ...snapshot.documents[1],
  });
  expect(() => getDoc(snapshot, '../../package.json')).toThrow('Unknown documentation ID');
});

describe('loadDocs', () => {
  // Each test needs a fresh module, since loadDocs keeps its snapshot for the session.
  const freshLoadDocs = async () => {
    vi.resetModules();
    return (await import('./docs')).loadDocs;
  };
  afterEach(() => {
    readFile.mockReset();
  });

  test('reads the docs again after a failed read: a missing docs.json, then a good one, returns the snapshot', async () => {
    readFile
      .mockRejectedValueOnce(Object.assign(new Error('ENOENT: docs.json'), { code: 'ENOENT' }))
      .mockResolvedValueOnce(JSON.stringify(snapshot));
    const loadDocs = await freshLoadDocs();
    await expect(loadDocs()).rejects.toThrow('ENOENT');
    await expect(loadDocs()).resolves.toEqual(snapshot);
  });

  test('reads the docs again after a bad parse: a truncated docs.json, then a good one, returns the snapshot', async () => {
    readFile.mockResolvedValueOnce('{"version":').mockResolvedValueOnce(JSON.stringify(snapshot));
    const loadDocs = await freshLoadDocs();
    await expect(loadDocs()).rejects.toThrow(SyntaxError);
    await expect(loadDocs()).resolves.toEqual(snapshot);
  });

  test('shares a read in flight: two calls while docs.json is read get one read and its error, and the next call reads again', async () => {
    const read = { fail: (_error: Error) => {} };
    readFile
      .mockReturnValueOnce(new Promise((_resolve, reject) => (read.fail = reject)))
      .mockResolvedValueOnce(JSON.stringify(snapshot));
    const loadDocs = await freshLoadDocs();
    const first = loadDocs();
    const second = loadDocs();
    read.fail(new Error('EIO: docs.json'));
    await expect(first).rejects.toThrow('EIO');
    await expect(second).rejects.toThrow('EIO');
    await expect(loadDocs()).resolves.toEqual(snapshot);
    expect(readFile).toHaveBeenCalledTimes(2);
  });

  test('keeps a good read: two calls read docs.json once', async () => {
    readFile.mockResolvedValue(JSON.stringify(snapshot));
    const loadDocs = await freshLoadDocs();
    await loadDocs();
    await expect(loadDocs()).resolves.toEqual(snapshot);
    expect(readFile).toHaveBeenCalledTimes(1);
  });
});
