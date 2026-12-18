import { getPlatform } from '@qwik.dev/core';
import {
  BASE_GRAPH_SLICE_FILE,
  getGraphSliceFileName,
  getPreloadOrder,
  getReachableNames,
  indexBundleGraph,
  initPreloader,
  qTest,
  serializeGraphPart,
} from './qwik-copy';
import type { QRLInternal, SSRContainer } from './qwik-types';
import type { PreloaderOptions, RenderOptions, RenderToStreamOptions } from './types';

const simplifyPath = (base: string, path: string | null | undefined) => {
  if (path == null) {
    return null;
  }
  const segments = `${base}${path}`.split('/');
  const simplified = [];
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    if (segment === '..' && simplified.length > 0) {
      simplified.pop();
    } else {
      simplified.push(segment);
    }
  }
  return simplified.join('/');
};

// Built bundles live under the build base even when DEV is set, e.g. a NODE_ENV=development build.
// The Vite dev server has no built manifest, so it never preloads bundles from here.
const getBase = (container: SSRContainer) => container.$buildBase$!;

/** A JS literal for an inline script: `</script>` in a value would end the script element. */
const toScriptLiteral = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003C');

const lowPriorityModulePreload = (href: string, nonce?: string) => {
  const attrs: Record<string, string> = { rel: 'modulepreload', href, fetchpriority: 'low' };
  if (nonce) {
    attrs['nonce'] = nonce;
  }
  return attrs;
};

const afterPagePaint = (task: string) =>
  `window.addEventListener('load',f=>{` +
  `f=_=>${task};` +
  `requestAnimationFrame(_=>requestAnimationFrame(_=>{` +
  `typeof requestIdleCallback==='function'?` +
  `requestIdleCallback(f,{timeout:1000}):` +
  `requestAnimationFrame(_=>setTimeout(f))` +
  `}))` +
  `})`;

const graphNamesByBundleGraph = new WeakMap<(string | number)[], Set<string | number>>();

const getGraphNames = (bundleGraph: (string | number)[]) => {
  let graphNames = graphNamesByBundleGraph.get(bundleGraph);
  if (!graphNames) {
    graphNamesByBundleGraph.set(bundleGraph, (graphNames = new Set(bundleGraph)));
  }
  return graphNames;
};

/** The slice folder, and the slice URLs of the keys the build made a slice for. */
const getSliceUrls = (container: SSRContainer, graphKeys: string[]) => {
  const { bundleGraph, bundleGraphSlices } = container.resolvedManifest?.manifest ?? {};
  if (!bundleGraphSlices || !bundleGraph) {
    return undefined;
  }
  const folder = (import.meta.env?.BASE_URL || '/') + bundleGraphSlices.folder;
  const graphNames = getGraphNames(bundleGraph);
  const urls: string[] = [];
  for (let i = 0; i < graphKeys.length; i++) {
    // A layout or route that made no bundle of its own has no slice
    if (graphNames.has(graphKeys[i])) {
      urls.push(folder + getGraphSliceFileName(graphKeys[i]));
    }
  }
  return { folder, urls };
};

const getPageGraphKeys = (container: SSRContainer) =>
  container.$serverData$?.preloadGraph as string[] | undefined;

/** The graph files a page loads: its slices when the build split the graph, else the graph. */
const getGraphFiles = (container: SSRContainer) => {
  const pageGraphKeys = getPageGraphKeys(container);
  const slices = pageGraphKeys && getSliceUrls(container, pageGraphKeys);
  if (slices) {
    return {
      urls: [slices.folder + BASE_GRAPH_SLICE_FILE, ...slices.urls],
      sliceFolder: slices.folder,
    };
  }
  const bundleGraphAsset = container.resolvedManifest?.manifest.bundleGraphAsset;
  return bundleGraphAsset
    ? { urls: [(import.meta.env?.BASE_URL || '/') + bundleGraphAsset] }
    : undefined;
};

type BundleGraph = (string | number)[];

/** What the server works out once per build to inline the graph of the routes a page links. */
const linkedGraphsByBundleGraph = new WeakMap<
  BundleGraph,
  {
    entries: ReturnType<typeof indexBundleGraph>;
    baseNames: Set<string>;
    ownNamesByKey: Map<string, Set<string>>;
    graphByKeys: Map<string, string | undefined>;
  }
