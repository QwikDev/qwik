import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const qwikPkgDir = join(__dirname, '..', '..');
const repoRoot = join(qwikPkgDir, '..', '..');
const fixtureDirs: string[] = [];

afterEach(() => {
  while (fixtureDirs.length) {
    rmSync(fixtureDirs.pop()!, { recursive: true, force: true });
  }
});

describe('@qwik.dev/core/testing build', () => {
  it('server-renders an HMR component in dev mode', () => {
    const testingEntry = join(qwikPkgDir, 'dist', 'testing', 'index.mjs');
    if (!existsSync(testingEntry)) {
      throw new Error('Build core first: pnpm build.core.dev');
    }

    const fixtureDir = mkdtempSync(join(repoRoot, '.tmp-testing-build-'));
    fixtureDirs.push(fixtureDir);
    mkdirSync(join(fixtureDir, 'src'));
    writeFileSync(
      join(fixtureDir, 'vitest.config.ts'),
      `import { qwikVite } from '@qwik.dev/core/optimizer';
import { defineConfig } from 'vitest/config';

export default defineConfig({ plugins: [qwikVite({ tsOptimizer: true })] });
`
    );
    writeFileSync(
      join(fixtureDir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          jsx: 'react-jsx',
          jsxImportSource: '@qwik.dev/core',
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
        },
      })
    );
    writeFileSync(
      join(fixtureDir, 'src', 'counter.test.tsx'),
      `import { component$, useSignal } from '@qwik.dev/core';
import { ssrRenderToDom, trigger, waitForDrain } from '@qwik.dev/core/testing';
import { expect, test } from 'vitest';

const Counter = component$(() => {
  const count = useSignal(0);
  return <button onClick$={() => count.value++}>{count.value}</button>;
});

test('ssrRenderToDom renders a component', async () => {
  const { container, document } = await ssrRenderToDom(<Counter />);
  expect(document.querySelector('button')?.textContent).toBe('0');

  await trigger(container.element, 'button', 'click');
  expect(document.querySelector('button')?.textContent).toBe('1');

  const hmrScript = Array.from(document.querySelectorAll('script[type="qwik/vnode"]')).find(
    (script) => script.hasAttribute('q:hmr-targets')
  );
  const targets = JSON.parse(hmrScript?.getAttribute('q:hmr-targets') ?? '[]') as [
    string,
    number[],
  ][];
  const sourceFile = targets
    .map(([file]) => file)
    .find((file) => file.includes('counter.test.tsx'));
  expect(sourceFile).toBeTruthy();

  const t = 123456789;
  await trigger(document.documentElement, null, 'd:q-hmr', {
    detail: { files: [sourceFile], t },
  });
  await true;
  await waitForDrain(container);

  expect((document as any).__hmrDone).toBe(t);
  expect(document.querySelector('button')?.textContent).toBe('1');
});
`
    );

    const result = spawnSync(
      process.execPath,
      [
        join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs'),
        'run',
        'src/counter.test.tsx',
        '--config',
        'vitest.config.ts',
      ],
      { cwd: fixtureDir, encoding: 'utf8' }
    );
    expect(result.status, result.stdout + result.stderr).toBe(0);
  }, 30_000);
});
