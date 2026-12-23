import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test as baseTest } from 'vitest';

const SCRIPT = 'scripts/find-duplicates.mjs';
const scriptPath = fileURLToPath(new URL('./find-duplicates.mjs', import.meta.url));
const packageJson = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8')
) as { 'simple-git-hooks': { 'pre-commit': string } };
const hook = packageJson['simple-git-hooks']['pre-commit'].replace(
  'pnpm pretty-quick --staged && ',
  ''
);

const AGENT = { AI_AGENT: 'an-agent' };
const CONTRIBUTOR = {};
const agentVariable = /^(GIT_|CLAUDE|CODEX|CURSOR|GEMINI|COPILOT|OPENCODE|AI_AGENT|DUPLICATES_OK)/;
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !agentVariable.test(name))
);

type Files = Record<string, string>;

async function createRepo(files: Files, hookScript = scriptPath) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'find-duplicates-')));

  const run = (command: string, args: string[], env: Files = {}) =>
    new Promise<{ passed: boolean; output: string }>((resolve) => {
      const options = {
        cwd: root,
        env: { ...cleanEnv, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', ...env },
      };
      execFile(command, args, options, (error, stdout, stderr) =>
        resolve({ passed: !error, output: (stdout + stderr).trim() })
      );
    });
  const git = (...args: string[]) => run('git', args);
  const write = async (changed: Files) => {
    for (const [file, content] of Object.entries(changed)) {
      await mkdir(dirname(join(root, file)), { recursive: true });
      await writeFile(join(root, file), content);
    }
  };
  const commit = async (changed: Files, env: Files) => {
    await write(changed);
    await git('add', '--all');
    return run('git', ['commit', '--quiet', '--message', 'change'], env);
  };

  await git('init', '--quiet', '--initial-branch=main');
  await git('config', 'user.name', 'Test');
  await git('config', 'user.email', 'test@example.com');
  await write({ ...files, '.gitignore': 'node_modules\n' });
  await git('add', '--all');
  await git('commit', '--quiet', '--message', 'start');
  await write({
    '.git/hooks/pre-commit': `#!/bin/sh\n${hook.replaceAll(SCRIPT, hookScript.replaceAll('\\', '/'))}\n`,
  });
  await run('chmod', ['+x', '.git/hooks/pre-commit']);

  return { root, run, git, write, commit };
}

const test = baseTest.extend<{ createRepo: typeof createRepo }>({
  createRepo: async ({}, use) => {
    const roots: string[] = [];
    await use(async (...args) => {
      const repo = await createRepo(...args);
      roots.push(repo.root);
      return repo;
    });
    for (const root of roots) {
      await rm(root, { recursive: true, force: true, maxRetries: 5 });
    }
  },
});

const passedInSilence = { passed: true, output: '' };

const addUpPrices = `  let total = 0;
  for (const item of items) {
    const discount = item.quantity > 10 ? 0.1 : 0;
    total += item.price * item.quantity * (1 - discount);
  }`;

const getTotal = `import type { Item } from './item';

export function getTotal(items: Item[]) {
${addUpPrices}
  return Math.round(total * 100) / 100;
}
`;

const getSum = getTotal.replace('getTotal', 'getSum');

const getSumOfRows = `import type { Row } from './row';

export function getSum(rows: Row[]) {
  let sum = 0;
  for (const row of rows) {
    const rebate = row.count > 10 ? 0.1 : 0;
    sum += row.cost * row.count * (1 - rebate);
  }
  return Math.round(sum * 100) / 100;
}
`;

const otherGetTotal = `import type { Item } from './item';

export const getTotal = (items: Item[]) => {
  const prices = items.map((item) => {
    const discount = item.quantity > 10 ? 0.1 : 0;
    return item.price * item.quantity * (1 - discount);
  });
  return Math.round(prices.reduce((total, price) => total + price, 0) * 100) / 100;
};
`;

const printReceipt = `import type { Item, Printer } from './item';

export function printReceipt(items: Item[], printer: Printer) {
  printer.open({ width: 80, encoding: 'utf8' });
  printer.write('Receipt', { bold: true, align: 'center' });
  for (const { name, price } of items) {
    printer.write(\`\${name}: \${price}\`, { bold: false, align: 'left' });
  }
  printer.feed(2);
${addUpPrices}
  printer.write('Total', { bold: true, align: 'left' });
  printer.write(String(total), { bold: true, align: 'right' });
  printer.feed(4);
  printer.cut();
  if (printer.hasDrawer()) {
    printer.openDrawer({ delay: 200 });
  }
  printer.close();
}
`;

