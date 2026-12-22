import { fileURLToPath } from 'node:url';
import { build, type Rolldown } from 'vite';
import { expect, test } from 'vitest';
import { denoServerAdapter } from './index';

test("resolves deno exports in the Deno server build, as for core's AsyncLocalStorage", async () => {
  const [adapter] = denoServerAdapter({ ssg: null });
  const config = adapter.config({});
  const entry = fileURLToPath(new URL('./entry.deno.js', import.meta.url));
  const result = (await build({
    ...config,
    configFile: false,
    logLevel: 'silent',
    build: {
      ...config.build,
      write: false,
      minify: false,
      ssr: entry,
    },
    plugins: [
      {
        name: 'test-deno-entry',
        resolveId(id) {
          if (id === entry) {
            return id;
          }
        },
        load(id) {
          if (id === entry) {
            return `export { getAsyncLocalStorage } from '@qwik.dev/core/async-local-storage';`;
          }
        },
      },
    ],
  })) as Rolldown.RolldownOutput;

  const chunk = result.output.find((output) => output.type === 'chunk' && output.isEntry);
  expect(chunk?.type).toBe('chunk');
  if (chunk?.type === 'chunk') {
    expect(chunk.code).toContain('Deno.internal');
  }
});
