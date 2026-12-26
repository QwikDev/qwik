import vm from 'node:vm';
import { parseSync } from 'oxc-parser';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createDocument } from './testing/document';

const { rawDistScripts } = await vi.hoisted(async () => {
  const { readFileSync } = await import('node:fs');
  const { dirname, resolve } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const dir = dirname(fileURLToPath(import.meta.url));
  const read = (file: string) => readFileSync(resolve(dir, '../dist', file), 'utf-8');
  // Mirror getLoaderJsonString in scripts/submodule-qwikloader.ts.
  const clean = (content: string) => {
    const cleaned = content.trim().replace(/\n?\/\*\s*@vite[^*]+\*\/\n?/g, '');
    return cleaned.endsWith(';') ? cleaned.slice(0, -1) : cleaned;
  };
  const files = {
    backpatchMin: read('backpatch-executor.js'),
    backpatchDebug: read('backpatch-executor.debug.js'),
    ooosMin: read('out-of-order-executor.js'),
    ooosDebug: read('out-of-order-executor.debug.js'),
    errorSwapMin: read('error-swap-executor.js'),
    errorSwapDebug: read('error-swap-executor.debug.js'),
  };
  vi.stubGlobal('QWIK_BACKPATCH_EXECUTOR_MINIFIED', clean(files.backpatchMin));
  vi.stubGlobal('QWIK_BACKPATCH_EXECUTOR_DEBUG', clean(files.backpatchDebug));
  vi.stubGlobal('QWIK_OUT_OF_ORDER_EXECUTOR_MINIFIED', clean(files.ooosMin));
  vi.stubGlobal('QWIK_OUT_OF_ORDER_EXECUTOR_DEBUG', clean(files.ooosDebug));
  vi.stubGlobal('QWIK_ERROR_SWAP_EXECUTOR_MINIFIED', clean(files.errorSwapMin));
  vi.stubGlobal('QWIK_ERROR_SWAP_EXECUTOR_DEBUG', clean(files.errorSwapDebug));
  return { rawDistScripts: files };
});

import {
  getQwikBackpatchExecutorScript,
  getQwikErrorSwapExecutorScript,
  getQwikOutOfOrderExecutorScript,
} from './server/scripts';

afterAll(() => {
  vi.unstubAllGlobals();
});

const FIXTURE_HTML = `<div q:container="paused" :="">
  <div :="" id="target">backpatch target</div>
  <div id="pending-fb" style="display:contents"><p>Loading...</p></div>
  <div id="pending-reveal" style="display:none" q:rp="1"><template q:r="1"></template></div>
  <div id="err-content" q:cc="2" style="display:contents"><p id="dead" q-d:click="c#h">partial</p></div>
  <div id="err-fb" q:cf="2" style="display:none"><p>error fallback</p></div>
  <script type="qwik/backpatch">[1,"class","patched"]</script>
  <script id="bp-exec"></script>
  <template q:r="1"><p id="loaded">loaded</p></template>
</div>`;

function createBrowserContext(html = FIXTURE_HTML) {
  const document = createDocument({ html });
  const initialKeys = new Set(['document', 'NodeFilter', 'globalThis', 't', 'e', 'n']);
  const ctx: Record<string, any> = vm.createContext({
    document,
    NodeFilter: { SHOW_ELEMENT: 1 },
    t: 'user-t',
    e: 'user-e',
    n: 'user-n',
  });
  ctx.globalThis = ctx;

  const setCurrentScript = (el: Element | null) => {
    Object.defineProperty(document, 'currentScript', {
      value: el,
      configurable: true,
    });
  };

  const addedGlobals = () =>
    Object.getOwnPropertyNames(ctx)
      .filter((key) => !initialKeys.has(key))
      .sort();

  return { document, ctx, setCurrentScript, addedGlobals };
}

const displayOf = (el: Element | null) => (el as HTMLElement | null)?.style?.display;

