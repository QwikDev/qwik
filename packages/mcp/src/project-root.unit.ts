import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { discoveryCaches, projectDirectories } from './project-root';

describe('projectDirectories', () => {
  const app = mkdtempSync(join(tmpdir(), 'qwik-mcp-root-'));
  writeFileSync(join(app, 'package.json'), '{}');
  mkdirSync(join(app, 'src/routes'), { recursive: true });
  afterAll(() => rmSync(app, { recursive: true }));

  test('keeps a directory that has a package.json', () => {
    expect(projectDirectories(app)).toEqual([app]);
  });

  test('reaches the app when the client starts the server in a subdirectory', () => {
    expect(projectDirectories(join(app, 'src/routes'))).toEqual([
      join(app, 'src/routes'),
      join(app, 'src'),
      app,
    ]);
  });

  test('keeps a path that does not exist, so a wrong path is reported as is', () => {
    expect(projectDirectories(join(app, 'apps/web'))).toEqual([join(app, 'apps/web')]);
  });

  test('keeps the given directory when no parent has a package.json', () => {
    expect(projectDirectories('/no-qwik-project-required')).toEqual(['/no-qwik-project-required']);
  });
});

describe('discoveryCaches', () => {
  const cache = (directory: string) => join(directory, 'node_modules/.cache/qwik-mcp');

  test('reads the caches of every folder up to the app', () => {
    expect(discoveryCaches(['/app/src', '/app'])).toEqual([cache('/app/src'), cache('/app')]);
  });
});