>();

const getLinkedGraphs = (bundleGraph: BundleGraph, baseRoots: string[]) => {
  let linkedGraphs = linkedGraphsByBundleGraph.get(bundleGraph);
  if (!linkedGraphs) {
    const entries = indexBundleGraph(bundleGraph);
    linkedGraphs = {
      entries,
      baseNames: getReachableNames(bundleGraph, entries, baseRoots),
      ownNamesByKey: new Map(),
      graphByKeys: new Map(),
    };
    linkedGraphsByBundleGraph.set(bundleGraph, linkedGraphs);
  }
  return linkedGraphs;
};

/**
 * The graph of the routes a page links, as JSON: what their slices hold beyond the base slice and
 * the page's own slices, or undefined when that is nothing.
 */
const getLinkedGraph = (
  bundleGraph: BundleGraph,
  baseRoots: string[],
  pageKeys: string[],
  linkedKeys: string[]
) => {
  const { entries, baseNames, ownNamesByKey, graphByKeys } = getLinkedGraphs(
    bundleGraph,
    baseRoots
  );
  const cacheKey = pageKeys.join(' ') + '|' + linkedKeys.sort().join(' ');
  if (graphByKeys.has(cacheKey)) {
    return graphByKeys.get(cacheKey);
  }
  const getOwnNames = (key: string) => {
    let ownNames = ownNamesByKey.get(key);
    if (!ownNames) {
      ownNames = getReachableNames(bundleGraph, entries, [key]);
      for (const name of baseNames) {
        ownNames.delete(name);
      }
      ownNamesByKey.set(key, ownNames);
    }
    return ownNames;
  };
  const loadedNames = new Set(baseNames);
  for (let i = 0; i < pageKeys.length; i++) {
    for (const name of getOwnNames(pageKeys[i])) {
      loadedNames.add(name);
    }
  }
  const linkedNames = new Set<string>();
  for (let i = 0; i < linkedKeys.length; i++) {
    for (const name of getOwnNames(linkedKeys[i])) {
      if (!loadedNames.has(name)) {
        linkedNames.add(name);
      }
    }
  }
  const linkedGraph = linkedNames.size
    ? toScriptLiteral(serializeGraphPart(bundleGraph, entries, linkedNames, loadedNames))
    : undefined;
  graphByKeys.set(cacheKey, linkedGraph);
  return linkedGraph;
};

/** Inlines the graph of the routes the page links, so a click needs no slice request. */
const writeLinkedGraph = (container: SSRContainer, nonce?: string) => {
  const { bundleGraph, bundleGraphSlices } = container.resolvedManifest?.manifest ?? {};
  const linkedKeys = container.$serverData$?.preloadLinkedGraph as Set<string> | undefined;
  const pageKeys = getPageGraphKeys(container);
  if (!bundleGraph || !bundleGraphSlices || !linkedKeys?.size || !pageKeys) {
    return;
  }
  const linkedGraph = getLinkedGraph(
    bundleGraph,
    bundleGraphSlices.baseRoots,
    pageKeys,
    Array.from(linkedKeys)
  );
  if (linkedGraph) {
    container.writeScript(nonce ? { nonce } : {}, `window.qPreloadGraph=${linkedGraph}`);
  }
};

