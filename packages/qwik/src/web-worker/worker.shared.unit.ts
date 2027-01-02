import { createPlatform, getPlatform, setPlatform } from '../core/shared/platform/platform';
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import {
  createBrowserWorkerPlatform,
  createNodeWorkerPlatform,
  setNodeWorkerPlatform,
  setBrowserWorkerPlatform,
  runWorkerMessage,
  // @ts-expect-error - testing internal API
} from './worker.shared.js';
import { _regSymbol, inlinedQrl } from '@qwik.dev/core';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ComputedSignalImpl } from '../core/reactive-primitives/impl/computed-signal-impl';
import { createQRL } from '../core/shared/qrl/qrl-class';
import { _deserialize } from '@qwik.dev/core/internal';
import { createPlatform as createServerPlatform } from '../server/platform';
import { sanitizeWorkerArgs } from './worker-args';
import { invokeWorker, type WorkerTransport } from './worker-runtime-shared';
import { _serialize } from '@qwik.dev/core/internal/serializer';

describe('worker.shared', () => {
  const originalPlatform = getPlatform();

  afterEach(() => {
    setPlatform(originalPlatform ?? createPlatform());
  });

  it('does not import a request-derived computed signal outside the Node build directory', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'qwik-worker-security-'));
    try {
      const build = join(directory, 'build');
      mkdirSync(build);
      const marker = join(directory, 'imported');
      const outside = pathToFileURL(join(directory, 'outside.mjs')).href;
      writeFileSync(
        new URL(outside),
        `import { writeFileSync } from 'node:fs';
        writeFileSync(${JSON.stringify(marker)}, 'imported');
        export const requestComputedProbe = () => 1;`
      );
      const serverPlatform = createServerPlatform({}, undefined);
      const serverImports = vi.spyOn(serverPlatform, 'importSymbol');
      setPlatform(serverPlatform);
      const signal = new ComputedSignalImpl(
        null!,
        createQRL<() => number>(outside, 'requestComputedProbe', null)
      );
      const requestArgs = await _deserialize<any[]>(await _serialize([signal]));
      await Promise.allSettled(serverImports.mock.results.map(({ value }) => value));
      expect(existsSync(marker)).toBe(false);

      const symbol = 'trustedWorkerSecurityTest';
      _regSymbol(() => 'worker completed', symbol);
      const qrl = inlinedQrl<(...args: any[]) => string>(null, symbol);
      let messageHandler: (data: unknown) => void = () => {};
      let workerImports: MockInstance | undefined;
      const worker: WorkerTransport = {
        onMessage: (handler) => {
          messageHandler = handler;
        },
        offMessage: () => {},
        onError: () => {},
        offError: () => {},
        postMessage(data) {
          setNodeWorkerPlatform(pathToFileURL(build + '/').href);
          workerImports = vi.spyOn(getPlatform(), 'importSymbol');
          void runWorkerMessage(data, messageHandler);
        },
      };
      await expect(invokeWorker(worker, qrl, sanitizeWorkerArgs(requestArgs))).resolves.toBe(
        'worker completed'
      );
      await Promise.allSettled(workerImports!.mock.results.map(({ value }) => value));
      expect(existsSync(marker)).toBe(false);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('rejects Node worker imports that escape the build directory', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'qwik-worker-paths-'));
    try {
      const build = join(directory, 'build');
      mkdirSync(build);
      mkdirSync(join(directory, 'build-other'));
      const outside = join(directory, 'build-other', 'probe.mjs');
      writeFileSync(outside, 'export const pathProbe = () => 1;');
      symlinkSync(outside, join(build, 'linked.mjs'));
      const platform = createNodeWorkerPlatform(pathToFileURL(build + '/').href);
      const chunks = [
        pathToFileURL(outside).href,
        '../build-other/probe.mjs',
        '%2e%2e/build-other/probe.mjs',
        './linked.mjs',
        'data:text/javascript,export const pathProbe = () => 1;',
        'https://example.invalid/probe.mjs',
        'node:fs',
      ];
      for (let i = 0; i < chunks.length; i++) {
        await expect(platform.importSymbol(null, chunks[i], 'pathProbe')).rejects.toThrow();
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('rejects Node worker imports from a network host before touching the path', async () => {
    const platform = createNodeWorkerPlatform(new URL('./', import.meta.url).href);
    const chunks = ['file://example.invalid/share/probe.mjs', '//example.invalid/share/probe.mjs'];
    for (let i = 0; i < chunks.length; i++) {
      await expect(platform.importSymbol(null, chunks[i], 'hostProbe')).rejects.toThrow(
        'Worker imports must reference build files'
      );
    }
  });

  it('imports ordinary Node worker chunks from the build directory', async () => {
    const platform = createNodeWorkerPlatform(new URL('./', import.meta.url).href);
    const imported = await platform.importSymbol(
      null,
      './worker-platform.test.mjs',
      'workerPlatformProbe'
    );
    expect(imported()).toBe('browser-worker-platform');
  });

  it('resolves browser worker imports relative to the worker base url without a container', async () => {
    const platform = createBrowserWorkerPlatform(new URL('./worker.js', import.meta.url).href);

    const imported = await platform.importSymbol(
      null,
      './worker-platform.test.mjs',
      'workerPlatformProbe'
    );

    expect(imported()).toBe('browser-worker-platform');
  });

  it('installs the browser worker platform as a server-style platform', () => {
    setBrowserWorkerPlatform(new URL('./worker.js', import.meta.url).href);

    expect(getPlatform().isServer).toBe(true);
  });

  it('invokes worker QRLs with the provided this context', async () => {
    const symbolName = 'workerThisBindingTest';
    const invokeThis = { prefix: 'Hello ' };
    const qrl = inlinedQrl<(...args: unknown[]) => unknown>(null, symbolName);
    const serializedArgs = await _serialize([qrl, 'World']);

    setBrowserWorkerPlatform(new URL('./worker.js', import.meta.url).href);
    _regSymbol(function (this: { prefix: string }, value: string) {
      return this.prefix + value;
    }, symbolName);

    const postMessage = vi.fn();
    await runWorkerMessage([7, serializedArgs], postMessage, invokeThis);

    expect(postMessage).toHaveBeenCalledWith([7, true, 'Hello World']);
  });
});
