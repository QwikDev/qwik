import { afterEach, describe, expect, test, vi } from 'vitest';
import { removePackage, replacePackage } from './replace-package';
import { createTmpProject } from './tools/tmp-project';

vi.mock('@clack/prompts', () => ({ log: { info: vi.fn(), warn: vi.fn() } }));

describe('replacePackage', () => {
  let project: ReturnType<typeof createTmpProject>;
  afterEach(() => project.cleanup());

  test('renames the dependency key in every package.json and keeps the version', () => {
    project = createTmpProject({
      'package.json': JSON.stringify({
        dependencies: { '@builder.io/qwik-city': '^1.5.0' },
        devDependencies: { other: '1.0.0' },
      }),
      'packages/lib/package.json': JSON.stringify({
        peerDependencies: { '@builder.io/qwik-city': '>=1' },
      }),
    });
    replacePackage('@builder.io/qwik-city', '@qwik.dev/router');
    expect(JSON.parse(project.read('package.json')).dependencies).toEqual({
      '@qwik.dev/router': '^1.5.0',
    });
    expect(JSON.parse(project.read('packages/lib/package.json')).peerDependencies).toEqual({
      '@qwik.dev/router': '>=1',
    });
  });

  test('does not rewrite package.json files without the dependency', () => {
    const content = '{"name":"a",   "dependencies": {"b": "1"}}';
    project = createTmpProject({ 'package.json': content });
    replacePackage('@builder.io/qwik-city', '@qwik.dev/router');
    expect(project.read('package.json')).toBe(content);
  });

  test('replaces mentions in text files', () => {
    project = createTmpProject({
      'src/root.tsx': `import { QwikRouterProvider } from '@builder.io/qwik-city';\nimport '@builder.io/qwik-city/middleware/node';`,
      'README.md': 'Uses @builder.io/qwik-city',
    });
    replacePackage('@builder.io/qwik-city', '@qwik.dev/router');
    expect(project.read('src/root.tsx')).toBe(
      `import { QwikRouterProvider } from '@qwik.dev/router';\nimport '@qwik.dev/router/middleware/node';`
    );
    expect(project.read('README.md')).toBe('Uses @qwik.dev/router');
  });

  test('does not touch lockfiles, changelogs and binary files', () => {
    const content = '@builder.io/qwik-city';
    project = createTmpProject({
      'pnpm-lock.yaml': content,
      'package-lock.json': content,
      'yarn.lock': content,
      'CHANGELOG.md': content,
      'public/image.png': content,
    });
    replacePackage('@builder.io/qwik-city', '@qwik.dev/router');
    for (const file of [
      'pnpm-lock.yaml',
      'package-lock.json',
      'yarn.lock',
      'CHANGELOG.md',
      'public/image.png',
    ]) {
      expect(project.read(file)).toBe(content);
    }
  });

  test('does not replace packages that share the prefix', () => {
    project = createTmpProject({
      'src/a.ts': [
        `import '@builder.io/qwik';`,
        `import '@builder.io/qwik/server';`,
        `import '@builder.io/qwik-labs';`,
        `import '@builder.io/qwik-auth';`,
      ].join('\n'),
    });
    replacePackage('@builder.io/qwik', '@qwik.dev/core');
    expect(project.read('src/a.ts')).toBe(
      [
        `import '@qwik.dev/core';`,
        `import '@qwik.dev/core/server';`,
        `import '@builder.io/qwik-labs';`,
        `import '@builder.io/qwik-auth';`,
      ].join('\n')
    );
  });

  test('treats the package name literally, not as a regular expression', () => {
    project = createTmpProject({ 'src/a.ts': `import '@builderXio/qwik';` });
    replacePackage('@builder.io/qwik', '@qwik.dev/core');
    expect(project.read('src/a.ts')).toBe(`import '@builderXio/qwik';`);
  });

  test('keeps the Qwik 1 names in the package.json settings of the dependency tree, e.g. an override of @builder.io/qwik', () => {
    const tree = {
      overrides: { '@builder.io/qwik': '1.12.0' },
      resolutions: { '**/@builder.io/qwik': '1.12.0' },
      pnpm: {
        overrides: { '@builder.io/qwik': '1.12.0' },
        patchedDependencies: { '@builder.io/qwik@1.12.0': 'patches/qwik.patch' },
      },
    };
    project = createTmpProject({
      'package.json': JSON.stringify({
        description: 'Built with @builder.io/qwik',
        dependencies: { '@builder.io/qwik': '1.12.0' },
        ...tree,
      }),
    });
    replacePackage('@builder.io/qwik', '@qwik.dev/core');
    expect(JSON.parse(project.read('package.json'))).toEqual({
      description: 'Built with @qwik.dev/core',
      dependencies: { '@qwik.dev/core': '1.12.0' },
      ...tree,
    });
  });

  test('keeps the Qwik 1 names in pnpm-workspace.yaml settings but renames catalog entries, e.g. an override next to a catalog', () => {
    const workspace = (name: string) =>
      [
        'packages:',
        "  - 'apps/*'",
        'catalog:',
        `  '${name}': ^1.12.0`,
        'overrides:',
        "  '@builder.io/qwik': 1.12.0",
        '',
      ].join('\n');
    project = createTmpProject({ 'pnpm-workspace.yaml': workspace('@builder.io/qwik') });
    replacePackage('@builder.io/qwik', '@qwik.dev/core');
    expect(project.read('pnpm-workspace.yaml')).toBe(workspace('@qwik.dev/core'));
  });

  test('skipDependencies only replaces mentions', () => {
    project = createTmpProject({
      'package.json': JSON.stringify({ dependencies: { '@qwik-city-plan': '1.0.0' } }),
      'src/entry.ts': `import plan from '@qwik-city-plan';`,
    });
    replacePackage('@qwik-city-plan', '@qwik-router-config', true);
    expect(project.read('src/entry.ts')).toBe(`import plan from '@qwik-router-config';`);
  });
});

describe('replacePackage in listed files', () => {
  let project: ReturnType<typeof createTmpProject>;
  afterEach(() => project.cleanup());

  test('rescopes only the listed files: src/a.tsx is rescoped, src/b.tsx keeps its @builder.io/qwik import', () => {
    const v1Import = `import { component$ } from '@builder.io/qwik';`;
    project = createTmpProject({ 'src/a.tsx': v1Import, 'src/b.tsx': v1Import });
    replacePackage('@builder.io/qwik', '@qwik.dev/core', true, ['src/a.tsx']);
    expect(project.read('src/a.tsx')).toBe(`import { component$ } from '@qwik.dev/core';`);
    expect(project.read('src/b.tsx')).toBe(v1Import);
  });
});

describe('removePackage', () => {
  let project: ReturnType<typeof createTmpProject>;
  afterEach(() => project.cleanup());

  test('removes the package from all dependency lists', () => {
    const untouched = '{"name":"b",  "dependencies": {"a": "1"}}';
    project = createTmpProject({
      'package.json': JSON.stringify({
        dependencies: { '@builder.io/qwik-labs': '0.1.0', a: '1' },
        devDependencies: { '@builder.io/qwik-labs': '0.1.0' },
      }),
      'packages/b/package.json': untouched,
    });
    removePackage('@builder.io/qwik-labs');
    expect(JSON.parse(project.read('package.json'))).toEqual({
      dependencies: { a: '1' },
      devDependencies: {},
    });
    expect(project.read('packages/b/package.json')).toBe(untouched);
  });
});
