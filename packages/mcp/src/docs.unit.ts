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

const page = (id: string, title: string, content: string) => ({
  id,
  title,
  description: `${title} guide`,
  url: `https://qwik.dev${id}`,
  content,
});

test('search ranks content-only matches by how often the page uses the query: useComputed$ lists /state/ (3 uses), then /tasks/ (1 use), and leaves out /overview/', () => {
  const { results } = searchDocs(
    {
      version: '2.0.0-test',
      documents: [
        page('/overview/', 'Overview', '# Overview\n\nComponents and routes.'),
        page('/tasks/', 'Tasks', '# Tasks\n\nA task can read useComputed$ values.'),
        page(
          '/state/',
          'State',
          '# State\n\n## Derived values\n\nuseComputed$ derives a value. Call useComputed$ in a component; useComputed$ re-runs when inputs change.'
        ),
      ],
    },
    'useComputed$'
  );
  expect(results.map((result) => result.id)).toEqual(['/state/#derived-values', '/tasks/']);
});

test('search ranks a ## heading match above body-only mentions and points at that section: useSignal returns /signals/#usesignal before /hooks/', () => {
  const { results } = searchDocs(
    {
      version: '2.0.0-test',
      documents: [
        page(
          '/hooks/',
          'Hooks',
          '# Hooks\n\nuseSignal holds a value. Pass useSignal down. Read useSignal in tasks. Set useSignal in handlers.'
        ),
        page(
          '/signals/',
          'Signals',
          '# Signals\n\n## Intro\n\nState basics.\n\n## `useSignal()`\n\nCreates a signal.\n\n## Stores\n\nNested state.'
        ),
      ],
    },
    'useSignal'
  );
  expect(results.map((result) => result.id)).toEqual(['/signals/#usesignal', '/hooks/']);
  expect(results[0]).toMatchObject({
    url: 'https://qwik.dev/signals/#usesignal',
    snippet: '## `useSignal()`\n\nCreates a signal.',
  });
});

test('search counts no words in heading ids: variable ranks /guide/ (2 uses) above /api/ (1 use and two {#…-variable} ids)', () => {
  const { results } = searchDocs(
    {
      version: '2.0.0-test',
      documents: [
        page(
          '/api/',
          'API',
          '# API\n\n## useSignal {#usesignal-variable}\n\nA variable holds a signal.\n\n## useStore {#usestore-variable}\n\nCreates a store.'
        ),
        page(
          '/guide/',
          'Guide',
          '# Guide\n\nA variable can hold a signal. Name the variable count.'
        ),
      ],
    },
    'variable'
  );
  expect(results.map((result) => result.id)).toEqual(['/guide/', '/api/#usesignal-variable']);
});

/** Searches one page and checks that get_doc on the hit's ID returns text containing its snippet. */
function searchOnePage(content: string, query: string) {
  const docs: DocumentationSnapshot = {
    version: '2.0.0-test',
    documents: [page('/rules/', 'Rules', content)],
  };
  const [result] = searchDocs(docs, query).results;
  expect(getDoc(docs, result.id).content).toContain(result.snippet);
  return result;
}

test('search links a hit to the page when an earlier generated slug takes its explicit id: ## Bar {#foo} after ## Foo returns /rules/', () => {
  const result = searchOnePage(
    '# Rules\n\n## Foo\n\nIntro text.\n\n## Bar {#foo}\n\ncountSignal deserialize.',
    'deserialize'
  );
  expect(result).toMatchObject({ id: '/rules/', url: 'https://qwik.dev/rules/' });
  expect(result.snippet).toContain('countSignal deserialize.');
});

test('search links a hit to the page when an earlier explicit id takes its generated slug: ## Foo after ## Bar {#foo} returns /rules/', () => {
  const result = searchOnePage(
    '# Rules\n\n## Bar {#foo}\n\nIntro text.\n\n## Foo\n\ncountSignal deserialize.',
    'deserialize'
  );
  expect(result).toMatchObject({ id: '/rules/', url: 'https://qwik.dev/rules/' });
  expect(result.snippet).toContain('countSignal deserialize.');
});

test('search links a hit to the page when an earlier section has the same explicit id: the second ## {#foo} returns /rules/', () => {
  const result = searchOnePage(
    '# Rules\n\n## One {#foo}\n\nIntro text.\n\n## Two {#foo}\n\ncountSignal deserialize.',
    'deserialize'
  );
  expect(result).toMatchObject({ id: '/rules/', url: 'https://qwik.dev/rules/' });
  expect(result.snippet).toContain('countSignal deserialize.');
});

