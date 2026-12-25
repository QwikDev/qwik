import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, onTestFinished, test } from 'vitest';
import {
  discoveryCaches,
  projectDirectories,
  readDiscoveryFile,
  UntrustedDiscoveryFile,
} from './project-root';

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

  test('walks past a folder named package.json', () => {
    mkdirSync(join(app, 'src/package.json'), { recursive: true });
    onTestFinished(() => rmSync(join(app, 'src/package.json'), { recursive: true }));
    expect(projectDirectories(join(app, 'src'))).toEqual([join(app, 'src'), app]);
  });

  test('keeps a file given as the project, so a wrong path is reported as is', () => {
    writeFileSync(join(app, 'src/root.tsx'), '');
    onTestFinished(() => rmSync(join(app, 'src/root.tsx')));
    expect(projectDirectories(join(app, 'src/root.tsx'))).toEqual([join(app, 'src/root.tsx')]);
  });

  test('keeps a path that does not exist, so a wrong path is reported as is', () => {
    expect(projectDirectories(join(app, 'apps/web'))).toEqual([join(app, 'apps/web')]);
  });

  test('keeps the given directory when no parent has a package.json', () => {
    expect(projectDirectories('/no-qwik-project-required')).toEqual(['/no-qwik-project-required']);
  });
});

const posix = process.platform !== 'win32';

describe('discoveryCaches', () => {
  const cache = (directory: string) => join(directory, 'node_modules/.cache/qwik-mcp');

  test.runIf(posix)('reads the caches of every folder up to the app', () => {
    expect(discoveryCaches(['/app/src', '/app'])).toEqual([cache('/app/src'), cache('/app')]);
  });

  test.runIf(!posix)('reads only the given folder without file owners to check', () => {
    expect(discoveryCaches(['C:\\app\\src', 'C:\\app'])).toEqual([cache('C:\\app\\src')]);
  });
});

describe('readDiscoveryFile', () => {
  const folder = mkdtempSync(join(tmpdir(), 'qwik-mcp-files-'));
  afterAll(() => rmSync(folder, { recursive: true }));
  const write = (name: string, mode: number) => {
    writeFileSync(join(folder, name), '{"token":"t"}');
    // The umask would otherwise narrow the mode under test.
    chmodSync(join(folder, name), mode);
    return join(folder, name);
  };

  test("reads a file from the given folder's cache whatever its mode", async () => {
    expect(await readDiscoveryFile(write('own.json', 0o644), false)).toBe('{"token":"t"}');
  });

  test.runIf(posix)('reads a file from a parent cache that only this user can read', async () => {
    expect(await readDiscoveryFile(write('private.json', 0o600), true)).toBe('{"token":"t"}');
  });

  test.runIf(posix)('refuses a file from a parent cache that others can read', async () => {
    await expect(readDiscoveryFile(write('shared.json', 0o644), true)).rejects.toBeInstanceOf(
      UntrustedDiscoveryFile
    );
  });

  test.runIf(posix)('refuses a FIFO in a parent cache without waiting for a writer', async () => {
    execFileSync('mkfifo', ['-m', '600', join(folder, 'fifo.json')]);
    await expect(readDiscoveryFile(join(folder, 'fifo.json'), true)).rejects.toBeInstanceOf(
      UntrustedDiscoveryFile
    );
  });

  test.runIf(posix)('refuses a symlink in a parent cache', async () => {
    symlinkSync(write('target.json', 0o600), join(folder, 'link.json'));
    await expect(readDiscoveryFile(join(folder, 'link.json'), true)).rejects.toMatchObject({
      code: 'ELOOP',
    });
  });
});
