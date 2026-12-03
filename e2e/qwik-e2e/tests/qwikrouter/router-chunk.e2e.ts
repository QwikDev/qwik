import { expect, test } from '@playwright/test';
import { qwikVite, type QwikManifest } from '@qwik.dev/core/optimizer';
import { qwikRouter } from '@qwik.dev/router/vite';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const appDir = resolve(__dirname, '../../apps/server-only-modules');

test.describe("the router's chunk in a client build", () => {
  test.describe.configure({ timeout: 120_000 });

  test.skip(({ browserName }) => browserName !== 'chromium', 'Runs once in Chromium e2e.');

  test("groups the router in each output the app asks for, and adds none: a build with two output directories writes those two, each with the router config in the router's chunk", async () => {
    const buildDir = await mkdtemp(join(tmpdir(), 'qwik-router-chunk-'));
    const outDirs = ['out-a', 'out-b'];
    try {
      await build({
        root: appDir,
        mode: 'production',
        configFile: false,
        logLevel: 'error',
        plugins: [qwikRouter(), qwikVite({ tsOptimizer: true })],
        build: {
          outDir: join(buildDir, 'dist'),
          rolldownOptions: {
            input: resolve(appDir, './src/root.tsx'),
            output: outDirs.map((outDir) => ({ dir: join(buildDir, outDir) })),
          },
        },
      });

      expect((await readdir(buildDir)).sort()).toEqual(outDirs);
      for (const outDir of outDirs) {
        const manifest: QwikManifest = JSON.parse(
          await readFile(join(buildDir, outDir, 'q-manifest.json'), 'utf-8')
        );
        const routerConfigChunk = Object.values(manifest.bundles).find((bundle) =>
          bundle.origins?.some((origin) => origin.endsWith('@qwik-router-config'))
        );
        expect(routerConfigChunk?.origins).toContainEqual(
          expect.stringMatching(/qwik-router\/lib\/index\.qwik\.mjs$/)
        );
      }
    } finally {
      await rm(buildDir, { recursive: true, force: true });
    }
  });
});
