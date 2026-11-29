import { isDev } from '@qwik.dev/core/build';
import { isSyncQrl, qTest, qrlToString } from '@qwik.dev/core';
import type { SerializationContext } from '@qwik.dev/core/internal/serializer';
import { escapeHTML, getPreloadOrder, initPreloader } from './qwik-copy';
import { stringifyScriptJson } from './ssr-script-emitter';
import type { PreloaderOptions, ServerQwikManifest } from './types';

const DEFAULT_SSR_PRELOADS = 0;
// The dev server serves modules unbundled, so there is nothing to preload
const isDevServer = isDev && !qTest;

const resolveBundle = (base: string, path: string | null | undefined): string | null => {
  if (path == null) {
    return null;
  }
  const segments: string[] = [];
  const parts = `${base}${path}`.split('/');
  for (let i = 0; i < parts.length; i++) {
    const segment = parts[i];
    if (segment === '..' && segments.length > 0) {
      segments.pop();
    } else {
      segments.push(segment);
    }
  }
  return segments.join('/');
};

const nonceAttr = (nonce: string | undefined) =>
  nonce === undefined ? '' : ` nonce="${escapeHTML(nonce)}"`;

const modulePreload = (href: string, nonce: string | undefined) =>
  `<link rel="modulepreload" href="${escapeHTML(href)}"${nonceAttr(nonce)}>`;

const afterPagePaint = (task: string) =>
  `window.addEventListener('load',f=>{` +
  `f=_=>${task};` +
  `requestAnimationFrame(_=>requestAnimationFrame(_=>{` +
  `typeof requestIdleCallback==='function'?` +
  `requestIdleCallback(f,{timeout:1000}):` +
  `requestAnimationFrame(_=>setTimeout(f))` +
  `}))` +
  `})`;

/** Fetches preloader assets early and starts speculation after page paint. */
export function createPreloaderHead(
  manifest: ServerQwikManifest | undefined,
  base: string,
  options: PreloaderOptions | false | undefined,
  nonce: string | undefined
): string {
  let html = '';
  const preloader = resolveBundle(base, manifest?.preloader);
  const bundleGraph = manifest?.bundleGraphAsset
    ? `${import.meta.env?.BASE_URL || '/'}${manifest.bundleGraphAsset}`
    : undefined;
  if (!isDevServer && preloader && bundleGraph && options !== false) {
    const maxIdlePreloads = options?.maxIdlePreloads;
    // 0 is a valid limit: it turns speculative preloading off
    const idle = maxIdlePreloads != null ? `,{P:${stringifyScriptJson(maxIdlePreloads)}}` : '';
    html +=
      modulePreload(preloader, nonce) +
      `<link rel="preload" href="${escapeHTML(bundleGraph)}" as="fetch" crossorigin="anonymous">` +
      `<script type="module" async crossorigin="anonymous"${nonceAttr(nonce)}>` +
      afterPagePaint(
        `{let b=fetch(${stringifyScriptJson(bundleGraph)});` +
          `import(${stringifyScriptJson(preloader)}).then(({l})=>l(${stringifyScriptJson(base)},b${idle}))}`
      ) +
      `</script>`;
  }
  const core = options === false ? null : resolveBundle(base, manifest?.core);
  return core ? html + modulePreload(core, nonce) : html;
}

/** What the client preloader would fetch first for this hint, without what the head preloads. */
function getEagerBundles(
  referenced: string[],
  manifest: ServerQwikManifest | undefined,
  ssrPreloads: number
): string[] {
  const eager: string[] = [];
  if (!ssrPreloads) {
    return eager;
  }
  initPreloader(manifest?.bundleGraph);
  const ranked = getPreloadOrder(referenced);
  // Without a bundle graph nothing is ranked, so render order decides.
  const candidates = ranked.length ? ranked : referenced;
  for (let i = 0; i < candidates.length && eager.length < ssrPreloads; i++) {
    const bundle = candidates[i];
    if (bundle !== manifest?.preloader && bundle !== manifest?.core) {
      eager.push(bundle);
    }
  }
  return eager;
}

/** Preloads the bundles the page's listeners need once the document has loaded. */
export function createPreloaderTail(
  serializationCtx: SerializationContext,
  manifest: ServerQwikManifest | undefined,
  base: string,
  options: PreloaderOptions | false | undefined,
  nonce: string | undefined
): string {
  if (isDevServer || options === false) {
    return '';
  }
  const bundles = new Set<string>();
  for (const qrl of serializationCtx.$eventQrls$) {
    if (!isSyncQrl(qrl)) {
      bundles.add(qrlToString(serializationCtx, qrl as never, 'chunk'));
    }
  }
  if (bundles.size === 0) {
    return '';
  }
  const referenced = [...bundles];
  const eager = getEagerBundles(referenced, manifest, options?.ssrPreloads ?? DEFAULT_SSR_PRELOADS);
  let script = eager.length
    ? `${stringifyScriptJson(eager)}.map((l,e)=>{e=document.createElement('link');` +
      `e.rel='modulepreload';e.href=${stringifyScriptJson(base)}+l;document.head.appendChild(e)});`
    : '';
  const preloader = resolveBundle(base, manifest?.preloader);
  if (preloader) {
    script += afterPagePaint(
      `import(${stringifyScriptJson(preloader)}).then(({p})=>p(${stringifyScriptJson(referenced)}))`
    );
  }
  return script
    ? `<script type="module" async="true" q:type="preload"${nonceAttr(nonce)}>${script}</script>`
    : '';
}
