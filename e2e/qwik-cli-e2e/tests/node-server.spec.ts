import { execSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { DEFAULT_TIMEOUT, scaffoldQwikProject } from '../utils';

test.each([
  ['node-server', '/', 'assets'],
  ['cloud-run', '/docs/', 'static'],
])(
  'the %s starter limits one-year caching to build assets',
  { timeout: DEFAULT_TIMEOUT * 2 },
  async (adapter, base, assetDir) => {
    const { tmpDir, cleanupFn } = scaffoldQwikProject('empty');
    try {
      const buildOptions = {
        cwd: tmpDir,
        env: { ...process.env, NODE_ENV: 'production' },
        timeout: DEFAULT_TIMEOUT,
      };
      execSync(`npm run qwik -- add ${adapter} --skipConfirmation true`, buildOptions);
      if (base !== '/') {
        const configPath = join(tmpDir, 'vite.config.ts');
        const config = readFileSync(configPath, 'utf8');
        const build = `build: { rolldownOptions: { output: { assetFileNames: '${assetDir}/[hash]-[name].[ext]' } } },`;
        writeFileSync(
          configPath,
          config.replace('  return {', `  return {\n    base: '${base}',\n    ${build}`)
        );
      }
      mkdirSync(join(tmpDir, 'public/assets'), { recursive: true });
      copyFileSync(join(tmpDir, 'public/favicon.svg'), join(tmpDir, 'public/assets/logo.svg'));
      execSync('npm run build', buildOptions);

      const chunk = readdirSync(join(tmpDir, 'dist/build')).find((file) => file.endsWith('.js'));
      const asset = readdirSync(join(tmpDir, 'dist', assetDir)).find((file) =>
        file.endsWith('-bundle-graph.json')
      );
      expect(chunk).toBeDefined();
      expect(asset).toBeDefined();

      const listener = createServer().listen(0, '127.0.0.1');
      await once(listener, 'listening');
      const { port } = listener.address() as AddressInfo;
      listener.close();
      await once(listener, 'close');

      const origin = `http://127.0.0.1:${port}`;
      const server = spawn(process.execPath, [`server/entry.${adapter}.js`], {
        cwd: tmpDir,
        env: { ...buildOptions.env, PORT: String(port), ORIGIN: origin },
        stdio: 'inherit',
      });
      const stopped = once(server, 'exit');
      try {
        const favicon = await vi.waitFor(() => fetch(`${origin}${base}favicon.svg`), {
          timeout: 10_000,
        });
        expect(favicon.status).toBe(200);
        expect(favicon.headers.get('cache-control')).toBeNull();
        await favicon.body?.cancel();

        const logo = await fetch(`${origin}${base}assets/logo.svg`);
        expect(logo.status).toBe(200);
        expect(logo.headers.get('cache-control')).toBeNull();
        await logo.body?.cancel();

        const immutable = 'public, max-age=31536000, immutable';
        const chunkResponse = await fetch(`${origin}${base}build/${chunk}`);
        expect(chunkResponse.status).toBe(200);
        expect(chunkResponse.headers.get('cache-control')).toBe(immutable);
        await chunkResponse.body?.cancel();

        const assetResponse = await fetch(`${origin}${base}${assetDir}/${asset}`);
        expect(assetResponse.status).toBe(200);
        expect(assetResponse.headers.get('cache-control')).toBe(immutable);
        await assetResponse.body?.cancel();

        const manifest = await fetch(`${origin}${base}q-manifest.json`);
        expect(manifest.status).toBe(200);
        expect(manifest.headers.get('cache-control')).toBeNull();
        await manifest.body?.cancel();

        for (const path of ['build/missing.js', 'assets/q-loader-missing.fixture.json']) {
          const missing = await fetch(`${origin}${base}${path}`, { redirect: 'manual' });
          expect(missing.ok).toBe(false);
          expect(missing.headers.get('cache-control') ?? '').not.toContain('immutable');
          await missing.body?.cancel();
        }
      } finally {
        server.kill();
        await stopped;
      }
    } finally {
      cleanupFn();
    }
  }
);
