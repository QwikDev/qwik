import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { request, type OutgoingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import { qwikMcp } from './index';

const writeFile = vi.hoisted(() => vi.fn());
// Writes for real, so a test can act while the discovery file is written.
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  writeFile.mockImplementation(actual.writeFile);
  return { ...actual, writeFile };
});

/** Configures the plugin on a fake Vite server whose events a test emits. */
const configureVite = async () => {
  const root = await mkdtemp(join(tmpdir(), 'qwik-mcp-endpoint-'));
  const httpServer = new EventEmitter();
  onTestFinished(async () => {
    httpServer.emit('close');
    await rm(root, { recursive: true, force: true });
  });
  (qwikMcp().configureServer as (vite: object) => void)({
    httpServer,
    config: { root, server: {}, logger: console },
    ws: { on() {} },
  });
  return { httpServer, directory: join(root, 'node_modules/.cache/qwik-mcp') };
};

/** Starts the control endpoint as Vite would, without a browser or a dev server. */
const startEndpoint = async () => {
  const { httpServer, directory } = await configureVite();
  httpServer.emit('listening');
  // Rejects until the file is fully written, so polling retries.
  const discovery = async () => {
    const [file] = await readdir(directory);
    return JSON.parse(await readFile(join(directory, file), 'utf8')) as {
      url: string;
      token: string;
    };
  };
  await expect.poll(discovery, { timeout: 5000 }).toMatchObject({ token: expect.any(String) });
  const { url, token } = await discovery();
  const authorized = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  return { httpServer, directory, url, token, authorized };
};

/** Uses node:http, which unlike fetch can send any Host and Origin header. */
const send = (
  url: string,
  options: { method?: string; headers?: OutgoingHttpHeaders; body?: string }
) =>
  new Promise<{ status?: number; body: string }>((resolve, reject) => {
    const req = request(
      url,
      { method: options.method ?? 'POST', headers: options.headers, agent: false },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      }
    );
    req.on('error', reject);
    req.end(options.body);
  });

describe('control endpoint', () => {
  test('needs the session token: no token, a wrong token and a token of another length get 403', async () => {
    const { url, token } = await startEndpoint();
    for (const authorization of [
      undefined,
      `Bearer ${'0'.repeat(token.length)}`,
      `Bearer ${token}0`,
    ]) {
      const headers = authorization ? { authorization } : {};
      expect((await send(url, { headers, body: '{}' })).status, authorization).toBe(403);
    }
  });

  test('refuses browser pages even with the token: an Origin of null or a localhost Host gets 403', async () => {
    const { url, authorized } = await startEndpoint();
    const port = new URL(url).port;
    expect((await send(url, { headers: { ...authorized, origin: 'null' } })).status).toBe(403);
    expect(
      (await send(url, { headers: { ...authorized, host: `localhost:${port}` } })).status
    ).toBe(403);
  });

  test('answers only POST on its own path: GET gets 405 and POST /other gets 404', async () => {
    const { url, authorized } = await startEndpoint();
    expect((await send(url, { method: 'GET', headers: authorized })).status).toBe(405);
    const other = new URL('/other', url).href;
    expect((await send(other, { headers: authorized, body: '{}' })).status).toBe(404);
  });

  test('caps the request body: a body over 8 KiB gets a too-large error', async () => {
    const { url, authorized } = await startEndpoint();
    const reply = await send(url, { headers: authorized, body: 'x'.repeat(8193) });
    expect(JSON.parse(reply.body)).toEqual({ error: 'MCP request is too large.' });
  });

  test('answers an authorized call: an unknown tool gets an unknown tool error', async () => {
    const { url, authorized } = await startEndpoint();
    const reply = await send(url, {
      headers: authorized,
      body: JSON.stringify({ name: 'write_file' }),
    });
    expect(reply.status).toBe(200);
    expect(JSON.parse(reply.body)).toEqual({ error: 'Unknown MCP tool.' });
  });

  test('fails a page call whose page has gone: inspect_page for http://localhost:5173/ with no connected page gets the no connected page error', async () => {
    const { url, authorized } = await startEndpoint();
    const reply = await send(url, {
      headers: authorized,
      body: JSON.stringify({ name: 'inspect_page', args: { url: 'http://localhost:5173/' } }),
    });
    expect(JSON.parse(reply.body)).toEqual({
      error: 'No connected page. Open the requested Qwik URL in a local browser.',
    });
  });

  test('stops with Vite: after close the port refuses connections and the discovery file is gone', async () => {
    const { httpServer, directory, url, authorized } = await startEndpoint();
    httpServer.emit('close');
    // Windows refuses a closed loopback port only after about two seconds.
    await expect
      .poll(
        () =>
          send(url, { headers: authorized }).then(
            () => 'answered',
            (error: NodeJS.ErrnoException) => error.code
          ),
        { timeout: 5000 }
      )
      .toBe('ECONNREFUSED');
    await expect.poll(() => readdir(directory)).toEqual([]);
  });

  test('removes the discovery file during close, since Vite exits right after on SIGTERM: the file is gone when close returns', async () => {
    const { httpServer, directory } = await startEndpoint();
    const [file] = await readdir(directory);
    httpServer.emit('close');
    expect(existsSync(join(directory, file))).toBe(false);
  });

  test('removes the discovery file on SIGINT and leaves the exit to another listener: that listener still runs', async () => {
    const other = vi.fn();
    process.on('SIGINT', other);
    onTestFinished(() => {
      process.off('SIGINT', other);
    });
    const listeners = process.listenerCount('SIGINT');
    const { directory } = await startEndpoint();
    await expect.poll(() => process.listenerCount('SIGINT')).toBe(listeners + 1);
    process.emit('SIGINT', 'SIGINT');
    expect(other).toHaveBeenCalledWith('SIGINT');
    expect(await readdir(directory)).toEqual([]);
    expect(process.listenerCount('SIGINT')).toBe(listeners);
  });

  test('adds no signal listeners across restarts: after close, SIGINT and SIGHUP have the listeners they had before', async () => {
    const before = [process.listenerCount('SIGINT'), process.listenerCount('SIGHUP')];
    const { httpServer } = await startEndpoint();
    await expect.poll(() => process.listenerCount('SIGHUP')).toBe(before[1] + 1);
    httpServer.emit('close');
    expect([process.listenerCount('SIGINT'), process.listenerCount('SIGHUP')]).toEqual(before);
  });

  test('stops with Vite during startup: a close while the discovery file is written leaves no file', async () => {
    const { httpServer, directory } = await configureVite();
    const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
    const written = new Promise<void>((resolve) => {
      writeFile.mockImplementationOnce(async (...args: Parameters<typeof actual.writeFile>) => {
        httpServer.emit('close');
        await actual.writeFile(...args);
        resolve();
      });
    });
    httpServer.emit('listening');
    await written;
    await expect.poll(() => readdir(directory)).toEqual([]);
  });
});