const getInitials = `export function getInitials(fullName: string) {
  const words = fullName.trim().split(/\\s+/);
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return \`\${words[0][0]}\${words.at(-1)![0]}\`.toUpperCase();
}
`;

const getCount = `export const getCount = (items: unknown[]) => items.length;
`;

const totalTest = (title: string, quantity: number) => `
test('${title}', () => {
  const items = [
    { name: 'apple', price: 2, quantity: ${quantity} },
    { name: 'pear', price: 3, quantity: 1 },
  ];
  const total = getTotal(items);
  expect(total).toBeGreaterThan(0);
  expect(Number.isInteger(total * 100)).toBe(true);
});
`;

const skill = (name: string, rule: string) => `# ${name}

## Rules

- ${rule}
`;
const rule =
  'Run the closest focused test before the change, and check that it fails for the reason you expect.';
const ruleInOtherWords =
  'Before the change, run the closest focused test and check that it fails for the expected reason.';

describe('GIVEN a repo with the pre-commit hook', () => {
  describe('GIVEN a function, `getTotal()`, in `a.ts`', () => {
    for (const [copy, code, original, duplicate] of [
      ['`getTotal()` under another name', getSum, 'a.ts:3', 'b.ts:3'],
      ['`getTotal()` with other names in it', getSumOfRows, 'a.ts:3', 'b.ts:3'],
      ['another function named `getTotal()`', otherGetTotal, 'a.ts:3', 'b.ts:3'],
      ['a longer function that holds the lines of `getTotal()`', printReceipt, 'a.ts:4', 'b.ts:10'],
    ]) {
      test.concurrent(
        `WHEN an agent commits ${copy} in \`b.ts\` THEN the commit stops, and the output gives the file and line of both functions`,
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal });

          const { passed, output } = await repo.commit({ 'b.ts': code }, AGENT);

          expect(passed).toBe(false);
          expect(output).toContain(original);
          expect(output).toContain(duplicate);
        }
      );
    }

    test.concurrent(
      'WHEN a contributor commits `getTotal()` under another name in `b.ts` THEN the commit goes through, and the output gives the file and line of both functions',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });

        const { passed, output } = await repo.commit({ 'b.ts': getSum }, CONTRIBUTOR);

        expect(passed).toBe(true);
        expect(output).toContain('a.ts:3');
        expect(output).toContain('b.ts:3');
      }
    );

    describe('WHEN an agent commits a copy of `getTotal()` in `b.ts`, and the commit stops', () => {
      test.concurrent(
        'WHEN the agent commits again with `DUPLICATES_OK=1` THEN the commit goes through',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal });
          expect(await repo.commit({ 'b.ts': getSum }, AGENT)).toMatchObject({ passed: false });

          const { passed } = await repo.commit({}, { ...AGENT, DUPLICATES_OK: '1' });

          expect(passed).toBe(true);
        }
      );

      test.concurrent(
        'WHEN the agent imports `getTotal()` in `b.ts` instead, then commits again THEN the commit goes through, with no output',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal });
          expect(await repo.commit({ 'b.ts': getSum }, AGENT)).toMatchObject({ passed: false });

          const importing = `import { getTotal } from './a';\n\nexport const getSum = getTotal;\n`;

          expect(await repo.commit({ 'b.ts': importing }, AGENT)).toEqual(passedInSilence);
        }
      );
    });

    for (const [change, files] of [
      ['a function that does something else', { 'b.ts': getInitials }],
      ['a one-line function', { 'b.ts': getCount }],
      [
        'a list of 100,000 equal numbers',
        { 'b.ts': `export const list = [${'0, '.repeat(100_000)}];\n` },
      ],
      [
        'a new comment in `getTotal()`',
        { 'a.ts': getTotal.replace('  let total', '  // In euros.\n  let total') },
      ],
      ['`getTotal()` moved from `a.ts` to `b.ts`', { 'a.ts': getCount, 'b.ts': getTotal }],
    ] satisfies [string, Files][]) {
      test.concurrent(
        `WHEN an agent commits ${change} THEN the commit goes through, with no output`,
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal });

          expect(await repo.commit(files, AGENT)).toEqual(passedInSilence);
        }
      );
    }

    describe('GIVEN a copy of `getTotal()` in `b.ts`, committed earlier', () => {
      for (const file of ['b.ts', 'c.ts']) {
        test.concurrent(
          `WHEN an agent commits a function that does something else in \`${file}\` THEN the commit goes through, with no output`,
          async ({ createRepo }) => {
            const files: Files = { 'a.ts': getTotal, 'b.ts': getSum };
            const repo = await createRepo(files);

            const change = { [file]: `${files[file] ?? ''}\n${getInitials}` };

            expect(await repo.commit(change, AGENT)).toEqual(passedInSilence);
          }
        );
      }

      test.concurrent(
        'WHEN an agent moves the copy from `b.ts` to `c.ts` THEN the commit goes through, with no output',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal, 'b.ts': getSum });

          const change = { 'b.ts': getCount, 'c.ts': getSum };

          expect(await repo.commit(change, AGENT)).toEqual(passedInSilence);
        }
      );

      test.concurrent(
        'WHEN an agent runs `pnpm find.duplicates` on the folder of `b.ts` THEN the output gives the file and line of both functions',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal, 'folder/b.ts': getSum });

          const { output } = await repo.run('node', [scriptPath, 'folder'], AGENT);

          expect(output).toContain('a.ts:3');
          expect(output).toContain('folder/b.ts:3');
        }
      );
    });

    test.concurrent(
      'GIVEN a copy of `getTotal()` in `b.ts`, not staged WHEN an agent commits a function that does something else in `c.ts` THEN the commit goes through, with no output',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });
        await repo.write({ 'b.ts': getSum, 'c.ts': getInitials });
        await repo.git('add', 'c.ts');

        const result = await repo.run('git', ['commit', '--quiet', '--message', 'change'], AGENT);

        expect(result).toEqual(passedInSilence);
      }
    );

    test.concurrent(
      'WHEN an agent commits a change to `getTotal()`, then a copy of the new `getTotal()` in `b.ts` THEN the second commit stops, and the output gives the file and line of both functions',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });
        const changed = `import type { Item } from './item';

${getInitials.replace('getInitials', 'getTotal')}`;
        expect(await repo.commit({ 'a.ts': changed }, AGENT)).toEqual(passedInSilence);

        const { passed, output } = await repo.commit({ 'b.ts': getInitials }, AGENT);

        expect(passed).toBe(false);
        expect(output).toContain('a.ts:3');
        expect(output).toContain('b.ts:1');
      }
    );

    test.concurrent(
      'GIVEN a damaged cache WHEN an agent commits a copy of `getTotal()` in `b.ts` THEN the commit stops, and the output gives the file and line of both functions',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });
        await repo.commit({ 'c.ts': getInitials }, AGENT);
        const cache = join(repo.root, 'node_modules/.cache/find-duplicates');
        const cached = await readdir(cache);
        expect(cached).not.toEqual([]);
        for (const file of cached) {
          await writeFile(join(cache, file), 'damaged');
        }

        const { passed, output } = await repo.commit({ 'b.ts': getSum }, AGENT);

        expect(passed).toBe(false);
        expect(output).toContain('a.ts:3');
        expect(output).toContain('b.ts:3');
      }
    );

    test.concurrent(
      'GIVEN a syntax error in `c.ts` WHEN an agent commits a copy of `getTotal()` in `b.ts` THEN the commit stops, and the output gives the file and line of both functions',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal, 'c.ts': 'export function (' });

        const { passed, output } = await repo.commit({ 'b.ts': getSum }, AGENT);

        expect(passed).toBe(false);
        expect(output).toContain('a.ts:3');
        expect(output).toContain('b.ts:3');
      }
    );

    test.concurrent(
      'WHEN an agent commits a file with a syntax error THEN the commit goes through, with no output',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });

        expect(await repo.commit({ 'b.ts': 'export function (' }, AGENT)).toEqual(passedInSilence);
      }
    );

    test.concurrent(
      'GIVEN a branch without the check WHEN an agent commits a copy of `getTotal()` in `b.ts` THEN the commit goes through, with no output',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal }, SCRIPT);

        expect(await repo.commit({ 'b.ts': getSum }, AGENT)).toEqual(passedInSilence);
      }
    );

    test.concurrent(
      'GIVEN a branch with a copy of `getTotal()` WHEN an agent merges it, and commits after a conflict THEN the commit goes through, with no output',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal, 'c.ts': getCount });
        await repo.git('switch', '--quiet', '--create', 'other');
        await repo.write({ 'b.ts': getSum, 'c.ts': `${getCount}// other\n` });
        await repo.git('add', '--all');
        await repo.git('commit', '--quiet', '--no-verify', '--message', 'copy');
        await repo.git('switch', '--quiet', 'main');
        await repo.commit({ 'c.ts': `${getCount}// main\n` }, AGENT);
        expect(await repo.git('merge', '--quiet', 'other')).toMatchObject({ passed: false });

        expect(await repo.commit({ 'c.ts': getCount }, AGENT)).toEqual(passedInSilence);
      }
    );
  });

  describe('GIVEN a test in `a.unit.ts`', () => {
    const aTest = totalTest('adds up the prices', 4);

    test.concurrent(
      'WHEN an agent commits a test with the same body and another title in `b.unit.ts` THEN the commit stops, and the output gives the file and line of both tests',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.unit.ts': aTest });

        const copy = totalTest('returns a total', 4);
        const { passed, output } = await repo.commit({ 'b.unit.ts': `\n${copy}` }, AGENT);

        expect(passed).toBe(false);
        expect(output).toContain('a.unit.ts:2');
        expect(output).toContain('b.unit.ts:3');
      }
    );

    test.concurrent(
      'WHEN an agent commits a test with the same steps and another input in `a.unit.ts` THEN the commit goes through, with no output',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.unit.ts': aTest });

        const change = { 'a.unit.ts': aTest + totalTest('takes a discount off', 12) };

        expect(await repo.commit(change, AGENT)).toEqual(passedInSilence);
      }
    );
  });

  describe('GIVEN a rule in the skill `a`', () => {
    const files = { '.agents/skills/a/SKILL.md': skill('a', rule) };

    test.concurrent(
      'WHEN an agent commits the same rule in the skill `b` THEN the commit stops, and the output gives the file and line of both rules',
      async ({ createRepo }) => {
        const repo = await createRepo(files);

        const change = { '.agents/skills/b/SKILL.md': `\n${skill('b', rule)}` };
        const { passed, output } = await repo.commit(change, AGENT);

        expect(passed).toBe(false);
        expect(output).toContain('.agents/skills/a/SKILL.md:5');
        expect(output).toContain('.agents/skills/b/SKILL.md:6');
      }
    );

    test.concurrent(
      'WHEN an agent commits the same rule in other words in the skill `b` THEN the commit goes through, and the output gives the file and line of both rules',
      async ({ createRepo }) => {
        const repo = await createRepo(files);

        const change = { '.agents/skills/b/SKILL.md': `\n${skill('b', ruleInOtherWords)}` };
        const { passed, output } = await repo.commit(change, AGENT);

        expect(passed).toBe(true);
        expect(output).toContain('.agents/skills/a/SKILL.md:5');
        expect(output).toContain('.agents/skills/b/SKILL.md:6');
      }
    );
  });

  test.concurrent(
    'GIVEN a paragraph in a docs page WHEN an agent commits the same paragraph in another page THEN the commit goes through, and the output gives the file and line of both paragraphs',
    async ({ createRepo }) => {
      const paragraph =
        'Qwik resumes on the client: the server sends the state of the application in the HTML, and the browser only downloads the code of an event handler when the end-user triggers it for the first time.';
      const repo = await createRepo({ 'docs/a.mdx': `# Resume\n\n${paragraph}\n` });

      const change = { 'docs/b.mdx': `# Preload\n\nHow it works.\n\n${paragraph}\n` };
      const { passed, output } = await repo.commit(change, AGENT);

      expect(passed).toBe(true);
      expect(output).toContain('docs/a.mdx:3');
      expect(output).toContain('docs/b.mdx:5');
    }
  );
});
