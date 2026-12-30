import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parse } from 'yaml';

interface Step {
  uses?: string;
  run?: string;
  with?: { script?: string };
}
interface Job extends Step {
  permissions?: object | string;
  steps?: Step[];
}
interface Workflow {
  file: string;
  on: object | string;
  permissions?: object | string;
  jobs: Record<string, Job>;
}

const github = fileURLToPath(new URL('../.github/', import.meta.url));
const load = (file: string) => ({ file, ...parse(readFileSync(github + file, 'utf8')) });

const workflows: Workflow[] = readdirSync(`${github}workflows`)
  .filter((file) => /\.ya?ml$/.test(file))
  .map((file) => load(`workflows/${file}`));
const actions = readdirSync(`${github}actions`).map((name) => load(`actions/${name}/action.yml`));

const steps: (Step & { file: string })[] = [
  ...workflows.flatMap(({ file, jobs }) =>
    Object.values(jobs).flatMap((job) =>
      [job, ...(job.steps ?? [])].map((step) => ({ file, ...step }))
    )
  ),
  ...actions.flatMap(({ file, runs }) => runs.steps.map((step: Step) => ({ file, ...step }))),
];

describe('GitHub workflows', () => {
  test('GIVEN a workflow THEN it sets its permissions, for all its jobs or for each one', () => {
    const unset = workflows.filter(
      ({ permissions, jobs }) => !permissions && Object.values(jobs).some((job) => !job.permissions)
    );

    expect(unset.map(({ file }) => file)).toEqual([]);
  });

  test('GIVEN a workflow THEN `pull_request_target` does not start it, since that gives a fork our secrets', () => {
    const risky = workflows.filter(({ on }) => JSON.stringify(on).includes('pull_request_target'));

    expect(risky.map(({ file }) => file)).toEqual([]);
  });

  test("GIVEN an action from outside GitHub's `actions` organization THEN a full commit SHA pins it", () => {
    const moving = steps.filter(
      ({ uses }) => uses && !/^(\.\/|actions\/)/.test(uses) && !/@[0-9a-f]{40}$/.test(uses)
    );

    expect(moving.map(({ file, uses }) => `${file}: ${uses}`)).toEqual([]);
  });

  test('GIVEN a script THEN it gets a title, a body, a comment or a branch name from `env`, not from `${{ }}`', () => {
    const injectable = steps.flatMap(({ file, run, with: input }) =>
      [...`${run}\n${input?.script}`.matchAll(/\$\{\{[^}]*\}\}/g)]
        .map(([expression]) => expression)
        .filter((expression) =>
          /head_ref|ref_name|github\.ref\b|event\.(?!inputs\.|repository\.)/.test(expression)
        )
        .map((expression) => `${file}: ${expression}`)
    );

    expect(injectable).toEqual([]);
  });
});
