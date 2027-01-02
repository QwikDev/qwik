import { type BuildConfig, run, nodeTarget } from './util.ts';
import { join } from 'node:path';
import { build, type BuildOptions } from 'esbuild';
import { readPackageJson, writePackageJson } from './package-json.ts';

const PACKAGE = 'eslint-plugin-qwik';

/** Bundling options shared with the package test, so both see the same requires. */
export const eslintBuildOptions = {
  bundle: true,
  platform: 'node',
  external: ['eslint', '@typescript-eslint/utils', 'typescript'],
} satisfies BuildOptions;

export async function buildEslint(config: BuildConfig) {
  const eslintDir = join(config.packagesDir, PACKAGE);
  const eslintOutput = join(eslintDir, 'dist');

  await build({
    entryPoints: [join(eslintDir, 'index.ts')],
    outfile: join(eslintOutput, 'index.js'),
    ...eslintBuildOptions,
    sourcemap: false,
    target: nodeTarget,
    minify: !config.dev,
  });

  console.log(`📐 ${PACKAGE}`);
}

export async function publishEslint(
  config: BuildConfig,
  distTag: string,
  version: string,
  isDryRun: boolean
) {
  const distDir = join(config.packagesDir, PACKAGE);
  const cliPkg = await readPackageJson(distDir);

  // update the cli version
  console.log(`   update version = "${version}"`);
  cliPkg.version = version;
  cliPkg.main = 'index.js';
  await writePackageJson(distDir, cliPkg);

  console.log(`⛴ publishing ${cliPkg.name} ${version}`, isDryRun ? '(dry-run)' : '');

  const npmPublishArgs = ['publish', '--tag', distTag];
  await run('npm', npmPublishArgs, isDryRun, isDryRun, { cwd: distDir });

  console.log(
    `🐳 published version "${version}" of ${cliPkg.name} with dist-tag "${distTag}" to npm`,
    isDryRun ? '(dry-run)' : ''
  );
}

export async function validateEslint(config: BuildConfig, errors: string[]) {
  try {
  } catch (e: any) {
    errors.push(String(e.message || e));
  }
}
