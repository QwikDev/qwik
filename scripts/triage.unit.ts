import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const script = fileURLToPath(new URL('triage.ts', import.meta.url));

/** Replaces `gh` and the Claude API inside the script's own process. */
const fakes = `
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
const { issue, needsReproduction, labeledBy } = JSON.parse(process.env.TRIAGE_TEST);
const log = (line) => process.stdout.write('@' + line + '\\n');
childProcess.execFileSync = (command, args) => {
  const [group, action] = args;
  if (group === 'label') return JSON.stringify(['bug', 'P3', 'needs reproduction'].map((name) => ({ name })));
  if (action === 'view') return JSON.stringify(issue);
  if (action === 'comment') log('comment');
  if (action === 'edit') log('remove ' + args.at(-1));
  if (group === 'api' && args.some((arg) => arg.endsWith('/events'))) return labeledBy + '\\n';
  if (group === 'api') {
    const added = args.filter((arg) => arg.startsWith('labels[]=')).map((arg) => arg.slice(9));
    issue.labels.push(...added.map((name) => ({ name })));
    log('add ' + added.join(', '));
  }
  return '';
};
syncBuiltinESMExports();
globalThis.fetch = async (url, init) => {
  if (url.includes('/models')) {
    return Response.json({ data: [{ id: 'claude-sonnet-x', created_at: '2026-01-01', capabilities: { structured_outputs: { supported: true } } }] });
  }
  const [{ content }] = JSON.parse(init.body).messages;
  log('ask ' + (content.includes('the reporter wrote this') ? 'with' : 'without') + ' the comment');
  const verdict = { type: 'bug', areas: [], v1: false, priority: 'P3', needsReproduction };
  return Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(verdict) }] });
};
`;

const triage = (options: {
  labels: string[];
  needsReproduction: boolean;
  body?: string;
  comment?: string;
  labeledBy?: 'Bot' | 'User';
}) => {
  const issue = {
    number: 1,
    state: 'OPEN',
    title: 'A bug',
    body: options.body ?? 'It fails.',
    url: 'https://github.com/QwikDev/qwik/issues/1',
    createdAt: new Date().toISOString(),
    author: { login: 'reporter' },
    labels: options.labels.map((name) => ({ name })),
    comments: options.comment ? [{ author: { login: 'reporter' }, body: options.comment }] : [],
  };
  const { needsReproduction, labeledBy = 'Bot' } = options;
  return new Promise<string[]>((resolve, reject) => {
    execFile(
      process.execPath,
      ['--import', `data:text/javascript,${encodeURIComponent(fakes)}`, script, '--number', '1'],
      {
        env: {
          ...process.env,
          GH_TOKEN: 'test',
          ANTHROPIC_API_KEY: 'test',
          TRIAGE_TEST: JSON.stringify({ issue, needsReproduction, labeledBy }),
        },
      },
      (error, stdout, stderr) =>
        error
          ? reject(new Error(stderr))
          : resolve(
              stdout
                .split('\n')
                .filter((line) => line.startsWith('@'))
                .map((line) => line.slice(1))
            )
    );
  });
};

describe('GIVEN a new bug', () => {
  test('WHEN it has no reproduction THEN the reporter is asked for one, once', async () => {
    expect(await triage({ labels: [], needsReproduction: true })).toEqual([
      'ask without the comment',
      'comment',
      'add P3, bug, needs reproduction',
    ]);
  });

  test('WHEN it has code snippets and steps THEN nobody is asked for a link', async () => {
    expect(await triage({ labels: [], needsReproduction: false })).toEqual([
      'ask without the comment',
      'add P3, bug',
    ]);
  });
});

describe('GIVEN a bug labeled `needs reproduction`', () => {
  const labels = ['bug', 'P3', 'needs reproduction'];

  test('WHEN the reporter comments with code snippets and steps THEN the label is removed', async () => {
    const actions = await triage({
      labels,
      needsReproduction: false,
      comment: 'the reporter wrote this',
    });

    expect(actions).toEqual(['ask with the comment', 'remove needs reproduction']);
  });

  test('WHEN its body is very long and the reporter comments with code snippets and steps THEN the label is removed', async () => {
    const actions = await triage({
      labels,
      needsReproduction: false,
      body: 'x'.repeat(25_000),
      comment: 'the reporter wrote this',
    });

    expect(actions).toEqual(['ask with the comment', 'remove needs reproduction']);
  });

  test('WHEN it has no priority yet and the reporter comments with code snippets and steps THEN the label is removed', async () => {
    const actions = await triage({
      labels: ['bug', 'needs reproduction'],
      needsReproduction: false,
      comment: 'the reporter wrote this',
    });

    expect(actions).toEqual([
      'ask with the comment',
      'add P3',
      'ask with the comment',
      'remove needs reproduction',
    ]);
  });

  test('WHEN the reporter comments without a reproduction THEN the label stays', async () => {
    const actions = await triage({
      labels,
      needsReproduction: true,
      comment: 'the reporter wrote this',
    });

    expect(actions).toEqual(['ask with the comment']);
  });

  test('WHEN the reporter comments with a link to a repository THEN the label is removed', async () => {
    const actions = await triage({
      labels,
      needsReproduction: true,
      comment: 'https://github.com/reporter/reproduction',
    });

    expect(actions).toEqual(['remove needs reproduction']);
  });

  test('WHEN a maintainer added the label and the reporter comments THEN the label stays', async () => {
    const actions = await triage({
      labels,
      labeledBy: 'User',
      needsReproduction: false,
      comment: 'the reporter wrote this',
    });

    expect(actions).toEqual([]);
  });
});
