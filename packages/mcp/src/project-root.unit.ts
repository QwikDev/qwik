import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, onTestFinished, test } from 'vitest';
import { discoveryDirectory, projectDirectories } from './project-root';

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

describe('discoveryDirectory', () => {
  const app = mkdtempSync(join(tmpdir(), 'qwik-mcp-discovery-'));
  const cache = (directory: string) => join(directory, 'node_modules/.cache/qwik-mcp');
  const src = join(app, 'src');
  afterAll(() => rmSync(app, { recursive: true }));

  test('reads the given directory when no directory has a running dev server', () => {
    expect(discoveryDirectory([src, app])).toBe(cache(src));
  });

  test('prefers the nearest folder with a running dev server', () => {
    mkdirSync(cache(src), { recursive: true });
    writeFileSync(join(cache(src), `${process.pid}-vite.json`), '{}');
    onTestFinished(() => rmSync(join(cache(src), `${process.pid}-vite.json`)));
    expect(discoveryDirectory([src, app])).toBe(cache(src));
  });

  test('skips a folder a stopped dev server left behind', () => {
    mkdirSync(cache(src), { recursive: true });
    // No process runs with the largest pid.
    writeFileSync(join(cache(src), '2147483647-vite.json'), '{}');
    mkdirSync(cache(app), { recursive: true });
    writeFileSync(join(cache(app), `${process.pid}-vite.json`), '{}');
    expect(discoveryDirectory([src, app])).toBe(cache(app));
  });

  test('skips a folder it cannot read', () => {
    const other = mkdtempSync(join(tmpdir(), 'qwik-mcp-blocked-'));
    onTestFinished(() => rmSync(other, { recursive: true }));
    const blocked = join(other, 'src');
    mkdirSync(join(blocked, 'node_modules/.cache'), { recursive: true });
    writeFileSync(cache(blocked), 'not a folder');
    mkdirSync(cache(other), { recursive: true });
    writeFileSync(join(cache(other), `${process.pid}-vite.json`), '{}');
    expect(discoveryDirectory([blocked, other])).toBe(cache(other));
  });

  test('reads the folder of a stopped dev server when none runs, to explain why', () => {
    const other = mkdtempSync(join(tmpdir(), 'qwik-mcp-stopped-'));
    onTestFinished(() => rmSync(other, { recursive: true }));
    mkdirSync(cache(other), { recursive: true });
    writeFileSync(join(cache(other), '2147483647-vite.json'), '{}');
    expect(discoveryDirectory([join(other, 'src'), other])).toBe(cache(other));
  });
});