export const preloaderPre = (
  container: SSRContainer,
  options: RenderToStreamOptions['preloader'],
  nonce?: string
) => {
  const { resolvedManifest } = container;
  const base = getBase(container);
  const preloaderBundle = simplifyPath(base, resolvedManifest?.manifest?.preloader);
  const graphFiles = getGraphFiles(container);
  if (!(import.meta.env?.DEV && !qTest) && preloaderBundle && graphFiles && options !== false) {
    const bundleGraph = container.resolvedManifest?.manifest.bundleGraph;
    initPreloader(bundleGraph);

    const { maxIdlePreloads } = normalizePreLoaderOptions(
      typeof options === 'boolean' ? undefined : options
    );

    // Fetch early so the deferred start does not pay a request chain
    container.openElement(
      'link',
      null,
      lowPriorityModulePreload(preloaderBundle, nonce),
      null,
      null,
      null
    );
    container.closeElement();
    for (let i = 0; i < graphFiles.urls.length; i++) {
      container.openElement(
        'link',
        null,
        {
          rel: 'preload',
          href: graphFiles.urls[i],
          as: 'fetch',
          crossorigin: 'anonymous',
          fetchpriority: 'low',
        },
        null,
        null,
        null
      );
      container.closeElement();
    }
    const manifest = resolvedManifest!.manifest;
    let linked = bundleGraph ? eagerLinksByBundleGraph.get(bundleGraph) : [];
    if (!linked) {
      linked = [];
      const eagerBundles = [manifest.core, ...(manifest.eagerBundles ?? [])];
      for (let i = 0; i < eagerBundles.length; i++) {
        const eagerBundle = eagerBundles[i];
        // Skip names the bundle graph doesn't know: they may not be files
        if (!eagerBundle || !bundleGraph!.includes(eagerBundle)) {
          continue;
        }
        const closure = getStaticClosure(bundleGraph, eagerBundle);
        for (let j = 0; j < closure.length; j++) {
          const bundle = closure[j];
          if (bundle !== manifest.preloader && !linked.includes(bundle)) {
            linked.push(bundle);
          }
        }
      }
      eagerLinksByBundleGraph.set(bundleGraph!, linked);
    }
    for (let i = 0; i < linked.length; i++) {
      container.openElement(
        'link',
        null,
        lowPriorityModulePreload(base + linked[i], nonce),
        null,
        null,
        null
      );
      container.closeElement();
    }
    eagerBundlesLinked.set(container, linked);

    const { urls, sliceFolder } = graphFiles;
    // A failure resets b so load fetches again; the slices that arrived still load
    const fetchGraph = sliceFolder
      ? `b||(b=Promise.all(${toScriptLiteral(urls)}.map(u=>fetch(u).then(r=>r.ok&&r,_=>0)).concat(window.qPreloadGraph?[window.qPreloadGraph]:[]))).then(r=>r.every(Boolean)||(b=0))`
      : `b||(b=fetch(${toScriptLiteral(urls[0])})).then(r=>r.ok||(b=0),_=>b=0)`;
    const sliceOption = sliceFolder ? `,S:${toScriptLiteral(sliceFolder)}` : '';
    const script =
      `{let b,o={P:0${sliceOption}},s=window.qPreloadStart=_=>(` +
      `${fetchGraph},` +
      `import(${toScriptLiteral(preloaderBundle)})` +
      `).then(({l})=>l(${toScriptLiteral(base)},b,o));` +
      afterPagePaint(`{o={P:${maxIdlePreloads}${sliceOption}};s()}`) +
      `}`;
    container.writeScript(nonce ? { nonce } : {}, script);
  }
};

const QRL_IMPORTS_MARKER = -1;

/** We only use modulepreload links because they behave best. */
const createLinksScript = (base: string, links: string[]) =>
  `${toScriptLiteral(links)}.map((l,e)=>{` +
  `e=document.createElement('link');` +
  `e.rel='modulepreload';` +
  `e.href=${toScriptLiteral(base)}+l;` +
  `e.fetchPriority='low';` +
  `document.head.appendChild(e)` +
  `});`;

/**
 * A bundle and everything it imports statically, imports first. After a bundle's name and its kind
 * marker, the graph lists its direct static imports up to the QRL imports marker, without those
 * reachable through another.
 */
const getStaticClosure = (bundleGraph: (string | number)[] | undefined, bundle: string) => {
  const closure: string[] = [];
  // Marked before visiting imports, since the graph keeps static import cycles
  const seen = new Set<string>();
  const visit = (name: string) => {
    if (seen.has(name)) {
      return;
    }
    seen.add(name);
    const nameIdx = bundleGraph?.indexOf(name) ?? -1;
    const hasKindMarker =
      nameIdx >= 0 && (bundleGraph![nameIdx + 1] as number) < QRL_IMPORTS_MARKER;
    for (
      let i = nameIdx + (hasKindMarker ? 2 : 1);
      nameIdx >= 0 && typeof bundleGraph![i] === 'number';
      i++
    ) {
      const depIdx = bundleGraph![i] as number;
      if (depIdx < 0) {
        break;
      }
      visit(bundleGraph![depIdx] as string);
    }
    closure.push(name);
  };
  visit(bundle);
  return closure;
};

