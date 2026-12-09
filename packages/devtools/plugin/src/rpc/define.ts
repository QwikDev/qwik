import * as v from 'valibot';
import type { defineRpcFunction, ViteDevToolsNodeContext } from '@vitejs/devtools-kit';
import { runWithServerRpcRequestContext, type ServerFunctions } from '@qwik.dev/devtools/kit';

type RpcMethod = Exclude<keyof ServerFunctions, 'healthCheck'>;

// Same identity helper as the one from `@vitejs/devtools-kit`, which would bundle its runtime here.
const define: typeof defineRpcFunction = (definition) => definition;

const text = v.string();
const packageName = v.pipe(v.string(), v.minLength(1));
const dependencyType = v.picklist(['dependencies', 'devDependencies']);

// `type` decides client caching: anything that changes the project or its caches is an action.
const methods: Record<
  RpcMethod,
  { name: string; type: 'query' | 'action'; args: readonly v.GenericSchema[] }
> = {
  getAssetsFromPublicDir: { name: 'get-assets', type: 'query', args: [] },
  getComponents: { name: 'get-components', type: 'query', args: [] },
  getRoutes: { name: 'get-routes', type: 'query', args: [] },
  getQwikPackages: { name: 'get-qwik-packages', type: 'query', args: [] },
  getAllDependencies: { name: 'get-dependencies', type: 'query', args: [] },
  getDependenciesStatus: { name: 'get-dependencies-status', type: 'query', args: [] },
  refreshDependencies: { name: 'refresh-dependencies', type: 'action', args: [] },
  searchPackages: { name: 'search-packages', type: 'query', args: [text] },
  installPackage: { name: 'install-package', type: 'action', args: [packageName, dependencyType] },
  updatePackage: { name: 'update-package', type: 'action', args: [packageName] },
  getBuildAnalysisStatus: { name: 'get-build-analysis-status', type: 'query', args: [] },
  buildBuildAnalysisReport: { name: 'run-build-analysis', type: 'action', args: [] },
  getModulesByPathIds: {
    name: 'get-modules',
    type: 'query',
    args: [v.union([text, v.array(text)])],
  },
  parseQwikCode: { name: 'parse-code', type: 'query', args: [text] },
};

/**
 * Exposes the server functions as Vite DevTools RPC definitions. `getFunctions` is lazy because the
 * DevTools host can run `setup` before the dev server has built them.
 */
export function toRpcDefinitions(getFunctions: () => ServerFunctions) {
  return (Object.keys(methods) as RpcMethod[]).map((method) => {
    const { name, type, args } = methods[method];
    return define({
      name: `qwik:${name}`,
      type,
      args,
      setup: (ctx: ViteDevToolsNodeContext) => ({
        // The local-only guards read the caller from the request context, so hand them this session.
        handler: (...callArgs: unknown[]) =>
          runWithServerRpcRequestContext(
            { client: { socket: ctx.rpc.getCurrentRpcSession()?.meta.peer } },
            () => (getFunctions()[method] as (...values: unknown[]) => unknown)(...callArgs)
          ),
      }),
    } as never) as unknown as RpcDefinition;
  });
}

export interface RpcDefinition {
  name: string;
  type: 'query' | 'action';
  args: readonly v.GenericSchema[];
  jsonSerializable?: boolean;
  setup: (ctx: ViteDevToolsNodeContext) => { handler: (...args: unknown[]) => unknown };
}
