import { build } from 'esbuild';
import { chmod, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLlmsManifest, createLlmsMirrors } from '../docs/scripts/generate-llms.ts';
import { exportedNames, parseApiReport, typeLists } from './src/api-report.ts';
const kit = fileURLToPath(new URL('./src/devtools.ts', import.meta.url));
const shared = {
  bundle: true,
  format: 'esm',
  target: 'esnext',
  alias: { '@qwik.dev/devtools/kit': kit },
  logLevel: 'info',
};
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
const { version } = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
const mirrors = createLlmsMirrors({
  baseUrl: 'https://next.qwik.dev',
  packageDir: fileURLToPath(new URL('../docs', import.meta.url)),
  outputDir: fileURLToPath(new URL('./dist', import.meta.url)),
  entries: createLlmsManifest(),
});
await writeFile(
  'dist/docs.json',
  JSON.stringify({
    version,
    documents: mirrors.map(({ entry, canonicalUrl, content }) => ({
      id: entry.pathname,
      title: entry.title,
      description: entry.description,
      url: canonicalUrl,
      content,
    })),
  })
);
// CI fails when these API Extractor reports drift from the source types.
const apiReports = (
  await Promise.all(
    ['qwik', 'qwik-router', 'qwik-vite'].map(async (name) => {
      const source = fileURLToPath(new URL(`../${name}/src`, import.meta.url));
      return (await readdir(source, { recursive: true }))
        .filter((file) => file.endsWith('.api.md'))
        .map((file) => join(source, file));
    })
  )
)
  .flat()
  .sort();
const listedNames = Object.fromEntries(
  await Promise.all(
    Object.entries(typeLists).map(async ([entry, { file }]) => {
      const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
      const names = new Set(exportedNames(source).keys());
      if (!names.size) {
        throw new Error(`No exports found in ${file}; every ${entry} import path would be wrong.`);
      }
      return [entry, names];
    })
  )
);
const declarations = (
  await Promise.all(
    apiReports.map(async (file) => {
      const entry = basename(file, '.api.md');
      return parseApiReport(entry, await readFile(file, 'utf8'), listedNames[entry]);
    })
  )
).flat();
if (!declarations.length) {
  throw new Error('No API report declarations found; dist/api.json would ship empty.');
}
await writeFile('dist/api.json', JSON.stringify({ version, declarations }));
await build({
  ...shared,
  entryPoints: ['src/browser.ts'],
  outfile: 'dist/browser.js',
  platform: 'browser',
  external: ['@qwik.dev/core/internal'],
});
await build({
  ...shared,
  entryPoints: ['src/index.ts', 'src/cli.ts'],
  outdir: 'dist',
  platform: 'node',
  packages: 'external',
});
await writeFile(
  'dist/index.d.ts',
  "import type { Plugin } from 'vite';\nexport declare function qwikMcp(): Plugin;\n"
);
await chmod('dist/cli.js', 0o755);
