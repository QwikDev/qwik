import { describe, expect, test } from 'vitest';
import { isQwikSourceFile } from './run-codemods';

describe('isQwikSourceFile', () => {
  test('loads a file that imports a Qwik package: src/a.ts importing @qwik.dev/core is loaded', () => {
    expect(isQwikSourceFile('src/a.ts', `import { $ } from '@qwik.dev/core';`)).toBe(true);
  });

  test('loads a file that imports a Qwik 1 virtual module: src/entry.ts importing @qwik-city-plan is loaded', () => {
    expect(isQwikSourceFile('src/entry.ts', `import plan from '@qwik-city-plan';`)).toBe(true);
  });

  test('loads every JSX file: src/icon.tsx with no import is loaded', () => {
    expect(isQwikSourceFile('src/icon.tsx', `export const Icon = () => <svg />;`)).toBe(true);
  });

  test('loads every route file: src/routes/plugin.ts with no import is loaded', () => {
    expect(isQwikSourceFile('src/routes/plugin.ts', `export const onRequest = () => {};`)).toBe(
      true
    );
  });

  test('skips other source files: apps/api/src/main.ts importing @nestjs/core is skipped', () => {
    expect(
      isQwikSourceFile('apps/api/src/main.ts', `import { NestFactory } from '@nestjs/core';`)
    ).toBe(false);
  });
});
