import { describe, expect, test, vi } from 'vitest';
import type { TransformModulesOptions, TransformOutput } from '@qwik.dev/optimizer';
import { cacheTransforms } from './transform-cache';

// Inputs as large as core; app files are small enough to transform every time.
const core = 'core'.padEnd(60_000);
const edit = (n: number) => `edit ${n}`.padEnd(60_000);

const transformOpts = (code: string, isServer = false) =>
  ({ input: [{ path: 'core.qwik.mjs', code }], isServer }) as TransformModulesOptions;

const createOptimizerModule = () => {
  const transformModules = vi.fn(
    async (opts: TransformModulesOptions) =>
      ({ modules: [{ code: `out:${opts.input[0].code.trim()}` }] }) as unknown as TransformOutput
  );
  const optimizerModule = {
    createOptimizer: async () => ({ sys: {}, transformModules }),
  } as unknown as typeof import('@qwik.dev/optimizer');
  return { optimizerModule, transformModules };
};

describe('cacheTransforms', () => {
  test('reuses a transform across optimizers: a second build of unchanged core skips the optimizer', async () => {
    const { optimizerModule, transformModules } = createOptimizerModule();
    const cached = cacheTransforms(optimizerModule);

    const first = await (await cached.createOptimizer({})).transformModules(transformOpts(core));
    const second = await (await cached.createOptimizer({})).transformModules(transformOpts(core));

    expect(transformModules).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  test('transforms again when the input changes: edited code or another target', async () => {
    const { optimizerModule, transformModules } = createOptimizerModule();
    const optimizer = await cacheTransforms(optimizerModule).createOptimizer({});

    await optimizer.transformModules(transformOpts(edit(1)));
    await optimizer.transformModules(transformOpts(edit(2)));
    await optimizer.transformModules(transformOpts(edit(2), true));

    expect(transformModules).toHaveBeenCalledTimes(3);
  });

  test('hands out copies: changing a returned module leaves the cached one intact', async () => {
    const { optimizerModule } = createOptimizerModule();
    const optimizer = await cacheTransforms(optimizerModule).createOptimizer({});

    const first = await optimizer.transformModules(transformOpts(core));
    first.modules[0].code = 'changed';
    const second = await optimizer.transformModules(transformOpts(core));

    expect(second.modules[0].code).toBe('out:core');
  });

  test('transforms small inputs every time: an app file skips the cache', async () => {
    const { optimizerModule, transformModules } = createOptimizerModule();
    const optimizer = await cacheTransforms(optimizerModule).createOptimizer({});

    await optimizer.transformModules(transformOpts('export const app = 1;'));
    await optimizer.transformModules(transformOpts('export const app = 1;'));

    expect(transformModules).toHaveBeenCalledTimes(2);
  });

  test('keeps a bounded number of transforms: the least recently used one is dropped', async () => {
    const { optimizerModule, transformModules } = createOptimizerModule();
    const optimizer = await cacheTransforms(optimizerModule, 2).createOptimizer({});

    await optimizer.transformModules(transformOpts(core));
    await optimizer.transformModules(transformOpts(edit(1)));
    await optimizer.transformModules(transformOpts(core));
    await optimizer.transformModules(transformOpts(edit(2)));
    await optimizer.transformModules(transformOpts(core));
    expect(transformModules).toHaveBeenCalledTimes(3);

    await optimizer.transformModules(transformOpts(edit(1)));
    expect(transformModules).toHaveBeenCalledTimes(4);
  });
});
