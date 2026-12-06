import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { updatePackageJsons } from './replace-package';
import { installDeps } from '../utils/install-deps';
import { getPackageManager, readPackageJson, writePackageJson } from './../utils/utils';
import { packageNames, versionTagPriority } from './versions';
import { warn } from './report';
import { gt, gte, major, minVersion, valid, validRange } from 'semver';
import { log, spinner } from '@clack/prompts';

export async function updateDependencies({ redirectV1Packages = false } = {}) {
  const version = getPackageTag();

  // workspace packages too, not only the root package.json
  updatePackageJsons((deps) => {
    let changed = false;
    for (const name of Object.keys(deps)) {
      const newVersion = packageNames.includes(name)
        ? qwikVersion(deps[name], version)
        : toolingVersion(name, deps[name]);
      if (newVersion && deps[name] !== newVersion) {
        deps[name] = newVersion;
        changed = true;
      }
    }
    return changed;
  });

  await overrideV1Packages(version, redirectV1Packages);

  const loading = spinner();
  loading.start(`Updating dependencies...`);
  await runInstall();
  loading.stop('Dependencies have been updated');
}

const V1_REDIRECTS = [
  ['@builder.io/qwik', '@qwik.dev/core'],
  ['@builder.io/qwik-city', '@qwik.dev/router'],
];

/**
 * Libraries built with Qwik 1 would install v1 next to v2, and npm fails on their peer
 * dependencies, unless the root package.json overrides the v1 packages.
 */
async function overrideV1Packages(version: string, hasV1Libraries: boolean) {
  const packageJson = await readPackageJson(process.cwd());
  const fields: Record<string, any> = packageJson;
  const pm = projectPackageManager();
  const pnpm = pm === 'pnpm' ? pnpmVersion() : null;
  const inPnpmWorkspace =
    pm === 'pnpm' &&
    (pnpm ? gte(pnpm, PNPM_WORKSPACE_OVERRIDES_SINCE) : existsSync(PNPM_WORKSPACE));
  const parent = pm === 'pnpm' ? (fields.pnpm ?? {}) : fields;
  const field = pm === 'yarn' ? 'resolutions' : 'overrides';
  const overrides: Record<string, string> = {
    ...(inPnpmWorkspace &&
      Object.fromEntries(
        [...findPnpmOverrides(readPnpmWorkspace()).entries].map(([name, { value }]) => [
          name,
          value,
        ])
      )),
    ...parent[field],
  };
  const deps = { ...fields.dependencies, ...fields.devDependencies };
  let changed = false;
  const redirects: (readonly [name: string, value: string])[] = [];
  for (const [v1, v2] of V1_REDIRECTS) {
    // the app's own range, e.g. a newer prerelease that the update kept
    const range = deps[v2];
    const redirect = /^(https?|file):/.test(range)
      ? range
      : `npm:${v2}@${validRange(range) ? range : version}`;
    const isOwnOverride = String(overrides[v1]).startsWith(`npm:${v2}@`);
    if (overrides[v1] !== redirect && (hasV1Libraries || isOwnOverride)) {
      overrides[v1] = redirect;
      changed = true;
    }
    if (overrides[v1] === redirect) {
      redirects.push([v1, redirect]);
    }
  }
  const moved = inPnpmWorkspace && redirects.some(([v1]) => parent[field]?.[v1]);
  if (!changed && !moved) {
    return;
  }
  if (inPnpmWorkspace) {
    if (!writePnpmOverrides(redirects) || !moved) {
      return;
    }
    for (const [v1] of redirects) {
      delete parent[field][v1];
    }
    if (!Object.keys(parent[field]).length) {
      delete parent[field];
    }
    if (!Object.keys(parent).length) {
      delete fields.pnpm;
    }
    await writePackageJson(process.cwd(), packageJson);
    return;
  }
  parent[field] = overrides;
  if (pm === 'pnpm') {
    fields.pnpm = parent;
  }
  await writePackageJson(process.cwd(), packageJson);
}

const PNPM_WORKSPACE = 'pnpm-workspace.yaml';
const PNPM_WORKSPACE_OVERRIDES_SINCE = '10.6.0';

