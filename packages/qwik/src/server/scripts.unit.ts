import { createDocument } from '../testing/document';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const EXECUTOR_GLOBALS = [
  'QWIK_BACKPATCH_EXECUTOR_MINIFIED',
  'QWIK_BACKPATCH_EXECUTOR_DEBUG',
  'QWIK_OUT_OF_ORDER_EXECUTOR_MINIFIED',
  'QWIK_OUT_OF_ORDER_EXECUTOR_DEBUG',
  'QWIK_ERROR_SWAP_EXECUTOR_MINIFIED',
  'QWIK_ERROR_SWAP_EXECUTOR_DEBUG',
];

describe('inline executor scripts', () => {
  const saved: Record<string, unknown> = {};
  beforeEach(() => {
    vi.resetModules();
    for (const key of EXECUTOR_GLOBALS) {
      saved[key] = (globalThis as any)[key];
    }
  });
  afterEach(() => {
    for (const key of EXECUTOR_GLOBALS) {
      if (saved[key] === undefined) {
        delete (globalThis as any)[key];
      } else {
        (globalThis as any)[key] = saved[key];
      }
    }
    delete (globalThis as any).document;
    delete (globalThis as any).qO;
    delete (globalThis as any).qErr;
    delete (globalThis as any).__bp;
  });

  it('keeps minified var collisions between executors from corrupting each other', async () => {
    // Minified executors each declare the same short `var` name for a
    // different constant. Inlined as classic scripts, a bare `if` block
    // does not scope `var`, so the later executor overwrites the earlier
    // one's constant on `window`.
    (globalThis as any).QWIK_BACKPATCH_EXECUTOR_MINIFIED =
      'var t=\'script[type="qwik/backpatch"]\'; globalThis.__bp = t;';
    (globalThis as any).QWIK_OUT_OF_ORDER_EXECUTOR_MINIFIED =
      "var t='template[q\\\\:r=\"'; globalThis.qO = function (id) { return t + id + '\"]'; }; globalThis.qO.d = document;";
    (globalThis as any).QWIK_ERROR_SWAP_EXECUTOR_MINIFIED =
      "var t='qErr'; globalThis.qErr = function () { return t; }; globalThis.qErr.d = document;";
    (globalThis as any).document = createDocument({ html: '<html></html>' });

    const scripts = await import('./scripts');
    const combined = [
      scripts.getQwikBackpatchExecutorScript(),
      scripts.getQwikOutOfOrderExecutorScript(),
      scripts.getQwikErrorSwapExecutorScript(),
    ].join('\n');

    // Indirect eval runs the scripts in global scope, like inlined
    // classic <script> tags in streamed HTML.
    (0, eval)(combined);

    expect((globalThis as any).__bp).toBe('script[type="qwik/backpatch"]');
    expect((globalThis as any).qO(1)).toBe('template[q\\:r="1"]');
    expect((globalThis as any).qErr()).toBe('qErr');
  });

  it('wraps every executor body in an IIFE', async () => {
    (globalThis as any).QWIK_BACKPATCH_EXECUTOR_MINIFIED = 'var t = 1;';
    (globalThis as any).QWIK_OUT_OF_ORDER_EXECUTOR_MINIFIED = 'var t = 2;';
    (globalThis as any).QWIK_ERROR_SWAP_EXECUTOR_MINIFIED = 'var t = 3;';

    const scripts = await import('./scripts');
    expect(scripts.getQwikBackpatchExecutorScript()).toContain('(function(){var t = 1;');
    expect(scripts.getQwikOutOfOrderExecutorScript()).toContain('(function(){var t = 2;');
    expect(scripts.getQwikErrorSwapExecutorScript()).toContain('(function(){var t = 3;');
  });
});
