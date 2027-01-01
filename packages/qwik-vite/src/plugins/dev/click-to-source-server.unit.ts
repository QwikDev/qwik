import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { qwikVite } from '../vite';
import { getClickToSourceServer } from './click-to-source-server';

const { mockedLaunchEditor } = vi.hoisted(() => ({ mockedLaunchEditor: vi.fn() }));
vi.mock('launch-editor', () => ({ default: mockedLaunchEditor }));

describe('getClickToSourceServer', () => {
  const sys = {
    os: process.platform,
    dynamicImport: (id: string) => import(id),
  } as any;

  let workDir: string | undefined;

  afterEach(() => {
    if (workDir) {
      fs.rmSync(workDir, { recursive: true, force: true });
      workDir = undefined;
    }
    vi.restoreAllMocks();
  });

  function createFixture() {
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwik-click-to-source-'));
    const rootDir = path.join(workDir, 'app');
    const srcDir = path.join(rootDir, 'src');
    const pkgDir = path.join(workDir, 'packages', 'ui');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.mkdirSync(pkgDir, { recursive: true });

    const rootFile = path.join(srcDir, 'root.tsx');
    const spaceFile = path.join(srcDir, 'my component.tsx');
    const workspaceFile = path.join(pkgDir, 'button.tsx');
    const outsideFile = path.join(workDir, 'secret.tsx');

    fs.writeFileSync(rootFile, 'export default () => <div />;\n');
    fs.writeFileSync(spaceFile, 'export default () => <span />;\n');
    fs.writeFileSync(workspaceFile, 'export const Button = () => <button />;\n');
    fs.writeFileSync(outsideFile, 'export const secret = true;\n');

    return { rootDir, srcDir, pkgDir, rootFile, spaceFile, workspaceFile, outsideFile };
  }

  function createRes() {
    const headers: Record<string, string> = {};
    return {
      statusCode: 200,
      headers,
      body: undefined as string | undefined,
      setHeader(name: string, value: string) {
        headers[name.toLowerCase()] = value;
      },
      end(body?: string) {
        this.body = body;
      },
    };
  }

  const sameOriginHeaders = { host: 'localhost:5173', origin: 'http://localhost:5173' };

  test('passes non-editor requests through to next()', async () => {
    const { rootDir, srcDir } = createFixture();
    const launchEditor = vi.fn();
    const handler = getClickToSourceServer({} as any, sys, rootDir, srcDir, {
      launchEditor,
      throttleMs: 0,
    });
    const res = createRes();
    const next = vi.fn();

    await handler({ method: 'GET', url: '/src/root.tsx', headers: {} } as any, res as any, next);

    expect(next).toHaveBeenCalledOnce();
    expect(launchEditor).not.toHaveBeenCalled();
  });

  test('opens an SSR-only component that is absent from the client moduleGraph', async () => {
    const { rootDir, srcDir, rootFile } = createFixture();
    const launchEditor = vi.fn();
    const server = {
      config: { root: rootDir, base: '/', server: { fs: { strict: true, allow: [rootDir] } } },
      environments: {
        ssr: {
          moduleGraph: {
            getModuleByUrl: (url: string) =>
              url === '/src/root.tsx' ? { file: rootFile } : undefined,
          },
        },
        client: {
          moduleGraph: {
            getModuleByUrl: () => undefined,
            getModuleById: () => undefined,
          },
        },
      },
    } as any;

    const handler = getClickToSourceServer(server, sys, rootDir, srcDir, {
      launchEditor,
      throttleMs: 0,
    });
    const res = createRes();
    const next = vi.fn();

    await handler(
      { method: 'POST', url: '/src/root.tsx?editor:2:33', headers: sameOriginHeaders } as any,
      res as any,
      next
    );

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toBe('editor launch requested');
    expect(launchEditor).toHaveBeenCalledWith(
      `${path.resolve(rootFile)}:2:33`,
      undefined,
      expect.any(Function)
    );
  });

  test('opens repeated clicks on the same component without Vite transform caching', async () => {
    const { rootDir, srcDir, rootFile } = createFixture();
    const launchEditor = vi.fn();
    const server = {
      config: { root: rootDir, base: '/', server: { fs: { strict: true, allow: [rootDir] } } },
      environments: {
        ssr: { moduleGraph: { getModuleByUrl: () => ({ file: rootFile }) } },
      },
    } as any;
    const handler = getClickToSourceServer(server, sys, rootDir, srcDir, {
      launchEditor,
      throttleMs: 0,
    });

    for (let i = 0; i < 2; i++) {
      const res = createRes();
      await handler(
        { method: 'POST', url: '/src/root.tsx?editor:1:1', headers: sameOriginHeaders } as any,
        res as any,
        vi.fn()
      );
      expect(res.statusCode).toBe(200);
    }

    expect(launchEditor).toHaveBeenCalledTimes(2);
  });

  test('opens a file with no :line:col location without appending undefined', async () => {
    const { rootDir, srcDir, rootFile } = createFixture();
    const launchEditor = vi.fn();
    const handler = getClickToSourceServer(
      { config: { root: rootDir, base: '/' } } as any,
      sys,
      rootDir,
      srcDir,
      { launchEditor, throttleMs: 0 }
    );
    const res = createRes();

    await handler(
      { method: 'POST', url: '/src/root.tsx?editor', headers: sameOriginHeaders } as any,
      res as any,
      vi.fn()
    );

    expect(res.statusCode).toBe(200);
    expect(launchEditor).toHaveBeenCalledWith(
      path.resolve(rootFile),
      undefined,
      expect.any(Function)
    );
  });

  test('disambiguates filenames ending with a numeric colon suffix for launch-editor parsing', async () => {
    const posixRoot = '/app';
    const posixSrc = '/app/src';
    const colonFile = '/app/src/notes:12';
    const launchEditor = vi.fn();
    const mockedSys = {
      os: 'linux',
      dynamicImport: async (id: string) => {
        if (id === 'node:path') {
          return path.posix;
        }
        if (id === 'node:fs') {
          return {
            existsSync: (p: string) => p === colonFile,
            statSync: () => ({ isFile: () => true }),
            realpathSync: (p: string) => p,
          };
        }
        return import(id);
      },
    } as any;
    const handler = getClickToSourceServer(
      { config: { root: posixRoot, base: '/' } } as any,
      mockedSys,
      posixRoot,
      posixSrc,
      { launchEditor, throttleMs: 0 }
    );

    const noLocRes = createRes();
    await handler(
      { method: 'POST', url: '/src/notes:12?editor', headers: sameOriginHeaders } as any,
      noLocRes as any,
      vi.fn()
    );
    expect(noLocRes.statusCode).toBe(200);
    expect(launchEditor).toHaveBeenNthCalledWith(
      1,
      '/app/src/notes:12:1:1',
      undefined,
      expect.any(Function)
    );

    const lineOnlyRes = createRes();
    await handler(
      { method: 'POST', url: '/src/notes:12?editor:5', headers: sameOriginHeaders } as any,
      lineOnlyRes as any,
      vi.fn()
    );
    expect(lineOnlyRes.statusCode).toBe(200);
    expect(launchEditor).toHaveBeenNthCalledWith(
      2,
      '/app/src/notes:12:5:1',
      undefined,
      expect.any(Function)
    );
  });

  test('strips custom Vite base and decodes percent-encoded filenames', async () => {
    const { rootDir, srcDir, spaceFile } = createFixture();
    const launchEditor = vi.fn();
    const handler = getClickToSourceServer(
      { config: { root: rootDir, base: '/docs/' } } as any,
      sys,
      rootDir,
      srcDir,
      { launchEditor, throttleMs: 0 }
    );
    const res = createRes();

    await handler(
      {
        method: 'POST',
        url: '/docs/src/my%20component.tsx?editor:1:5',
        headers: sameOriginHeaders,
      } as any,
      res as any,
      vi.fn()
    );

    expect(res.statusCode).toBe(200);
    expect(launchEditor).toHaveBeenCalledWith(
      `${path.resolve(spaceFile)}:1:5`,
      undefined,
      expect.any(Function)
    );
  });

  test('resolves /@fs/ workspace files allowed by server.fs.allow', async () => {
    const { rootDir, srcDir, pkgDir, workspaceFile } = createFixture();
    const launchEditor = vi.fn();
    const normalized = workspaceFile.replace(/\\/g, '/');
    const fsUrl = normalized.startsWith('/') ? `/@fs${normalized}` : `/@fs/${normalized}`;
    const server = {
      config: {
        root: rootDir,
        base: '/',
        server: { fs: { strict: true, allow: [rootDir, pkgDir] } },
      },
    } as any;
    const handler = getClickToSourceServer(server, sys, rootDir, srcDir, {
      launchEditor,
      throttleMs: 0,
    });
    const res = createRes();

    await handler(
      { method: 'POST', url: `${fsUrl}?editor:1:10`, headers: sameOriginHeaders } as any,
      res as any,
      vi.fn()
    );

    expect(res.statusCode).toBe(200);
    expect(launchEditor).toHaveBeenCalledWith(
      `${path.resolve(workspaceFile)}:1:10`,
      undefined,
      expect.any(Function)
    );
  });

  test('rejects non-POST requests with 405 without serving source code', async () => {
    const { rootDir, srcDir } = createFixture();
    const launchEditor = vi.fn();
    const handler = getClickToSourceServer({} as any, sys, rootDir, srcDir, {
      launchEditor,
      throttleMs: 0,
    });
    const res = createRes();
    const next = vi.fn();

    await handler(
      { method: 'GET', url: '/src/root.tsx?editor:1:1', headers: sameOriginHeaders } as any,
      res as any,
      next
    );

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(405);
    expect(launchEditor).not.toHaveBeenCalled();
  });

  test.each([
    ['cross-site origin', { host: 'localhost:5173', origin: 'https://evil.example' }],
    ['missing origin', { host: 'localhost:5173' }],
    ['file:// origin with empty host', { host: '', origin: 'file:///' }],
    ['file:// origin with localhost host', { host: 'localhost:5173', origin: 'file:///' }],
    [
      'cross-site sec-fetch-site',
      {
        host: 'localhost:5173',
        origin: 'http://localhost:5173',
        'sec-fetch-site': 'cross-site',
      },
    ],
  ])('rejects request with %s', async (_, headers) => {
    const { rootDir, srcDir } = createFixture();
    const launchEditor = vi.fn();
    const handler = getClickToSourceServer({} as any, sys, rootDir, srcDir, {
      launchEditor,
      throttleMs: 0,
    });
    const res = createRes();

    await handler(
      { method: 'POST', url: '/src/root.tsx?editor:1:1', headers } as any,
      res as any,
      vi.fn()
    );

    expect(res.statusCode).toBe(403);
    expect(launchEditor).not.toHaveBeenCalled();
  });

  test.each([
    ['uppercase Host header', { host: 'LOCALHOST:5173', origin: 'http://localhost:5173' }],
    ['explicit default http port :80', { host: 'localhost:80', origin: 'http://localhost' }],
    ['explicit default https port :443', { host: 'localhost:443', origin: 'https://localhost' }],
    [
      'HTTP/2 :authority header',
      { ':authority': 'localhost:5173', origin: 'https://localhost:5173' },
    ],
  ])('accepts valid same-origin request with %s', async (_, headers) => {
    const { rootDir, srcDir, rootFile } = createFixture();
    const launchEditor = vi.fn();
    const handler = getClickToSourceServer(
      { config: { root: rootDir, base: '/' } } as any,
      sys,
      rootDir,
      srcDir,
      { launchEditor, throttleMs: 0 }
    );
    const res = createRes();

    await handler(
      { method: 'POST', url: '/src/root.tsx?editor:1:1', headers } as any,
      res as any,
      vi.fn()
    );

    expect(res.statusCode).toBe(200);
    expect(launchEditor).toHaveBeenCalledWith(
      `${path.resolve(rootFile)}:1:1`,
      undefined,
      expect.any(Function)
    );
  });

  test.each([
    '//evil-host/share/file.tsx?editor:1:1',
    '/%5C%5Cevil-host%5Cshare%5Cfile.tsx?editor:1:1',
    '/@fs///evil-host/share/file.tsx?editor:1:1',
    '/@fs/%5C%5Cevil-host%5Cshare%5Cfile.tsx?editor:1:1',
  ])('rejects UNC path %s with 403 before touching the filesystem', async (url) => {
    const { rootDir, srcDir } = createFixture();
    const launchEditor = vi.fn();
    const existsSpy = vi.fn(() => false);
    const mockedSys = {
      os: 'win32',
      dynamicImport: async (id: string) =>
        id === 'node:fs' ? { ...fs, existsSync: existsSpy } : import(id),
    } as any;
    const handler = getClickToSourceServer(
      { config: { root: rootDir, base: '/' } } as any,
      mockedSys,
      rootDir,
      srcDir,
      { launchEditor, throttleMs: 0 }
    );
    const res = createRes();

    await handler({ method: 'POST', url, headers: sameOriginHeaders } as any, res as any, vi.fn());

    expect(res.statusCode).toBe(403);
    expect(existsSpy).not.toHaveBeenCalled();
    expect(launchEditor).not.toHaveBeenCalled();
  });

  test.each([
    ['malformed percent encoding', '/src/%ZZ.tsx?editor:1:1'],
    ['null byte in path', '/src/root.tsx%00.js?editor:1:1'],
  ])('rejects %s with 400', async (_, url) => {
    const { rootDir, srcDir } = createFixture();
    const launchEditor = vi.fn();
    const handler = getClickToSourceServer(
      { config: { root: rootDir, base: '/' } } as any,
      sys,
      rootDir,
      srcDir,
      { launchEditor, throttleMs: 0 }
    );
    const res = createRes();

    await handler({ method: 'POST', url, headers: sameOriginHeaders } as any, res as any, vi.fn());

    expect(res.statusCode).toBe(400);
    expect(launchEditor).not.toHaveBeenCalled();
  });

  test('rejects a symlink inside rootDir that escapes to a file outside allowed roots', async () => {
    const { rootDir, srcDir, outsideFile } = createFixture();
    const launchEditor = vi.fn();
    const linkPath = path.join(srcDir, 'escape-link.tsx');
    let useMockedRealpath = false;
    try {
      fs.symlinkSync(outsideFile, linkPath);
    } catch {
      fs.writeFileSync(linkPath, 'export const linkPlaceholder = true;\n');
      useMockedRealpath = true;
    }

    const effectiveSys = useMockedRealpath
      ? ({
          os: process.platform,
          dynamicImport: async (id: string) =>
            id === 'node:fs'
              ? {
                  ...fs,
                  realpathSync: (p: fs.PathLike) =>
                    path.resolve(String(p)) === path.resolve(linkPath)
                      ? fs.realpathSync(outsideFile)
                      : fs.realpathSync(p),
                }
              : import(id),
        } as any)
      : sys;

    const server = {
      config: { root: rootDir, base: '/', server: { fs: { strict: true, allow: [rootDir] } } },
    } as any;
    const handler = getClickToSourceServer(server, effectiveSys, rootDir, srcDir, {
      launchEditor,
      throttleMs: 0,
    });
    const res = createRes();

    await handler(
      { method: 'POST', url: '/src/escape-link.tsx?editor:1:1', headers: sameOriginHeaders } as any,
      res as any,
      vi.fn()
    );

    expect(res.statusCode).toBe(403);
    expect(launchEditor).not.toHaveBeenCalled();
  });

  test('throttles duplicate launches per target while allowing different targets immediately', async () => {
    vi.useFakeTimers();
    try {
      const { rootDir, srcDir, rootFile, spaceFile } = createFixture();
      const launchEditor = vi.fn();
      const handler = getClickToSourceServer(
        { config: { root: rootDir, base: '/' } } as any,
        sys,
        rootDir,
        srcDir,
        { launchEditor, throttleMs: 500 }
      );

      const firstRes = createRes();
      await handler(
        { method: 'POST', url: '/src/root.tsx?editor:1:1', headers: sameOriginHeaders } as any,
        firstRes as any,
        vi.fn()
      );
      expect(firstRes.statusCode).toBe(200);
      expect(firstRes.body).toBe('editor launch requested');

      // Duplicate click on the same target within throttleMs is suppressed with a distinct status.
      const dupRes = createRes();
      await handler(
        { method: 'POST', url: '/src/root.tsx?editor:1:1', headers: sameOriginHeaders } as any,
        dupRes as any,
        vi.fn()
      );
      expect(dupRes.statusCode).toBe(204);
      expect(dupRes.body).toBeUndefined();
      expect(launchEditor).toHaveBeenCalledTimes(1);

      // Clicking a different target (different file or different location) within throttleMs still launches.
      const otherFileRes = createRes();
      await handler(
        {
          method: 'POST',
          url: '/src/my%20component.tsx?editor:1:1',
          headers: sameOriginHeaders,
        } as any,
        otherFileRes as any,
        vi.fn()
      );
      expect(otherFileRes.statusCode).toBe(200);
      expect(launchEditor).toHaveBeenCalledTimes(2);
      expect(launchEditor).toHaveBeenLastCalledWith(
        `${path.resolve(spaceFile)}:1:1`,
        undefined,
        expect.any(Function)
      );

      // After throttleMs elapses, the original target can be opened again.
      vi.advanceTimersByTime(500);
      const retryRes = createRes();
      await handler(
        { method: 'POST', url: '/src/root.tsx?editor:1:1', headers: sameOriginHeaders } as any,
        retryRes as any,
        vi.fn()
      );
      expect(retryRes.statusCode).toBe(200);
      expect(launchEditor).toHaveBeenCalledTimes(3);
      expect(launchEditor).toHaveBeenLastCalledWith(
        `${path.resolve(rootFile)}:1:1`,
        undefined,
        expect.any(Function)
      );
    } finally {
      vi.useRealTimers();
    }
  });

  test('returns 500 and clears throttle when launchEditor throws synchronously', async () => {
    const { rootDir, srcDir, rootFile } = createFixture();
    const launchEditor = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('editor crashed');
      })
      .mockImplementationOnce(() => {});
    const handler = getClickToSourceServer(
      { config: { root: rootDir, base: '/' } } as any,
      sys,
      rootDir,
      srcDir,
      { launchEditor, throttleMs: 500 }
    );

    const firstRes = createRes();
    await handler(
      { method: 'POST', url: '/src/root.tsx?editor:1:1', headers: sameOriginHeaders } as any,
      firstRes as any,
      vi.fn()
    );
    expect(firstRes.statusCode).toBe(500);
    expect(firstRes.body).toBe('failed to launch editor');

    // Immediate retry succeeds because the failed attempt cleared the throttle.
    const secondRes = createRes();
    await handler(
      { method: 'POST', url: '/src/root.tsx?editor:1:1', headers: sameOriginHeaders } as any,
      secondRes as any,
      vi.fn()
    );
    expect(secondRes.statusCode).toBe(200);
    expect(launchEditor).toHaveBeenCalledTimes(2);
    expect(launchEditor).toHaveBeenLastCalledWith(
      `${path.resolve(rootFile)}:1:1`,
      undefined,
      expect.any(Function)
    );
  });

  test('returns 500 and clears throttle when launchEditor reports immediate failure via error callback', async () => {
    const { rootDir, srcDir, rootFile } = createFixture();
    const launchEditor = vi
      .fn()
      .mockImplementationOnce(
        (file: string, _editor?: string, onError?: (f: string, msg?: string | null) => void) => {
          // Simulates launch-editor invoking onErrorCallback(fileName, null) when no editor is detected.
          onError?.(file, null);
        }
      )
      .mockImplementationOnce(() => {});
    const handler = getClickToSourceServer(
      { config: { root: rootDir, base: '/' } } as any,
      sys,
      rootDir,
      srcDir,
      { launchEditor, throttleMs: 500 }
    );

    const firstRes = createRes();
    await handler(
      { method: 'POST', url: '/src/root.tsx?editor:1:1', headers: sameOriginHeaders } as any,
      firstRes as any,
      vi.fn()
    );
    expect(firstRes.statusCode).toBe(500);
    expect(firstRes.body).toBe('failed to launch editor');

    const secondRes = createRes();
    await handler(
      { method: 'POST', url: '/src/root.tsx?editor:1:1', headers: sameOriginHeaders } as any,
      secondRes as any,
      vi.fn()
    );
    expect(secondRes.statusCode).toBe(200);
    expect(secondRes.body).toBe('editor launch requested');
    expect(launchEditor).toHaveBeenCalledTimes(2);
    expect(launchEditor).toHaveBeenLastCalledWith(
      `${path.resolve(rootFile)}:1:1`,
      undefined,
      expect.any(Function)
    );
  });

  test('rejects path traversal and files outside allowed roots with 403', async () => {
    const { rootDir, srcDir, outsideFile } = createFixture();
    const launchEditor = vi.fn();
    const server = {
      config: { root: rootDir, base: '/', server: { fs: { strict: true, allow: [rootDir] } } },
    } as any;
    const handler = getClickToSourceServer(server, sys, rootDir, srcDir, {
      launchEditor,
      throttleMs: 0,
    });

    const traversalRes = createRes();
    await handler(
      { method: 'POST', url: '/../../secret.tsx?editor:1:1', headers: sameOriginHeaders } as any,
      traversalRes as any,
      vi.fn()
    );
    expect(traversalRes.statusCode).toBe(403);

    const normalizedOutside = outsideFile.replace(/\\/g, '/');
    const outsideFsUrl = normalizedOutside.startsWith('/')
      ? `/@fs${normalizedOutside}`
      : `/@fs/${normalizedOutside}`;
    const outsideRes = createRes();
    await handler(
      { method: 'POST', url: `${outsideFsUrl}?editor:1:1`, headers: sameOriginHeaders } as any,
      outsideRes as any,
      vi.fn()
    );
    expect(outsideRes.statusCode).toBe(403);
    expect(launchEditor).not.toHaveBeenCalled();
  });

  test('returns 404 when the requested source file does not exist', async () => {
    const { rootDir, srcDir } = createFixture();
    const launchEditor = vi.fn();
    const handler = getClickToSourceServer(
      { config: { root: rootDir, base: '/' } } as any,
      sys,
      rootDir,
      srcDir,
      { launchEditor, throttleMs: 0 }
    );
    const res = createRes();

    await handler(
      { method: 'POST', url: '/src/missing.tsx?editor:1:1', headers: sameOriginHeaders } as any,
      res as any,
      vi.fn()
    );

    expect(res.statusCode).toBe(404);
    expect(launchEditor).not.toHaveBeenCalled();
  });

  test('handles SSR-only components end-to-end on a real Vite dev server without returning source code', async () => {
    mockedLaunchEditor.mockReset();
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qwik-click-to-source-vite-'));
    const srcDir = path.join(workDir, 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(path.join(workDir, 'index.html'), '<html><body></body></html>');
    const rootFile = path.join(srcDir, 'root.tsx');
    fs.writeFileSync(rootFile, 'export const Answer = () => <div>42</div>;\n');

    const server = await createServer({
      root: workDir,
      configFile: false,
      logLevel: 'silent',
      plugins: [qwikVite({ csr: true, optimizerOptions: { tsOptimizer: true } })],
      server: { port: 0 },
    });
    try {
      await server.listen();
      const addr = server.httpServer?.address();
      if (!addr || typeof addr === 'string') {
        throw new Error('Expected listening TCP address');
      }
      const origin = `http://localhost:${addr.port}`;

      // Load only in SSR environment — client moduleGraph has never seen /src/root.tsx
      await server.environments.ssr.transformRequest('/src/root.tsx');
      expect(
        server.environments.client.moduleGraph.urlToModuleMap.get('/src/root.tsx')
      ).toBeUndefined();

      const res = await fetch(`${origin}/src/root.tsx?editor:1:29`, {
        method: 'POST',
        headers: { Origin: origin },
      });
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.text()).toBe('editor launch requested');
      expect(mockedLaunchEditor).toHaveBeenCalledTimes(1);
      expect(mockedLaunchEditor).toHaveBeenCalledWith(
        `${path.resolve(rootFile)}:1:29`,
        undefined,
        expect.any(Function)
      );

      // GET does not launch editor or leak raw source code
      const getRes = await fetch(`${origin}/src/root.tsx?editor:1:29`);
      expect(getRes.status).toBe(405);
      expect(await getRes.text()).toBe('');
      expect(mockedLaunchEditor).toHaveBeenCalledTimes(1);

      // Cross-origin POST is rejected
      const crossOriginRes = await fetch(`${origin}/src/root.tsx?editor:1:29`, {
        method: 'POST',
        headers: { Origin: 'https://evil.example' },
      });
      expect(crossOriginRes.status).toBe(403);
      expect(mockedLaunchEditor).toHaveBeenCalledTimes(1);
    } finally {
      await server.close();
    }
  });
});
