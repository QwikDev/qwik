import type { TransformOutput } from '@qwik.dev/optimizer';

type OptimizerModule = typeof import('@qwik.dev/optimizer');

const MIN_CACHED_LENGTH = 50_000;

/**
 * Every build transforms core again, which takes seconds, so reuse transforms of unchanged input.
 * The optimizer's output depends only on its options, which include the code.
 */
export const cacheTransforms = (optimizerModule: OptimizerModule, maxSize = 8): OptimizerModule => {
  const cache = new Map<string, TransformOutput>();
  return {
    ...optimizerModule,
    createOptimizer: async (...args) => {
      const optimizer = await optimizerModule.createOptimizer(...args);
      const transformModules = optimizer.transformModules.bind(optimizer);
      optimizer.transformModules = async (opts) => {
        // App files transform in milliseconds; caching them would crowd out core.
        if (opts.input.every((input) => input.code.length < MIN_CACHED_LENGTH)) {
          return transformModules(opts);
        }
        const key = JSON.stringify(opts);
        let output = cache.get(key);
        if (output) {
          cache.delete(key);
        } else {
          output = await transformModules(opts);
          if (cache.size >= maxSize) {
            cache.delete(cache.keys().next().value!);
          }
        }
        cache.set(key, output);
        // The plugin may change the modules it gets.
        return structuredClone(output);
      };
      return optimizer;
    },
  };
};
