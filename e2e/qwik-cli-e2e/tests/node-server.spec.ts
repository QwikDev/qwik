import { execSync } from 'child_process';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  assertHostUnused,
  DEFAULT_TIMEOUT,
  killAllRegisteredProcesses,
  log,
  runCommandUntil,
  scaffoldQwikProject,
} from '../utils';

const SERVE_PORT = 3835;
const host = `http://localhost:${SERVE_PORT}/`;

describe('node-server adapter', () => {
  beforeAll(async () => {
    const { tmpDir, cleanupFn } = scaffoldQwikProject('empty');
    const run = (command: string, env?: Record<string, string>) =>
      execSync(command, {
        cwd: tmpDir,
        env: { ...process.env, ...env },
        stdio: ['ignore', 'inherit', 'inherit'],
      });

    // An app that switches adapters keeps the packages of both.
    for (const adapter of ['express', 'node-server']) {
      run(`pnpm qwik add ${adapter} --skipConfirmation=true`, {
        // In CI, pnpm refuses to install the dependencies an adapter adds.
        pnpm_config_frozen_lockfile: 'false',
      });
    }
    writeRoute(tmpDir, 'streaming/index.tsx', STREAMING_PAGE_SOURCE);
    writeRoute(tmpDir, 'release/index.ts', RELEASE_ENDPOINT_SOURCE);
    run('pnpm build', { NODE_ENV: 'production' });

    await assertHostUnused(host);
    await runCommandUntil('pnpm serve', tmpDir, (output) => output.includes('listening on'), {
      NODE_ENV: 'production',
      PORT: `${SERVE_PORT}`,
    });

    return async () => {
      try {
        await killAllRegisteredProcesses();
      } catch (e) {
        log(`Error during process cleanup: ${e.message}`);
      }
      cleanupFn();
    };
  }, 300000);

  for (const encoding of ['gzip', 'br']) {
    test(
      `streams a page compressed with ${encoding} while it still renders`,
      { timeout: DEFAULT_TIMEOUT },
      async () => {
        const response = await fetch(`${host}streaming/`, {
          headers: { accept: 'text/html', 'accept-encoding': encoding },
        });
        expect(response.headers.get('content-encoding')).toBe(encoding);

        let html = '';
        const pageEnd = (async () => {
          for await (const chunk of response.body!.pipeThrough(new TextDecoderStream())) {
            html += chunk;
          }
        })();

        await expect.poll(() => html, { timeout: 10000 }).toContain('id="page-start"');
        expect(html).not.toContain('id="page-end"');

        await fetch(`${host}release/`);
        await pageEnd;
        expect(html).toContain('id="page-end"');
      }
    );
  }
});

// The filler exceeds Qwik's 20 kB initial streaming buffer.
const STREAMING_PAGE_SOURCE = `import { component$ } from '@qwik.dev/core';
import { SSRStream } from '@qwik.dev/core/internal';

const holdStream = () =>
  new Promise<void>((release) => {
    (globalThis as any).releaseStream = release;
  });

export default component$(() => (
  <>
    <p id="page-start">{'streamed '.repeat(2500)}</p>
    <SSRStream>
      {async function* () {
        await holdStream();
        yield <p id="page-end">done</p>;
      }}
    </SSRStream>
  </>
));
`;

const RELEASE_ENDPOINT_SOURCE = `import type { RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = ({ text }) => {
  (globalThis as any).releaseStream();
  text(200, 'released');
};
`;

function writeRoute(appDir: string, path: string, source: string) {
  const file = join(appDir, 'src/routes', path);
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, source);
}
