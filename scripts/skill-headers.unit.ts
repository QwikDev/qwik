import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parseDocument } from 'yaml';

const skillsDir = fileURLToPath(new URL('../.agents/skills', import.meta.url));

const skills = readdirSync(skillsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => {
    const text = readFileSync(join(skillsDir, entry.name, 'SKILL.md'), 'utf8');
    const yaml = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/)?.[1] ?? '';
    return { folder: entry.name, header: parseDocument(yaml) };
  });

describe('skill headers', () => {
  test('are valid YAML: an unquoted colon in a description is an error', () => {
    const errors = skills.flatMap(({ folder, header }) =>
      header.errors.map((error) => `${folder}: ${error.message}`)
    );

    expect(errors).toEqual([]);
  });

  test('name their folder: qwik-plan/SKILL.md has the name qwik-plan', () => {
    const names = skills.map(({ header }) => header.get('name'));

    expect(names).toEqual(skills.map(({ folder }) => folder));
  });
});
