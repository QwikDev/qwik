import { type Plugin } from 'vite';
import VueInspector from 'vite-plugin-inspect';
import { createBuildAnalysisPlugins } from '../build-analysis';
import { devtoolsPlugin } from './devtools';
import { qrlChunksPlugin } from './qrl-chunks';
import { createQrlSegments } from './qrl-segments';
import { statisticsPlugin } from './statistics';
import type { QwikDevtoolsOptions } from '../virtualmodules/virtualModules';

// Re-export individual plugins
export { devtoolsPlugin } from './devtools';
export type { QwikDevtoolsOptions } from '../virtualmodules/virtualModules';

/** Main entry: combines all devtools plugins */
export function qwikDevtools(opts: QwikDevtoolsOptions = {}): Plugin[] {
  const segments = createQrlSegments();
  return [
    devtoolsPlugin(opts, segments),
    segments.plugin,
    { ...VueInspector(), apply: 'serve' },
    statisticsPlugin(segments.lookup),
    qrlChunksPlugin(),
    ...createBuildAnalysisPlugins(),
    // Add more plugins here as needed
  ];
}
