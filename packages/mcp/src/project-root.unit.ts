import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, onTestFinished, test } from 'vitest';
import {
  discoveryCaches,
  projectDirectories,
  readProjectFile,
  rebaseResult,
  scriptsDirectory,
  UntrustedFile,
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

describe('readProjectFile', () => {
  const folder = mkdtempSync(join(tmpdir(), 'qwik-mcp-files-'));
  afterAll(() => rmSync(folder, { recursive: true }));
  const write = (name: string, mode: number) => {
    writeFileSync(join(folder, name), '{"token":"t"}');
    // The umask would otherwise narrow the mode under test.
    chmodSync(join(folder, name), mode);
    return join(folder, name);
  };

  test("reads a file from the given folder's cache whatever its mode", async () => {
    expect(await readProjectFile(write('own.json', 0o644), false, 0o077)).toBe('{"token":"t"}');
  });

  test.runIf(posix)('reads a file from a parent cache that only this user can read', async () => {
    expect(await readProjectFile(write('private.json', 0o600), true, 0o077)).toBe('{"token":"t"}');
  });

  test.runIf(posix)('refuses a file from a parent cache that others can read', async () => {
    await expect(readProjectFile(write('shared.json', 0o644), true, 0o077)).rejects.toBeInstanceOf(
      UntrustedFile
    );
  });

  test.runIf(posix)('reads a parent package.json others can read but not write', async () => {
    expect(await readProjectFile(write('package.json', 0o644), true, 0o022)).toBe('{"token":"t"}');
  });

  test.runIf(posix)('refuses a group-writable parent package.json', async () => {
    await expect(
      readProjectFile(write('group-package.json', 0o664), true, 0o022)
    ).rejects.toBeInstanceOf(UntrustedFile);
  });

  test.runIf(posix)('refuses a group-writable discovery file from a parent cache', async () => {
    await expect(readProjectFile(write('group.json', 0o660), true, 0o077)).rejects.toBeInstanceOf(
      UntrustedFile
    );
  });

  test.runIf(posix)('refuses a FIFO in a parent cache without waiting for a writer', async () => {
    execFileSync('mkfifo', ['-m', '600', join(folder, 'fifo.json')]);
    await expect(readProjectFile(join(folder, 'fifo.json'), true, 0o077)).rejects.toBeInstanceOf(
      UntrustedFile
    );
  });

  test.runIf(posix)('refuses a symlink in a parent cache', async () => {
    symlinkSync(write('target.json', 0o600), join(folder, 'link.json'));
    await expect(readProjectFile(join(folder, 'link.json'), true, 0o077)).rejects.toMatchObject({
      code: 'ELOOP',
    });
  });
});

describe('scriptsDirectory', () => {
  const app = mkdtempSync(join(tmpdir(), 'qwik-mcp-scripts-'));
  writeFileSync(join(app, 'package.json'), '{}');
  mkdirSync(join(app, 'src'));
  afterAll(() => rmSync(app, { recursive: true }));

  test("uses the app's package.json when started in a subdirectory", () => {
    expect(scriptsDirectory([join(app, 'src'), app])).toBe(app);
  });

  test('passes a node_modules that only holds tool caches', () => {
    mkdirSync(join(app, 'src/node_modules/.cache'), { recursive: true });
    onTestFinished(() => rmSync(join(app, 'src/node_modules'), { recursive: true }));
    expect(scriptsDirectory([join(app, 'src'), app])).toBe(app);
  });

  test('stops at a folder with its own node_modules, as npm run does', () => {
    mkdirSync(join(app, 'src/node_modules/vite'), { recursive: true });
    onTestFinished(() => rmSync(join(app, 'src/node_modules'), { recursive: true }));
    expect(scriptsDirectory([join(app, 'src'), app])).toBe(join(app, 'src'));
  });
});

describe.runIf(process.platform !== 'win32')('rebaseResult', () => {
  const rebase = (name: string, result: Record<string, unknown>) =>
    rebaseResult(name, result, '/app', '/app/src');

  test('rebases list_routes files and layouts from Vite root paths', () => {
    expect(
      rebase('list_routes', {
        routes: [{ file: 'src/routes/index.tsx', layouts: ['src/routes/layout.tsx'] }],
      })
    ).toEqual({ routes: [{ file: 'routes/index.tsx', layouts: ['routes/layout.tsx'] }] });
  });

  test('rebases a locate_element source and keeps its leading slash', () => {
    expect(rebase('locate_element', { source: { file: '/src/root.tsx', line: 1 } })).toEqual({
      source: { file: '/root.tsx', line: 1 },
    });
  });

  test('gives a file outside the reported root as /@fs/ with its absolute path', () => {
    expect(
      rebaseResult(
        'locate_element',
        { source: { file: '/src/lib/a.tsx' } },
        '/app',
        '/app/src/routes'
      )
    ).toEqual({ source: { file: '/@fs/app/src/lib/a.tsx' } });
  });

  test('keeps a folder named like ..x inside the reported root', () => {
    expect(rebase('locate_element', { source: { file: '/src/..x/a.tsx' } })).toEqual({
      source: { file: '/..x/a.tsx' },
    });
  });

  test('leaves an absolute path under Vite root as it is', () => {
    expect(rebase('locate_element', { source: { file: '/app/lib/a.tsx' } })).toEqual({
      source: { file: '/app/lib/a.tsx' },
    });
  });

  test('leaves inspect_page paths alone, since they are absolute', () => {
    const result = {
      tree: [{ id: '1', source: { file: '/app/src/root.tsx' } }],
      components: [{ path: '/app/src/root.tsx_Root_component', name: 'Root' }],
    };
    expect(rebase('inspect_page', result)).toEqual(result);
  });
});
