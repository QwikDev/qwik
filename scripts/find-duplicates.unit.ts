import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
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

const GIT_OR_AGENT =
  /^(GIT_|AI_AGENT|AUGMENT|CLAUDE|CODEX|COPILOT|CURSOR|EDITOR|GEMINI|GOOSE|JUNIE|OPENCODE|REPL_ID|TERM_PROGRAM)/;
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !GIT_OR_AGENT.test(name))),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

type Files = Record<string, string>;

async function createRepo(files: Files, hookScript = scriptPath) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'find-duplicates-')));
  const repoEnv: NodeJS.ProcessEnv = { ...env };

  const run = (command: string, args: string[]) =>
    new Promise<{ passed: boolean; output: string }>((resolve) => {
      execFile(command, args, { cwd: root, env: repoEnv }, (error, stdout, stderr) =>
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
  const commit = async (changed: Files, ...options: string[]) => {
    await write(changed);
    await git('add', '--all');
    return git('commit', '--quiet', '--message', 'change', ...options);
  };

  await git('init', '--quiet', '--initial-branch=main');
  await write({ ...files, '.gitignore': 'node_modules\n' });
  await git('add', '--all');
  await git('commit', '--quiet', '--message', 'start');
  await write({
    '.git/hooks/pre-commit': `#!/bin/sh\n${hook.replaceAll(SCRIPT, `'${hookScript.replaceAll('\\', '/')}'`)}\n`,
  });
  await chmod(join(root, '.git/hooks/pre-commit'), 0o755);

  return { root, env: repoEnv, run, git, write, commit };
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
const foundNothing = { passed: true, output: 'Found no duplicates.' };
const passedWithReport = (copy: string, original: string) => ({
  passed: true,
  output: expect.stringMatching(new RegExp(`${copy}\\n.*\\b${original}(\\n|$)`)),
});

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

const newsletter = `import { component$, useSignal } from '@qwik.dev/core';

export const Newsletter = component$(() => {
  const isSent = useSignal(false);
  if (isSent.value) {
    return <p>Thank you!</p>;
  }
  return <input type="email" name="email" onChange$={() => (isSent.value = true)} />;
});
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

const totalTestEach = (quantities: string, each = 'test.each') =>
  totalTest('adds up %i prices', 0)
    .replace('test(', `${each}(${quantities})(`)
    .replace('() =>', '(quantity) =>')
    .replace('quantity: 0', 'quantity');

const loopedTotalTest = totalTest('adds up the prices', 0).replace('quantity: 0', 'quantity');
const loopTotalTest = (quantities: string) =>
  `for (const quantity of ${quantities}) {${loopedTotalTest}}\n`;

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
        `WHEN a commit adds ${copy} in \`b.ts\` THEN the commit goes through, and the output gives the file and line of both functions`,
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal });

          const result = await repo.commit({ 'b.ts': code });

          expect(result).toEqual(passedWithReport(duplicate, original));
        }
      );
    }

    test.concurrent(
      'WHEN a commit adds a copy of `getTotal()` right below it THEN the output gives the file and line of both functions',
      async ({ createRepo }) => {
        const counts = Array.from({ length: 40 }, (_, i) => `export const n${i + 10} = 1;\n`);
        const repo = await createRepo({ 'a.ts': [getTotal, ...counts].join('') });

        const copy = getSum.slice(getSum.indexOf('\n'));
        const result = await repo.commit({ 'a.ts': [getTotal, copy, ...counts].join('') });

        expect(result).toEqual(passedWithReport('a.ts:13', 'a.ts:3'));
      }
    );

    test.concurrent(
      'GIVEN a cache from an older version of the check WHEN a commit adds a copy of `getTotal()` with other names in it in `b.ts` THEN the output gives the file and line of both functions',
      async ({ createRepo }) => {
        const { resolve } = createRequire(import.meta.url);
        const olderScript = (await readFile(scriptPath, 'utf8'))
          .replace(/'(oxc-parser.*?)'/g, (_, name) => `'${pathToFileURL(resolve(name)).href}'`)
          .replace('MIN_BLOCK_TOKENS = 25', 'MIN_BLOCK_TOKENS = 2500');
        const repo = await createRepo({ 'a.ts': getTotal, 'older.mjs': olderScript });
        expect(await repo.run('node', ['older.mjs'])).toEqual(foundNothing);

        const result = await repo.commit({ 'b.ts': getSumOfRows });

        expect(result).toEqual(passedWithReport('b.ts:3', 'a.ts:3'));
      }
    );

    test.concurrent(
      'GIVEN a cache from an older version of `oxc-parser` WHEN a commit adds a copy of `getTotal()` with other names in it in `b.ts` THEN the output gives the file and line of both functions',
      async ({ createRepo }) => {
        const exports = { '.': './index.js', './package.json': './package.json' };
        const repo = await createRepo({
          'a.ts': getTotal,
          'node_modules/check.mjs': await readFile(scriptPath, 'utf8'),
          'node_modules/oxc-parser/package.json': JSON.stringify({ type: 'module', exports }),
          'node_modules/oxc-parser/index.js': `export class Visitor { visit() {} }
export const parseSync = () => ({ program: { body: [] }, comments: [] });
`,
        });
        expect(await repo.run('node', ['node_modules/check.mjs'])).toEqual(foundNothing);

        const result = await repo.commit({ 'b.ts': getSumOfRows });

        expect(result).toEqual(passedWithReport('b.ts:3', 'a.ts:3'));
      }
    );

    test.concurrent(
      'GIVEN a check that ran before `pnpm install` WHEN I install, and a commit adds a copy of `getTotal()` in `b.ts` THEN the output gives the file and line of both functions',
      async ({ createRepo }) => {
        const script = await readFile(scriptPath, 'utf8');
        const repo = await createRepo({ 'a.ts': getTotal, 'node_modules/check.mjs': script });
        const { output } = await repo.run('node', ['node_modules/check.mjs']);
        expect(output.match(/Could not look for duplicates/g)).toHaveLength(1);

        const result = await repo.commit({ 'b.ts': getSum });

        expect(result).toEqual(passedWithReport('b.ts:3', 'a.ts:3'));
      }
    );

    test.concurrent(
      'WHEN I commit a copy of `getTotal()` in `b.ts` THEN the output says how to turn the check off',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });

        const { output } = await repo.commit({ 'b.ts': getSum });

        expect(output).toContain('git config qwik.findDuplicates false');
      }
    );

    test.concurrent(
      'WHEN an agent commits a copy of `getTotal()` in `b.ts` THEN the output does not say how to turn the check off',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });
        repo.env.CLAUDECODE = '1';

        const { output } = await repo.commit({ 'b.ts': getSum });

        expect(output).toContain('Reuse it');
        expect(output).not.toContain('git config');
      }
    );

    test.concurrent(
      'GIVEN I set `qwik.findDuplicates` to `never` WHEN I commit a copy of `getTotal()` in `b.ts` THEN the output says which values work, and gives the file and line of both functions',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });
        await repo.git('config', 'qwik.findDuplicates', 'never');

        const result = await repo.commit({ 'b.ts': getSum });

        expect(result).toEqual(passedWithReport('b.ts:3', 'a.ts:3'));
        expect(result.output).toContain('qwik.findDuplicates must be true or false');
      }
    );

    describe('GIVEN I turned the check off', () => {
      const turnOff = ['config', 'qwik.findDuplicates', 'false'];

      test.concurrent(
        'WHEN I commit a copy of `getTotal()` in `b.ts` THEN there is no output',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal });
          await repo.git(...turnOff);

          expect(await repo.commit({ 'b.ts': getSum })).toEqual(passedInSilence);
        }
      );

      test.concurrent(
        'WHEN I commit a copy of `getTotal()` in `b.ts` before `pnpm install` THEN there is no output',
        async ({ createRepo }) => {
          const check = 'node_modules/check.mjs';
          const script = await readFile(scriptPath, 'utf8');
          const repo = await createRepo({ 'a.ts': getTotal, [check]: script }, check);
          await repo.git(...turnOff);

          expect(await repo.commit({ 'b.ts': getSum })).toEqual(passedInSilence);
        }
      );

      for (const [agent, variable] of [
        ['Claude Code', 'CLAUDECODE'],
        ['Codex', 'CODEX_THREAD_ID'],
        ['Cursor', 'CURSOR_AGENT'],
      ]) {
        test.concurrent(
          `WHEN ${agent} commits a copy of \`getTotal()\` in \`b.ts\` THEN the output gives the file and line of both functions`,
          async ({ createRepo }) => {
            const repo = await createRepo({ 'a.ts': getTotal });
            await repo.git(...turnOff);
            repo.env[variable] = '1';

            const result = await repo.commit({ 'b.ts': getSum });

            expect(result).toEqual(passedWithReport('b.ts:3', 'a.ts:3'));
          }
        );
      }

      test.concurrent(
        'WHEN I run `pnpm find.duplicates` THEN the output gives the file and line of both functions',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal, 'b.ts': getSum });
          await repo.git(...turnOff);

          const result = await repo.run('node', [scriptPath]);

          expect(result).toEqual(passedWithReport('b.ts:3', 'a.ts:3'));
        }
      );
    });

    test.concurrent(
      'WHEN I run `pnpm find.duplicates` twice THEN the second run reads the cache of the first',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });
        const cache = join(repo.root, 'node_modules/.cache/find-duplicates/index');
        expect(await repo.run('node', [scriptPath])).toEqual(foundNothing);
        const { mtimeMs } = await stat(cache);

        expect(await repo.run('node', [scriptPath])).toEqual(foundNothing);

        expect((await stat(cache)).mtimeMs).toBe(mtimeMs);
      }
    );

    for (const [change, files] of [
      ['adds a function that does something else', { 'b.ts': getInitials }],
      ['adds a one-line function', { 'b.ts': getCount }],
      [
        'adds a list of 100,000 equal numbers',
        { 'b.ts': `export const list = [${'0, '.repeat(100_000)}];\n` },
      ],
      [
        'adds a comment in `getTotal()`',
        { 'a.ts': getTotal.replace('  let total', '  // In euros.\n  let total') },
      ],
      ['adds a copy of `getTotal()` in the build output', { 'dist/b.ts': getSum }],
      ['moves `getTotal()` from `a.ts` to `b.ts`', { 'a.ts': getCount, 'b.ts': getTotal }],
    ] satisfies [string, Files][]) {
      test.concurrent(`WHEN a commit ${change} THEN there is no output`, async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });

        expect(await repo.commit(files)).toEqual(passedInSilence);
      });
    }

    describe('GIVEN a copy of `getTotal()` in `b.ts`, committed earlier', () => {
      for (const file of ['b.ts', 'c.ts']) {
        test.concurrent(
          `WHEN a commit adds a function that does something else in \`${file}\` THEN there is no output`,
          async ({ createRepo }) => {
            const files: Files = { 'a.ts': getTotal, 'b.ts': getSum };
            const repo = await createRepo(files);

            const change = { [file]: `${files[file] ?? ''}\n${getInitials}` };

            expect(await repo.commit(change)).toEqual(passedInSilence);
          }
        );
      }

      test.concurrent(
        'GIVEN the git setting `diff.interHunkContext` WHEN a commit changes two lines of the copy THEN there is no output',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal, 'b.ts': getSum });
          await repo.git('config', 'diff.interHunkContext', '10');

          const changed = getSum.replace('total = 0', 'total = 1').replace('/ 100', '/ 10');

          expect(await repo.commit({ 'b.ts': changed })).toEqual(passedInSilence);
        }
      );

      test.skipIf(process.platform === 'win32')(
        'WHEN a commit changes a number in the copy, and adds a file with a quote in its name THEN there is no output',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal, 'b.ts': getSum });

          const result = await repo.commit({
            'b.ts': getSum.replace('> 10', '> 12'),
            'c".ts': getInitials.repeat(2),
          });

          expect(result).toEqual(passedInSilence);
        }
      );

      test.concurrent(
        'WHEN a commit changes a number in the copy THEN there is no output',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal, 'b.ts': getSum });

          const result = await repo.commit({ 'b.ts': getSum.replace('> 10', '> 12') });

          expect(result).toEqual(passedInSilence);
        }
      );

      test.concurrent(
        'WHEN a commit moves the copy from `b.ts` to `c.ts` THEN there is no output',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal, 'b.ts': getSum });

          expect(await repo.commit({ 'b.ts': getCount, 'c.ts': getSum })).toEqual(passedInSilence);
        }
      );

      test.concurrent(
        'WHEN a commit renames `b.ts` to `c.ts`, and changes a number in the copy THEN there is no output',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal, 'b.ts': getSum });
          await repo.git('mv', 'b.ts', 'c.ts');

          const result = await repo.commit({ 'c.ts': getSum.replace('> 10', '> 12') });

          expect(result).toEqual(passedInSilence);
        }
      );

      test.concurrent(
        'WHEN a commit renames `b.ts` to `c.ts`, and adds another copy in `d.ts` THEN the output gives the file and line of both functions',
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal, 'b.ts': getSum });
          await repo.git('mv', 'b.ts', 'c.ts');

          expect(await repo.commit({ 'd.ts': getSum })).toEqual(
            passedWithReport('d.ts:3', 'c.ts:3')
          );
        }
      );

      for (const [place, argument] of [
        ['the folder of `b.ts`', 'folder'],
        ['the whole repo, `.`', '.'],
      ]) {
        test.concurrent(
          `WHEN I run \`pnpm find.duplicates\` on ${place} THEN the output gives the file and line of both functions`,
          async ({ createRepo }) => {
            const repo = await createRepo({ 'a.ts': getTotal, 'folder/b.ts': getSum });

            const result = await repo.run('node', [scriptPath, argument]);

            expect(result).toEqual(passedWithReport('folder/b.ts:3', 'a.ts:3'));
          }
        );
      }
    });

    test.concurrent(
      'GIVEN a commit that adds a copy of `getTotal()` in `b.ts` WHEN I amend it to import `getTotal()` instead THEN there is no output',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });
        await repo.commit({ 'b.ts': getSum });

        const importing = `import { getTotal } from './a';\n\nexport const getSum = getTotal;\n`;

        expect(await repo.commit({ 'b.ts': importing }, '--amend')).toEqual(passedInSilence);
      }
    );

    test.concurrent(
      'GIVEN a copy of `getTotal()` in `b.ts`, not staged WHEN a commit adds a function that does something else in `c.ts` THEN there is no output',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });
        await repo.write({ 'b.ts': getSum, 'c.ts': getInitials });
        await repo.git('add', 'c.ts');

        const result = await repo.git('commit', '--quiet', '--message', 'change');

        expect(result).toEqual(passedInSilence);
      }
    );

    test.concurrent(
      'WHEN a commit changes `getTotal()`, and the next one adds a copy of the new `getTotal()` in `b.ts` THEN the output gives the file and line of both functions',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });
        const changed = `import type { Item } from './item';

${getInitials.replace('getInitials', 'getTotal')}`;
        await repo.commit({ 'a.ts': changed });

        const result = await repo.commit({ 'b.ts': getInitials });

        expect(result).toEqual(passedWithReport('b.ts:1', 'a.ts:3'));
      }
    );

    test.concurrent(
      'GIVEN a damaged cache WHEN a commit adds a copy of `getTotal()` in `b.ts` THEN the output gives the file and line of both functions',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });
        await repo.commit({ 'c.ts': getInitials });
        const cache = join(repo.root, 'node_modules/.cache/find-duplicates');
        const cached = await readdir(cache);
        expect(cached).not.toEqual([]);
        for (const file of cached) {
          await writeFile(join(cache, file), 'damaged');
        }

        const result = await repo.commit({ 'b.ts': getSum });

        expect(result).toEqual(passedWithReport('b.ts:3', 'a.ts:3'));
      }
    );

    test.concurrent(
      'WHEN a commit adds a copy of `getTotal()` in `b c.ts` THEN the output gives the file and line of both functions',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });

        const result = await repo.commit({ 'b c.ts': getSum });

        expect(result).toEqual(passedWithReport('b c.ts:3', 'a.ts:3'));
      }
    );

    for (const [held, template] of [
      ['`/*`', '`${root}/*.ts`'],
      ['an `import`', "`\nimport { root } from 'root'\n`"],
    ]) {
      test.concurrent(
        `WHEN a commit adds a copy of \`getTotal()\` below a template string that holds ${held} THEN the output gives the file and line of both functions`,
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal });

          const copy = getSum.slice(getSum.indexOf('\n'));
          const code = `export const text = (root: string) =>\n${template}\n${copy}/* The end. */\n`;
          const result = await repo.commit({ 'b.ts': code });

          const line = code.split('\n').findIndex((text) => text.includes('getSum')) + 1;
          expect(result).toEqual(passedWithReport(`b.ts:${line}`, 'a.ts:3'));
        }
      );
    }

    test.concurrent(
      'WHEN a commit changes more than 300 files THEN the output says that the check did not run',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });
        const files = Object.fromEntries(
          Array.from({ length: 301 }, (_, i) => [`copies/${i}.ts`, getSum])
        );

        expect(await repo.commit(files)).toEqual({
          passed: true,
          output: 'Did not look for duplicates: the commit changes 301 files.',
        });
      }
    );

    for (const [problem, files] of [
      ['a syntax error in `c.ts`', { 'c.ts': 'export function (' }],
      [
        'a sum of 5,000 strings in `c.ts`',
        { 'c.ts': `export const sum = ${"'a' + ".repeat(5000)}'b';\n` },
      ],
      ['a cache folder that nobody can write', { 'node_modules/.cache': '' }],
    ] satisfies [string, Files][]) {
      test.concurrent(
        `GIVEN ${problem} WHEN a commit adds a copy of \`getTotal()\` in \`b.ts\` THEN the output gives the file and line of both functions`,
        async ({ createRepo }) => {
          const repo = await createRepo({ 'a.ts': getTotal, ...files });

          const result = await repo.commit({ 'b.ts': getSum });

          expect(result).toEqual(passedWithReport('b.ts:3', 'a.ts:3'));
        }
      );
    }

    for (const [folder, output] of [
      ['a folder without duplicates', 'Found no duplicates.'],
      ['a folder that does not exist', 'Found no file to check in other.'],
    ]) {
      test.concurrent(
        `WHEN I run \`pnpm find.duplicates\` on ${folder} THEN the output says so`,
        async ({ createRepo }) => {
          const repo = await createRepo({ 'folder/a.ts': getTotal });

          const argument = output.includes('other') ? 'other' : 'folder';

          expect(await repo.run('node', [scriptPath, argument])).toEqual({ passed: true, output });
        }
      );
    }

    test.concurrent(
      'WHEN a commit adds a file with a syntax error THEN there is no output',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal });

        expect(await repo.commit({ 'b.ts': 'export function (' })).toEqual(passedInSilence);
      }
    );

    test.concurrent(
      'GIVEN a check that crashes WHEN a commit adds a copy of `getTotal()` in `b.ts` THEN the commit goes through',
      async ({ createRepo }) => {
        const files = { 'a.ts': getTotal, 'crash.mjs': `throw new Error('crash');\n` };
        const repo = await createRepo(files, 'crash.mjs');

        const { passed, output } = await repo.commit({ 'b.ts': getSum });

        expect(output).toContain('Error: crash');
        expect(passed).toBe(true);
      }
    );

    test.concurrent(
      'GIVEN a branch without the check WHEN a commit adds a copy of `getTotal()` in `b.ts` THEN there is no output',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal }, SCRIPT);

        expect(await repo.commit({ 'b.ts': getSum })).toEqual(passedInSilence);
      }
    );

    test.concurrent(
      'GIVEN a branch with a copy of `getTotal()` WHEN I merge it, and commit after a conflict THEN there is no output',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.ts': getTotal, 'c.ts': getCount });
        await repo.git('switch', '--quiet', '--create', 'other');
        await repo.commit({ 'b.ts': getSum, 'c.ts': `${getCount}// other\n` });
        await repo.git('switch', '--quiet', 'main');
        await repo.commit({ 'c.ts': `${getCount}// main\n` });
        expect(await repo.git('merge', '--quiet', 'other')).toMatchObject({ passed: false });

        expect(await repo.commit({ 'c.ts': getCount })).toEqual(passedInSilence);
      }
    );
  });

  test.concurrent(
    'GIVEN a long import in `a.ts` WHEN a commit adds a file with the same import THEN there is no output',
    async ({ createRepo }) => {
      const names = Array.from({ length: 40 }, (_, i) => `  price${i},\n`).join('');
      const imports = `import {\n${names}} from './prices';\n\n`;
      const repo = await createRepo({ 'a.ts': imports + getCount });

      expect(await repo.commit({ 'b.ts': imports + getInitials })).toEqual(passedInSilence);
    }
  );

  test.concurrent(
    'GIVEN a component in `a.tsx` WHEN a commit adds a copy with other names in it in `b.tsx` THEN the output gives the file and line of both components',
    async ({ createRepo }) => {
      const repo = await createRepo({ 'a.tsx': newsletter });

      const copy = newsletter.replace('Newsletter', 'Invite').replaceAll('isSent', 'isDone');
      const result = await repo.commit({ 'b.tsx': `\n${copy}` });

      expect(result).toEqual(passedWithReport('Invite\\(\\)  b.tsx:4', 'a.tsx:3'));
    }
  );

  describe('GIVEN a test in `a.unit.ts`', () => {
    const aTest = totalTest('adds up the prices', 4);

    test.concurrent(
      'WHEN a commit adds a test with the same body and another title in `b.unit.ts` THEN the output gives the file and line of both tests',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.unit.ts': aTest });

        const result = await repo.commit({
          'b.unit.ts': `\n${totalTest('returns a total', 4)}`,
        });

        expect(result).toEqual(passedWithReport('b.unit.ts:3', 'a.unit.ts:2'));
      }
    );

    for (const [title, options] of [
      ['a title', "'adds up the prices'"],
      ['a computed title', 'titleOf(Total.Price)'],
      ['a title and options', "'adds up the prices', { retry: 2 }"],
    ]) {
      test.concurrent(
        `WHEN a commit adds a test with ${title}, the same steps and another input in \`a.unit.ts\` THEN there is no output`,
        async ({ createRepo }) => {
          const testOf = (quantity: number) => totalTest('', quantity).replace("''", options);
          const repo = await createRepo({ 'a.unit.ts': testOf(4) });

          expect(await repo.commit({ 'a.unit.ts': testOf(4) + testOf(12) })).toEqual(
            passedInSilence
          );
        }
      );
    }
  });

  test.concurrent(
    'GIVEN a test in a `test.describe` in `a.e2e.ts` WHEN a commit adds a copy in another `test.describe` in `b.e2e.ts` THEN the output gives the file and line of both tests',
    async ({ createRepo }) => {
      const aTest = totalTest('adds up the prices', 4);
      const repo = await createRepo({
        'a.e2e.ts': `test.describe('prices', () => {${aTest}});\n`,
      });

      const result = await repo.commit({
        'b.e2e.ts': `test.describe('totals', () => {\n  test.slow();${aTest}});\n`,
      });

      expect(result).toEqual(passedWithReport('b.e2e.ts:3', 'a.e2e.ts:2'));
    }
  );

  describe('GIVEN a `test.each` in `a.unit.ts`', () => {
    const aTest = totalTestEach('[4, 8]');

    test.concurrent(
      'WHEN a commit adds a copy of it, with its inputs on two lines, in `b.unit.ts` THEN the output gives the file and line of both tests',
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.unit.ts': aTest });

        const result = await repo.commit({ 'b.unit.ts': `\n${totalTestEach('[4,\n8]')}` });

        expect(result).toEqual(passedWithReport('b.unit.ts:3', 'a.unit.ts:2'));
      }
    );
  });

  test.concurrent(
    'GIVEN a test in a `for` loop in `a.unit.ts` WHEN a commit adds a copy of the loop in `b.unit.ts` THEN the output gives the file and line of both tests',
    async ({ createRepo }) => {
      const repo = await createRepo({ 'a.unit.ts': loopTotalTest('[4, 8]') });

      const result = await repo.commit({ 'b.unit.ts': `\n${loopTotalTest('[4, 8]')}` });

      expect(result).toEqual(passedWithReport('b.unit.ts:3', 'a.unit.ts:2'));
    }
  );

  for (const [kind, eachOf] of [
    ['`for` loop around a test', loopTotalTest],
    [
      '`forEach` around a test',
      (quantities: string) => `${quantities}.forEach((quantity) => {${loopedTotalTest}});\n`,
    ],
    [
      '`describe.each`',
      (quantities: string) =>
        `describe.each(${quantities})('%i', (quantity) => {${loopedTotalTest}});\n`,
    ],
    ['`test.each`', (quantities: string) => totalTestEach(quantities)],
    [
      '`test.concurrent.each`',
      (quantities: string) => totalTestEach(quantities, 'test.concurrent.each'),
    ],
    [
      '`test.each` with a named list of inputs',
      (quantities: string) => `const quantities = ${quantities};\n${totalTestEach('quantities')}`,
    ],
  ] as const) {
    test.concurrent(
      `GIVEN a ${kind} in \`a.unit.ts\` WHEN a commit adds one with the same steps and other inputs in \`b.unit.ts\` THEN there is no output`,
      async ({ createRepo }) => {
        const repo = await createRepo({ 'a.unit.ts': eachOf('[4, 8]') });

        expect(await repo.commit({ 'b.unit.ts': eachOf('[12, 16]') })).toEqual(passedInSilence);
      }
    );
  }

  describe('GIVEN a rule in the skill `a`', () => {
    for (const [copy, text] of [
      ['the same rule', rule],
      ['the same rule in other words', ruleInOtherWords],
    ]) {
      test.concurrent(
        `WHEN a commit adds ${copy} in the skill \`b\` THEN the output gives the file and line of both rules`,
        async ({ createRepo }) => {
          const repo = await createRepo({ '.agents/skills/a/SKILL.md': skill('a', rule) });

          const result = await repo.commit({
            '.agents/skills/b/SKILL.md': `\n${skill('b', text)}`,
          });

          expect(result).toEqual(passedWithReport('skills/b/SKILL.md:6', 'skills/a/SKILL.md:5'));
        }
      );
    }
  });

  test.concurrent(
    'GIVEN a paragraph in a docs page WHEN a commit adds the same paragraph in another page THEN the output gives the file and line of both paragraphs',
    async ({ createRepo }) => {
      const paragraph =
        'Qwik resumes on the client: the server sends the state of the application in the HTML, and the browser only downloads the code of an event handler when the end-user triggers it for the first time.';
      const repo = await createRepo({ 'docs/a.mdx': `# Resume\n\n${paragraph}\n` });

      const result = await repo.commit({
        'docs/b.mdx': `# Preload\n\nHow it works.\n\n${paragraph}\n`,
      });

      expect(result).toEqual(passedWithReport('docs/b.mdx:5', 'docs/a.mdx:3'));
    }
  );

  test.concurrent(
    'WHEN a commit adds a docs page that repeats two other pages THEN the output gives the file and line of both',
    async ({ createRepo }) => {
      const words = (from: number, to: number) =>
        Array.from({ length: to - from }, (_, i) => `word${from + i}\n`).join('');
      const repo = await createRepo({ 'docs/a.mdx': words(0, 25), 'docs/b.mdx': words(1, 26) });

      const { output } = await repo.commit({ 'docs/c.mdx': words(0, 26) });

      expect(output).toContain('like 25 lines  docs/a.mdx:1');
      expect(output).toContain('like 25 lines  docs/b.mdx:1');
    }
  );
});
