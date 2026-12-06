type Preload = (item: string | string[], priority?: number, isPageToRender?: boolean) => void;

/** A chunk as the bundle graph knows it: its kind, and the QRL chunks its code can make. */
export type ChunkInGraph = { kind: number; qrlChunks: string[] };

export type PreloaderGlobal = typeof globalThis & {
  qPreload?: Preload;
  /** Hints sent before the preloader loaded; shared by core, qwikloader and the preloader. */
  qPreloadQueue?: Parameters<Preload>[];
  qPreloadStart?: () => void;
  /** Undefined until the bundle graph loaded, null for a name it doesn't know. */
  qChunkInGraph?: (name: string) => ChunkInGraph | null | undefined;
};

export const getChunkInGraph = (name: string): ChunkInGraph | null | undefined =>
  (globalThis as PreloaderGlobal).qChunkInGraph?.(name);

/** @internal */
export const requestPreload: Preload = (...hint) => {
  const g = globalThis as PreloaderGlobal;
  g.qPreload ? g.qPreload(...hint) : (g.qPreloadQueue ||= []).push(hint);
};

export const setPreloader = (preload: Preload | undefined) => {
  const g = globalThis as PreloaderGlobal;
  g.qPreload = preload;
  const buffered = g.qPreloadQueue;
  if (preload && buffered) {
    g.qPreloadQueue = undefined;
    for (let i = 0; i < buffered.length; i++) {
      preload(...buffered[i]);
    }
  }
};

const lowPriorityModulepreloads = /*#__PURE__*/ new WeakMap<Document, Set<string>>();

export const modulepreloadAtLowPriority = (doc: Document, href: string) => {
  let hrefs = lowPriorityModulepreloads.get(doc);
  if (!hrefs) {
    lowPriorityModulepreloads.set(doc, (hrefs = new Set()));
  }
  if (hrefs.has(href)) {
    return;
  }
  hrefs.add(href);
  const link = doc.createElement('link');
  link.rel = 'modulepreload';
  link.fetchPriority = 'low';
  link.href = href;
  link.onload = link.onerror = () => link.remove();
  doc.head.appendChild(link);
};