describe.each([
  { mode: 'minified', debug: false },
  { mode: 'debug', debug: true },
])('inline executor scripts ($mode)', ({ debug }) => {
  it('do not leak variables to window or overwrite existing globals', () => {
    const { document, ctx, setCurrentScript, addedGlobals } = createBrowserContext();

    vm.runInContext(getQwikOutOfOrderExecutorScript({ debug }), ctx);
    setCurrentScript(document.querySelector('#bp-exec'));
    vm.runInContext(getQwikBackpatchExecutorScript({ debug }), ctx);
    setCurrentScript(null);
    vm.runInContext(getQwikErrorSwapExecutorScript({ debug }), ctx);

    expect(ctx.t).toBe('user-t');
    expect(ctx.e).toBe('user-e');
    expect(ctx.n).toBe('user-n');
    expect(addedGlobals()).toEqual(['qErr', 'qO']);
  });

  it('backpatch does not break out-of-order Pending reveal in the same window', () => {
    const { document, ctx, setCurrentScript } = createBrowserContext();

    vm.runInContext(getQwikOutOfOrderExecutorScript({ debug }), ctx);
    setCurrentScript(document.querySelector('#bp-exec'));
    vm.runInContext(getQwikBackpatchExecutorScript({ debug }), ctx);
    setCurrentScript(null);
    vm.runInContext('qO(1)', ctx);

    expect(document.querySelector('#target')?.getAttribute('class')).toBe('patched');
    expect(document.querySelector('#pending-reveal #loaded')?.textContent).toBe('loaded');
    expect(displayOf(document.querySelector('#pending-reveal'))).toBe('contents');
    expect(displayOf(document.querySelector('#pending-fb'))).toBe('none');
  });

  it.each(['ooos-first', 'error-swap-first'] as const)(
    'backpatch, out-of-order reveal, and error swap work together (%s)',
    (order) => {
      const { document, ctx, setCurrentScript } = createBrowserContext();
      const ooos = getQwikOutOfOrderExecutorScript({ debug });
      const backpatch = getQwikBackpatchExecutorScript({ debug });
      const errorSwap = getQwikErrorSwapExecutorScript({ debug });

      if (order === 'ooos-first') {
        vm.runInContext(ooos, ctx);
        setCurrentScript(document.querySelector('#bp-exec'));
        vm.runInContext(backpatch, ctx);
        setCurrentScript(null);
        vm.runInContext(errorSwap, ctx);
        vm.runInContext('qO(1)', ctx);
        vm.runInContext('qErr(2)', ctx);
      } else {
        vm.runInContext(errorSwap, ctx);
        setCurrentScript(document.querySelector('#bp-exec'));
        vm.runInContext(backpatch, ctx);
        setCurrentScript(null);
        vm.runInContext(ooos, ctx);
        vm.runInContext('qErr(2)', ctx);
        vm.runInContext('qO(1)', ctx);
      }

      expect(document.querySelector('#target')?.getAttribute('class')).toBe('patched');
      expect(document.querySelector('#pending-reveal #loaded')?.textContent).toBe('loaded');
      expect(displayOf(document.querySelector('#pending-reveal'))).toBe('contents');
      expect(displayOf(document.querySelector('#pending-fb'))).toBe('none');
      expect(displayOf(document.querySelector('#err-content'))).toBe('none');
      expect(displayOf(document.querySelector('#err-fb'))).toBe('contents');
      expect(document.querySelector('#dead')?.hasAttribute('q-d:click')).toBe(false);
    }
  );

  it('re-running out-of-order and error-swap scripts on the same document keeps existing executors', () => {
    const { document, ctx } = createBrowserContext();

    vm.runInContext(getQwikOutOfOrderExecutorScript({ debug }), ctx);
    vm.runInContext(getQwikErrorSwapExecutorScript({ debug }), ctx);
    expect(typeof ctx.qO).toBe('function');
    expect(ctx.qO.d).toBe(document);
    expect(typeof ctx.qErr).toBe('function');
    expect(ctx.qErr.d).toBe(document);
    const firstQO = ctx.qO;
    const firstQErr = ctx.qErr;

    vm.runInContext(getQwikOutOfOrderExecutorScript({ debug }), ctx);
    vm.runInContext(getQwikErrorSwapExecutorScript({ debug }), ctx);

    expect(ctx.qO).toBe(firstQO);
    expect(ctx.qErr).toBe(firstQErr);
  });

  it('re-running out-of-order and error-swap scripts on a second document reinstalls executors', () => {
    const { document, ctx } = createBrowserContext();

    vm.runInContext(getQwikOutOfOrderExecutorScript({ debug }), ctx);
    vm.runInContext(getQwikErrorSwapExecutorScript({ debug }), ctx);
    expect(typeof ctx.qO).toBe('function');
    expect(ctx.qO.d).toBe(document);
    expect(typeof ctx.qErr).toBe('function');
    expect(ctx.qErr.d).toBe(document);
    const firstQO = ctx.qO;
    const firstQErr = ctx.qErr;

    const secondDoc = createDocument({ html: FIXTURE_HTML });
    ctx.document = secondDoc;
    vm.runInContext(getQwikOutOfOrderExecutorScript({ debug }), ctx);
    vm.runInContext(getQwikErrorSwapExecutorScript({ debug }), ctx);

    expect(typeof ctx.qO).toBe('function');
    expect(ctx.qO).not.toBe(firstQO);
    expect(ctx.qO.d).toBe(secondDoc);
    expect(typeof ctx.qErr).toBe('function');
    expect(ctx.qErr).not.toBe(firstQErr);
    expect(ctx.qErr.d).toBe(secondDoc);

    vm.runInContext('qO(1)\nqErr(2)', ctx);
    expect(secondDoc.querySelector('#pending-reveal #loaded')?.textContent).toBe('loaded');
    expect(displayOf(secondDoc.querySelector('#pending-reveal'))).toBe('contents');
    expect(displayOf(secondDoc.querySelector('#err-fb'))).toBe('contents');
    expect(document.querySelector('#pending-reveal #loaded')).toBeFalsy();
    expect(displayOf(document.querySelector('#pending-reveal'))).toBe('none');
    expect(displayOf(document.querySelector('#err-fb'))).toBe('none');
  });

  it('raw dist executor files have no top-level declarations and stay isolated when concatenated', () => {
    const { document, ctx, setCurrentScript, addedGlobals } = createBrowserContext();
    const entries: Array<[string, string]> = debug
      ? [
          ['out-of-order-executor.debug.js', rawDistScripts.ooosDebug],
          ['backpatch-executor.debug.js', rawDistScripts.backpatchDebug],
          ['error-swap-executor.debug.js', rawDistScripts.errorSwapDebug],
        ]
      : [
          ['out-of-order-executor.js', rawDistScripts.ooosMin],
          ['backpatch-executor.js', rawDistScripts.backpatchMin],
          ['error-swap-executor.js', rawDistScripts.errorSwapMin],
        ];

    for (let i = 0; i < entries.length; i++) {
      const [file, code] = entries[i];
      const parsed = parseSync(file, code, { sourceType: 'script' });
      expect(parsed.errors).toEqual([]);
      expect(parsed.program.body.map((stmt) => stmt.type)).toEqual(['ExpressionStatement']);
    }

    const combined = entries.map(([, code]) => code).join('\n');
    setCurrentScript(document.querySelector('#bp-exec'));
    // Running twice in one scope also catches any top-level let/const/class declarations.
    vm.runInContext(combined, ctx);
    vm.runInContext(combined, ctx);
    setCurrentScript(null);
    vm.runInContext('qO(1)\nqErr(2)', ctx);

    expect(ctx.t).toBe('user-t');
    expect(ctx.e).toBe('user-e');
    expect(ctx.n).toBe('user-n');
    expect(addedGlobals()).toEqual(['qErr', 'qO']);
    expect(document.querySelector('#target')?.getAttribute('class')).toBe('patched');
    expect(document.querySelector('#pending-reveal #loaded')?.textContent).toBe('loaded');
    expect(displayOf(document.querySelector('#err-fb'))).toBe('contents');
  });
});
