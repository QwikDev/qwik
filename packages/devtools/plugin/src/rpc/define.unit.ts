import * as v from 'valibot';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { getServerRpcRequestContext, type ServerFunctions } from '@qwik.dev/devtools/kit';
import { isPackageManagementRpcAllowed } from './security';
import { toRpcDefinitions } from './define';

const EXPECTED_NAMES = [
  'qwik:get-assets',
  'qwik:get-components',
  'qwik:get-routes',
  'qwik:get-qwik-packages',
  'qwik:get-dependencies',
  'qwik:get-dependencies-status',
  'qwik:refresh-dependencies',
  'qwik:search-packages',
  'qwik:install-package',
  'qwik:update-package',
  'qwik:get-build-analysis-status',
  'qwik:run-build-analysis',
  'qwik:get-modules',
  'qwik:parse-code',
];

type Definition = ReturnType<typeof toRpcDefinitions>[number];

const asFunctions = (fns: Record<string, unknown>) => () => fns as unknown as ServerFunctions;
const byName = (defs: Definition[], name: string) => defs.find((def) => def.name === name)!;
const peerCtx = (remoteAddress: string) =>
  ({ rpc: { getCurrentRpcSession: () => ({ meta: { peer: { remoteAddress } } }) } }) as any;
const validates = (def: Definition, args: unknown[]) =>
  v.safeParse(v.tuple([...(def.args as v.GenericSchema[])]), args).success;
const handlerOf = async (def: Definition, ctx: unknown = peerCtx('127.0.0.1')) =>
  (await def.setup!(ctx as never)).handler as (...args: unknown[]) => unknown;

describe('rpc definitions', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test('registers every server method: names match the 14 methods that have callers (A1)', () => {
    const names = toRpcDefinitions(asFunctions({})).map((def) => def.name);

    expect(names.sort()).toEqual([...EXPECTED_NAMES].sort());
  });

  test('marks mutations as actions: install-package, update-package, run-build-analysis and refresh-dependencies (A6)', () => {
    const defs = toRpcDefinitions(asFunctions({}));

    for (const name of [
      'qwik:install-package',
      'qwik:update-package',
      'qwik:run-build-analysis',
      'qwik:refresh-dependencies',
    ]) {
      expect(byName(defs, name).type).toBe('action');
    }
    expect(byName(defs, 'qwik:get-routes').type).toBe('query');
  });

  test('never caches a method forever: no definition has type static (A6)', () => {
    expect(toRpcDefinitions(asFunctions({})).some((def) => (def.type as string) === 'static')).toBe(
      false
    );
  });

  describe('arguments', () => {
    const defs = toRpcDefinitions(asFunctions({}));

    test('rejects a package type that is not a dependency kind: install-package with peerDependencies', () => {
      const install = byName(defs, 'qwik:install-package');

      expect(validates(install, ['foo', 'devDependencies'])).toBe(true);
      expect(validates(install, ['foo', 'peerDependencies'])).toBe(false);
    });

    test('rejects an empty package name: update-package with ""', () => {
      const update = byName(defs, 'qwik:update-package');

      expect(validates(update, ['foo'])).toBe(true);
      expect(validates(update, [''])).toBe(false);
    });

    test('rejects a non-string search query: search-packages with 42', () => {
      expect(validates(byName(defs, 'qwik:search-packages'), [42])).toBe(false);
    });

    test('accepts one or many path ids: get-modules with a string or a string array', () => {
      const modules = byName(defs, 'qwik:get-modules');

      expect(validates(modules, ['/src/a.ts'])).toBe(true);
      expect(validates(modules, [['/src/a.ts', '/src/b.ts']])).toBe(true);
      expect(validates(modules, [{}])).toBe(false);
    });
  });

  describe('local-only guard', () => {
    const guarded = (fns: Record<string, unknown> = {}) =>
      byName(
        toRpcDefinitions(
          asFunctions({
            installPackage: () =>
              isPackageManagementRpcAllowed(getServerRpcRequestContext()?.client),
            ...fns,
          })
        ),
        'qwik:install-package'
      );

    test('lets a loopback session pass: install-package from 127.0.0.1 is allowed (A2)', async () => {
      vi.stubEnv('QWIK_DEVTOOLS_ALLOW_REMOTE_PACKAGE_MANAGEMENT', '');

      const handler = await handlerOf(guarded(), peerCtx('127.0.0.1'));

      expect(await handler('foo', 'devDependencies')).toBe(true);
    });

    test('refuses a remote session: install-package from 192.168.1.5 is denied (A2)', async () => {
      vi.stubEnv('QWIK_DEVTOOLS_ALLOW_REMOTE_PACKAGE_MANAGEMENT', '');

      const handler = await handlerOf(guarded(), peerCtx('192.168.1.5'));

      expect(await handler('foo', 'devDependencies')).toBe(false);
    });

    test('refuses a call that has no session: install-package without a peer is denied (A2)', async () => {
      vi.stubEnv('QWIK_DEVTOOLS_ALLOW_REMOTE_PACKAGE_MANAGEMENT', '');
      const noSession = { rpc: { getCurrentRpcSession: () => undefined } };

      const handler = await handlerOf(guarded(), noSession);

      expect(await handler('foo', 'devDependencies')).toBe(false);
    });

    test('clears the caller after the call: the request context is empty once the handler returns (A2)', async () => {
      const handler = await handlerOf(guarded(), peerCtx('127.0.0.1'));

      await handler('foo', 'devDependencies');

      expect(getServerRpcRequestContext()).toBeUndefined();
    });
  });

  test('resolves handlers lazily: defining and setting up before the server exists does not throw (A5)', async () => {
    const server: { fns?: ServerFunctions } = {};
    const defs = toRpcDefinitions(() => {
      if (!server.fns) {
        throw new Error('server context is not ready');
      }
      return server.fns;
    });

    const handler = await handlerOf(byName(defs, 'qwik:search-packages'));
    server.fns = {
      searchPackages: async (query: string) => ({ query }),
    } as unknown as ServerFunctions;

    expect(await handler('react')).toEqual({ query: 'react' });
  });

  test('returns module results unchanged: a source map and a Map come back as the same objects (A4)', async () => {
    const result = [{ pathId: '/a.ts', modules: { map: { mappings: 'AAAA' }, seen: new Map() } }];
    const defs = toRpcDefinitions(asFunctions({ getModulesByPathIds: async () => result }));

    const handler = await handlerOf(byName(defs, 'qwik:get-modules'));

    expect(await handler('/a.ts')).toBe(result);
    expect(defs.every((def) => def.jsonSerializable !== true)).toBe(true);
  });
});
