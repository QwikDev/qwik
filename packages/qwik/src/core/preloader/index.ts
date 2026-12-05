/**
 * Note: this file gets built separately from the rest of the core module, and is then kept separate
 * in the dist directory via manualChunks. This way it can run before the rest of the core module is
 * loaded, but core can still use it.
 *
 * Here we handle preloading of bundles. See @link{./preloading.md} for more details.
 */

import { setPreloader, type PreloaderGlobal } from './bridge';
import { graph } from './bundle-graph';
import { isBrowser } from './constants';
import { preload } from './queue';

// Short names for minification
export { loadBundleGraph as l, parseBundleGraph as g } from './bundle-graph';
export { preload as p } from './queue';

// Here, not in queue.ts: queue and bundle-graph import each other and must both be evaluated
if (isBrowser) {
  setPreloader(preload);
  (globalThis as PreloaderGlobal).qChunkInGraph = (name) => {
    if (!graph) {
      return undefined;
    }
    const entry = graph.get(name);
    if (!entry) {
      return null;
    }
    const qrlChunks: string[] = [];
    for (let i = 0; i < entry.$deps$.length; i++) {
      if (!entry.$deps$[i].$isStatic$) {
        qrlChunks.push(entry.$deps$[i].$name$);
      }
    }
    return { kind: entry.$kind$, qrlChunks };
  };
}
