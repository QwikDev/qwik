const QWIK_LOADER_DEFAULT_MINIFIED: string = (globalThis as any).QWIK_LOADER_DEFAULT_MINIFIED;
const QWIK_LOADER_DEFAULT_DEBUG: string = (globalThis as any).QWIK_LOADER_DEFAULT_DEBUG;

const QWIK_BACKPATCH_EXECUTOR_MINIFIED: string = (globalThis as any)
  .QWIK_BACKPATCH_EXECUTOR_MINIFIED;
const QWIK_BACKPATCH_EXECUTOR_DEBUG: string = (globalThis as any).QWIK_BACKPATCH_EXECUTOR_DEBUG;
const QWIK_OUT_OF_ORDER_EXECUTOR_MINIFIED: string = (globalThis as any)
  .QWIK_OUT_OF_ORDER_EXECUTOR_MINIFIED;
const QWIK_OUT_OF_ORDER_EXECUTOR_DEBUG: string = (globalThis as any)
  .QWIK_OUT_OF_ORDER_EXECUTOR_DEBUG;
const QWIK_ERROR_SWAP_EXECUTOR_MINIFIED: string = (globalThis as any)
  .QWIK_ERROR_SWAP_EXECUTOR_MINIFIED;
const QWIK_ERROR_SWAP_EXECUTOR_DEBUG: string = (globalThis as any).QWIK_ERROR_SWAP_EXECUTOR_DEBUG;

/**
 * Provides the `qwikloader.js` file as a string. Useful for tooling to inline the qwikloader script
 * into HTML.
 *
 * @public
 */
export function getQwikLoaderScript(opts: { debug?: boolean } = {}) {
  return opts.debug ? QWIK_LOADER_DEFAULT_DEBUG : QWIK_LOADER_DEFAULT_MINIFIED;
}

const QWIK_PREFETCH_MINIFIED: string = (globalThis as any).QWIK_PREFETCH_MINIFIED;
const QWIK_PREFETCH_DEBUG: string = (globalThis as any).QWIK_PREFETCH_DEBUG;

/**
 * Provides the `qwik-prefetch-service-worker.js` file as a string. Useful for tooling to inline the
 * qwik-prefetch-service-worker script into HTML.
 *
 * @public
 */
export function getQwikPrefetchWorkerScript(opts: { debug?: boolean } = {}) {
  return opts.debug ? QWIK_PREFETCH_DEBUG : QWIK_PREFETCH_MINIFIED;
}

/**
 * Scope an executor body in an IIFE. The executors are inlined as classic scripts, and `var`
 * declarations hoist past a bare `if` block onto `window`; once minified, two executors can declare
 * the same short name for different constants (e.g. `t` for the out-of-order template selector and
 * for the backpatch data selector), corrupting each other. An IIFE keeps every executor's locals
 * private; `qO`/`qErr` still publish through `globalThis`.
 */
const wrapExecutor = (script: string) => `(function(){${script}\n})();`;

/**
 * Provides the `backpatch-executor.js` executor script as a string.
 *
 * @public
 */
export function getQwikBackpatchExecutorScript(opts: { debug?: boolean } = {}) {
  return wrapExecutor(
    opts.debug ? QWIK_BACKPATCH_EXECUTOR_DEBUG : QWIK_BACKPATCH_EXECUTOR_MINIFIED
  );
}

export function getQwikOutOfOrderExecutorScript(opts: { debug?: boolean } = {}) {
  if (!__EXPERIMENTAL__.pendingBoundary) {
    return '';
  }
  const script = opts.debug
    ? QWIK_OUT_OF_ORDER_EXECUTOR_DEBUG
    : QWIK_OUT_OF_ORDER_EXECUTOR_MINIFIED;
  // OOOS uses classic scripts so qO() can run synchronously in stream order. Wrap the
  // whole executor so multiple streamed containers can include it without redeclaring
  // top-level consts; the first installed executor services every container.
  return `if(!globalThis.qO||globalThis.qO.d!==document){${wrapExecutor(script)}\n}`;
}

export function getQwikErrorSwapExecutorScript(opts: { debug?: boolean } = {}) {
  const script = opts.debug ? QWIK_ERROR_SWAP_EXECUTOR_DEBUG : QWIK_ERROR_SWAP_EXECUTOR_MINIFIED;
  return `if(!globalThis.qErr||globalThis.qErr.d!==document){${wrapExecutor(script)}\n}`;
}