function pnpmVersion() {
  try {
    const output = execSync('pnpm --version', {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return valid(output.trim());
  } catch {
    return null;
  }
}

function readPnpmWorkspace() {
  return existsSync(PNPM_WORKSPACE) ? readFileSync(PNPM_WORKSPACE, 'utf-8').split('\n') : [];
}

function findPnpmOverrides(lines: string[]) {
  const start = lines.findIndex((line) => /^overrides:/.test(line));
  const isBlock = start === -1 || /^overrides:\s*(#.*)?$/.test(lines[start]);
  const entries = new Map<string, { index: number; value: string; comment: string }>();
  let end = start + 1;
  let indent = '  ';
  for (let i = end; isBlock && start !== -1 && i < lines.length && !/^[^\s#]/.test(lines[i]); i++) {
    const entry = /^(\s+)(['"]?)(.+?)\2\s*:\s*(['"]?)(.*?)\4(\s+#.*)?\s*$/.exec(lines[i]);
    if (entry && !entry[3].startsWith('#')) {
      entries.set(entry[3], { index: i, value: entry[5], comment: entry[6] ?? '' });
      indent = entry[1];
      end = i + 1;
    }
  }
  return { start, end, indent, entries, isBlock };
}

function writePnpmOverrides(redirects: (readonly [name: string, value: string])[]) {
  const lines = readPnpmWorkspace();
  const { start, end, indent, entries, isBlock } = findPnpmOverrides(lines);
  const toLine = ([name, value]: readonly [string, string]) => `${indent}'${name}': '${value}'`;
  if (!isBlock) {
    const missing = redirects.map(([name, value]) => `\`'${name}': '${value}'\``).join(' and ');
    warn(
      PNPM_WORKSPACE,
      `\`overrides\` is on one line, which migrate-v2 can't edit: add ${missing} to it.`
    );
    return false;
  }
  if (start === -1) {
    const text = lines.join('\n');
    const yaml = text.trim() ? text.replace(/\n*$/, '\n\n') : '';
    writeFileSync(PNPM_WORKSPACE, `${yaml}overrides:\n${redirects.map(toLine).join('\n')}\n`);
    return true;
  }
  for (const redirect of redirects) {
    const existing = entries.get(redirect[0]);
    if (existing) {
      lines[existing.index] = toLine(redirect) + existing.comment;
    }
  }
  lines.splice(end, 0, ...redirects.filter(([name]) => !entries.has(name)).map(toLine));
  writeFileSync(PNPM_WORKSPACE, lines.join('\n'));
  return true;
}

const LOCKFILES = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
];

function projectPackageManager() {
  return LOCKFILES.find(([lockfile]) => existsSync(lockfile))?.[1] ?? getPackageManager();
}

/** Keeps a newer version, so running the migration again never downgrades Qwik. */
function qwikVersion(range: string, version: string) {
  if (!validRange(range)) {
    return range;
  }
  const current = minVersion(range);
  return current && gt(current, version) ? range : version;
}

/** V2 requires Vite 8 (Rolldown), Vitest supports Vite 8 since v4. */
function toolingVersion(name: string, range: string) {
  const current = validRange(range) && minVersion(range);
  if (!current) {
    return;
  }
  if (name === 'vite' && major(current) < 8) {
    return '^8.0.0';
  }
  if ((name === 'vitest' || name.startsWith('@vitest/')) && major(current) < 4) {
    return '^4.0.0';
  }
}

/**
 * Resolve the list of available package tags for the "@qwik.dev/core" and get the best match of
 * ^2.0.0 based on the "versionTagPriority"
 */
function getPackageTag() {
  // we assume all migrated packages have the same set of tags
  const tags: [tag: string, version: string][] = execSync('npm dist-tag @qwik.dev/core', {
    encoding: 'utf-8',
  })
    ?.split('\n')
    .filter(Boolean)
    .map((data) =>
      data
        .split(':')
        .map((v) => v?.trim())
        .filter(Boolean)
    )
    .filter((v): v is [string, string] => v.length === 2)
    .sort((a, b) => {
      let aIndex = versionTagPriority.indexOf(a[0]);
      let bIndex = versionTagPriority.indexOf(b[0]);
      if (aIndex === -1) {
        aIndex = Infinity;
      } else if (bIndex === -1) {
        bIndex = Infinity;
      }
      return aIndex - bIndex;
    });

  for (const [, version] of tags) {
    if (major(version) === 2) {
      return version;
    }
  }
  log.warn('Failed to resolve the Qwik version tag, version "2.0.0" will be installed');
  return '2.0.0';
}

export async function installTsMorph() {
  const packageJson = await readPackageJson(process.cwd());
  if (packageJson.dependencies?.['ts-morph'] || packageJson.devDependencies?.['ts-morph']) {
    return false;
  }
  const loading = spinner();
  loading.start('Fetching migration tools..');
  (packageJson.devDependencies ??= {})['ts-morph'] = '23';
  await writePackageJson(process.cwd(), packageJson);
  await runInstall();
  loading.stop('Migration tools have been loaded');
  return true;
}

async function runInstall() {
  const { install } = installDeps(projectPackageManager(), process.cwd());
  const passed = await install;
  if (!passed) {
    throw new Error('Failed to install dependencies');
  }
}

export async function removeTsMorphFromPackageJson() {
  const packageJson = await readPackageJson(process.cwd());
  delete packageJson.dependencies?.['ts-morph'];
  delete packageJson.devDependencies?.['ts-morph'];
  await writePackageJson(process.cwd(), packageJson);
}
