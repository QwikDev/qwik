import { getBanner, importPath, target, externalImportNoEffects } from './util.ts';
import { build, type BuildOptions, type Plugin } from 'esbuild';
import { type BuildConfig } from './util.ts';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { writeSubmodulePackageJson } from './package-json.ts';
import { compileCoreQrls } from './core-library-qrls.ts';

/** Builds @qwik.dev/core/testing */
export async function submoduleTesting(config: BuildConfig) {
  const submodule = 'testing';

  const opts: BuildOptions = {
    entryPoints: [join(config.srcQwikDir, submodule, 'index.ts')],
    outdir: join(config.distQwikPkgDir, submodule),
    sourcemap: config.dev,
    bundle: true,
    target,
    external: [
      'prettier',
      'vitest',
      '@qwik.dev/core',
      '@qwik.dev/core/build',
      '@qwik.dev/core/preloader',
      '@qwik-client-manifest',
    ],
    platform: 'node',
  };

  const coreLibraryQrls = await createCoreLibraryQrlsPlugin(config);
  await build({
    ...opts,
    format: 'esm',
    banner: { js: getBanner('@qwik.dev/core/testing', config.distVersion) },
    outExtension: { '.js': '.mjs' },
    plugins: [
      coreLibraryQrls,
      importPath(/^@qwik\.dev\/core$/, '../core.qwik.mjs'),
      importPath(/^@qwik\.dev\/core\/optimizer$/, '../optimizer.mjs'),
      importPath(/^@qwik\.dev\/core\/server$/, '../server.mjs'),
      externalImportNoEffects(/^(@qwik\.dev\/core\/build|prettier|vitest)$/),
    ],
    define: {
      'globalThis.MODULE_EXT': `"mjs"`,
      'globalThis.RUNNER': `false`,
      'globalThis.QWIK_VERSION': JSON.stringify(config.distVersion),
    },
    target: 'es2020' /* needed for import.meta */,
  });

  await generateTestingPackageJson(config);

  console.log('🦁', submodule);
}

/** Compiles core's `$()` sites for the testing bundle. */
async function createCoreLibraryQrlsPlugin(config: BuildConfig): Promise<Plugin> {
  const tsOptimizerPath = join(config.distQwikPkgDir, 'ts-optimizer.mjs');
  if (!existsSync(tsOptimizerPath)) {
    throw new Error(`testing's build needs the TS optimizer: build it with --optimizer first`);
  }
  const { transformModule } = await import(pathToFileURL(tsOptimizerPath).href);
  const coreDir = join(config.srcQwikDir, 'core');
  return {
    name: 'coreLibraryQrls',
    setup(build) {
      build.onLoad({ filter: /[/\\]core[/\\].*\.tsx?$/ }, async ({ path }) => {
        if (!path.startsWith(coreDir)) {
          return null;
        }
        const result = compileCoreQrls(
          transformModule,
          coreDir,
          path,
          await readFile(path, 'utf8')
        );
        if (!result) {
          return null;
        }
        const contents = result.map
          ? `${result.code}\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(result.map).toString('base64')}`
          : result.code;
        return {
          contents,
          loader: path.endsWith('.tsx') ? 'tsx' : 'ts',
          resolveDir: dirname(path),
        };
      });
    },
  };
}

async function generateTestingPackageJson(config: BuildConfig) {
  const testingDistDir = join(config.distQwikPkgDir, 'testing');
  await writeSubmodulePackageJson(testingDistDir, '@qwik.dev/core/testing', config.distVersion, {
    sideEffects: true,
  });
}