test('search keeps the anchor for a hit in the first section that has it: ## Foo before ## Bar {#foo} returns /rules/#foo', () => {
  const result = searchOnePage(
    '# Rules\n\n## Foo\n\ncountSignal deserialize.\n\n## Bar {#foo}\n\nOther text.',
    'deserialize'
  );
  expect(result).toMatchObject({ id: '/rules/#foo', url: 'https://qwik.dev/rules/#foo' });
});

test('search prefers the first of equally matching sections that share an id over a shorter later copy: two identical ## {#foo} return /rules/#foo', () => {
  const rule = '## Rule {#foo}\n\ncountSignal deserialize.\n';
  const result = searchOnePage(`# Rules\n\n${rule}\n${rule}`, 'deserialize');
  expect(result).toMatchObject({ id: '/rules/#foo', url: 'https://qwik.dev/rules/#foo' });
});

test('search links a hit in a nested section that reuses an id to its equally matching parent: ### Two {#foo} under ## Details returns /rules/#details', () => {
  const result = searchOnePage(
    '# Rules\n\n## Details\n\nOverview.\n\n### One {#foo}\n\nIntro text.\n\n### Two {#foo}\n\ncountSignal deserialize.',
    'deserialize'
  );
  expect(result).toMatchObject({ id: '/rules/#details', url: 'https://qwik.dev/rules/#details' });
  expect(result.snippet).toContain('countSignal deserialize.');
});

test('search links a hit to the page when the intro matches as well as a longer section: zap in the intro and ## Long returns /rules/', () => {
  const result = searchOnePage(
    `# Rules\n\nzap intro.\n\n## Long\n\n${'Filler text. '.repeat(20)}zap.`,
    'zap'
  );
  expect(result).toMatchObject({ id: '/rules/', url: 'https://qwik.dev/rules/' });
  expect(result.snippet).toContain('zap intro.');
});

const reference: DocumentationSnapshot = {
  version: '2.0.0-test',
  documents: [
    page(
      '/api/',
      'API',
      [
        '# API',
        '## useSignal {#usesignal-variable}',
        'Creates a signal.',
        '### Example',
        '```ts\n# not a heading\nconst count = useSignal(0);\n```',
        '## useStore {#usestore}',
        'Creates a store.',
        '### Example',
        'const store = useStore({});',
      ].join('\n\n')
    ),
  ],
};

test('get_doc returns only the section a section ID names, up to the next heading of the same or higher level: /api/#usesignal-variable stops before ## useStore', () => {
  expect(getDoc(reference, '/api/#usesignal-variable')).toEqual({
    version: '2.0.0-test',
    id: '/api/#usesignal-variable',
    title: 'API',
    description: 'API guide',
    url: 'https://qwik.dev/api/#usesignal-variable',
    content:
      '## useSignal {#usesignal-variable}\n\nCreates a signal.\n\n### Example\n\n```ts\n# not a heading\nconst count = useSignal(0);\n```',
  });
  expect(getDoc(reference, '/api/#example-1').content).toBe(
    '### Example\n\nconst store = useStore({});'
  );
});

test('get_doc finds a section by the id the docs site gives an emphasized heading: "## Is _@QwikDev_ a sentient AI?" is #is-qwikdev-a-sentient-ai', () => {
  const faq: DocumentationSnapshot = {
    version: '2.0.0-test',
    documents: [
      page(
        '/faq/',
        'FAQ',
        '# FAQ\n\n## Is _@QwikDev_ a sentient AI?\n\nNo.\n\n## Does snake_case work?\n\nYes.'
      ),
    ],
  };
  expect(getDoc(faq, '/faq/#is-qwikdev-a-sentient-ai').content).toBe(
    '## Is _@QwikDev_ a sentient AI?\n\nNo.'
  );
  expect(getDoc(faq, '/faq/#does-snake_case-work').content).toBe(
    '## Does snake_case work?\n\nYes.'
  );
});

test('get_doc rejects an unknown section anchor and says how to find section IDs: /api/#usesignal names search_docs', () => {
  expect(() => getDoc(reference, '/api/#usesignal')).toThrow(
    'Unknown section: /api/#usesignal. Find section IDs with search_docs, or read /api/ with get_doc.'
  );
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