const eagerBundlesLinked = new WeakMap<SSRContainer, string[]>();

const eagerLinksByBundleGraph = new WeakMap<(string | number)[], string[]>();

export const includePreloader = (
  container: SSRContainer,
  options: PreloaderOptions | boolean | undefined,
  referencedBundles: string[],
  nonce?: string
) => {
  const linkedEarly = eagerBundlesLinked.get(container) ?? [];
  const hintedBundles = referencedBundles.filter((bundle) => !linkedEarly.includes(bundle));
  if (hintedBundles.length === 0 || options === false) {
    return null;
  }
  const { ssrPreloads } = normalizePreLoaderOptions(
    typeof options === 'boolean' ? undefined : options
  );

  const base = getBase(container);

  const links: string[] = [];

  const { resolvedManifest } = container;
  if (ssrPreloads) {
    const preloaderBundle = resolvedManifest?.manifest.preloader;
    // With the bundle graph, link what the client preloader would fetch first for this hint.
    const ranked = getPreloadOrder(hintedBundles);
    const candidates = ranked.length ? ranked : hintedBundles;
    for (let i = 0; i < candidates.length && links.length < ssrPreloads; i++) {
      // we already preload the preloader bundle and the eager bundles
      if (candidates[i] !== preloaderBundle && !linkedEarly.includes(candidates[i])) {
        links.push(candidates[i]);
      }
    }
  }
  const preloaderBundle = simplifyPath(base, resolvedManifest?.manifest.preloader);
  // Older browsers can rely on the preloader, which does feature detection.
  const insertLinks = links.length ? createLinksScript(base, links) : '';
  // We are super careful not to interfere with the page loading.
  let script = insertLinks;
  if (preloaderBundle) {
    script += afterPagePaint(
      `import(${toScriptLiteral(preloaderBundle)}).then(({p})=>p(${toScriptLiteral(hintedBundles)}))`
    );
  }
  if (script) {
    /**
     * Uses the preloader chunk to add the `<link>` elements at runtime. This allows core to simply
     * import the preloader as well and have all the state there, plus it makes it easy to write a
     * complex implementation.
     */
    const attrs: Record<string, string> = { type: 'module', async: 'true', 'q:type': 'preload' };
    if (nonce) {
      attrs['nonce'] = nonce;
    }
    container.writeScript(attrs, script);
  }

  return null;
};

export const preloaderPost = (ssrContainer: SSRContainer, opts: RenderOptions, nonce?: string) => {
  if (import.meta.env?.DEV && !qTest) {
    return;
  }
  if (opts.preloader !== false) {
    const qrls = Array.from(ssrContainer.serializationCtx.$eventQrls$) as QRLInternal[];
    const preloadBundles = getBundles(qrls);
    includePreloader(ssrContainer, opts.preloader, preloadBundles, nonce);
    writeLinkedGraph(ssrContainer, nonce);
  }
};

function normalizePreLoaderOptions(
  input: PreloaderOptions | undefined
): Required<PreloaderOptions> {
  return {
    ssrPreloads: input?.ssrPreloads ?? preLoaderOptionsDefault.ssrPreloads,
    maxIdlePreloads: input?.maxIdlePreloads ?? preLoaderOptionsDefault.maxIdlePreloads,
  };
}

export const getBundles = (qrls: QRLInternal[]) => {
  const platform = getPlatform();
  const bundles = (qrls as QRLInternal[])
    ?.map((qrl) => {
      const symbol = qrl.$symbol$;
      const chunk = qrl.$chunk$;
      const result = platform.chunkForSymbol(symbol, chunk, qrl.dev?.file);
      if (result) {
        return result[1];
      }
      return chunk;
    })
    .filter(Boolean) as string[];
  return [...new Set(bundles)];
};

const preLoaderOptionsDefault: Required<PreloaderOptions> = {
  ssrPreloads: 0,
  maxIdlePreloads: 25,
};
