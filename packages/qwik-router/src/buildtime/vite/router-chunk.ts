import type { QwikVitePlugin } from '@qwik.dev/core/optimizer';
import type { Rolldown } from 'vite';
import { QWIK_ROUTER_CONFIG_ID } from './plugin';

const ROUTER_CHUNK_NAME = 'qwik-router';

const ROUTER_RUNTIME_MODULE =
  /[/\\](?:qwik-router|@qwik\.dev[/\\]router)[/\\]lib[/\\](?:index\.qwik|chunks[/\\][^/\\]+?)\.mjs(?:_\w+\.\w+)?$/;

const LOADED_ON_DEMAND = /_(?:serverQrl|QwikRouterMockProvider|useQwikMockRouter)_/;

export const getRouterChunkName = (moduleId: string): string | null =>
  (moduleId === QWIK_ROUTER_CONFIG_ID || ROUTER_RUNTIME_MODULE.test(moduleId)) &&
  !LOADED_ON_DEMAND.test(moduleId)
    ? ROUTER_CHUNK_NAME
    : null;

export const addRouterChunkGroup = (output: Rolldown.OutputOptions): Rolldown.OutputOptions => {
  const codeSplitting = typeof output.codeSplitting === 'object' ? output.codeSplitting : {};
  return {
    ...output,
    codeSplitting: {
      ...codeSplitting,
      groups: [
        ...(codeSplitting.groups ?? []),
        {
          debugName: ROUTER_CHUNK_NAME,
          name: getRouterChunkName,
          priority: Number.MAX_SAFE_INTEGER,
          minSize: 0,
          minModuleSize: 0,
          minShareCount: 1,
          maxSize: Infinity,
          maxModuleSize: Infinity,
        },
      ],
    },
  };
};

export const registerRouterChunkAsEager = (api: QwikVitePlugin['api']) => {
  if (!api.getOptions().experimental?.noSPA) {
    api.registerEagerModules?.((id) => getRouterChunkName(id) !== null);
  }
};
