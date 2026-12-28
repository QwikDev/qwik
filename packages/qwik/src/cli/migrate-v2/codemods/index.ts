import {
  moveInternalImports,
  replaceEventTypes,
  replaceReadonlySignal,
  replaceRemovedJsxTypes,
} from './core-types';
import { importRenames } from '../rename-import';
import { keepV1EventNames } from './events';
import { removeQwikCityPlan, renameQwikCityPlatform, replaceNotFound } from './entries';
import { removePrefetchGraph, removeSlotChildren, renameHtmlFor } from './jsx';
import { migrateQwikLabs } from './labs';
import { warnRemovedApis } from './removed-apis';
import {
  keepLoaderRequestsUncached,
  keepV1HeadOrder,
  keepV1LinkPrefetch,
  keepV1ViewTransitions,
  removeSetupServiceWorker,
} from './router';
import { keepV1LoaderInvalidation, keepV1RequestBodyLimit } from './router-config';
import {
  keepV1StreamingDefaults,
  removeRemovedRenderOptions,
  renameMaximunStreamingOptions,
  replaceClientManifestImport,
} from './server';
import type { Codemod, ProjectCodemod } from './run-codemods';
import {
  addNavigationProbeLoaders,
  addV1ErrorResponsePlugin,
  renameV2ErrorBoundaryFiles,
  warnLoadersReadingActions,
} from './route-files';
import { keepV1TaskCleanupTiming, removeTaskEagerness } from './tasks';
import {
  bundleV1Libraries,
  keepAssetsDir,
  keepBaseOutDir,
  removeDevInput,
  removeStableExperimentalFeatures,
  warnManualChunks,
} from './vite-config';

export { findV1Files, runCodemods } from './run-codemods';

/** Codemods run on the v1 sources, before the packages are renamed. */
export const codemods: Codemod[] = [
  // warn before other codemods rewrite the imports
  warnRemovedApis,
  removeQwikCityPlan,
  replaceNotFound,
  renameQwikCityPlatform,
  removeSetupServiceWorker,
  renameMaximunStreamingOptions,
  removeRemovedRenderOptions,
  keepV1StreamingDefaults,
  removeDevInput,
  removeStableExperimentalFeatures,
  keepBaseOutDir,
  keepAssetsDir,
  warnManualChunks,
  migrateQwikLabs,
  replaceRemovedJsxTypes,
  replaceEventTypes,
  replaceReadonlySignal,
  moveInternalImports,
  removeTaskEagerness,
  keepV1TaskCleanupTiming,
  keepV1EventNames,
  renameHtmlFor,
  removeSlotChildren,
  removePrefetchGraph,
  keepV1LoaderInvalidation,
  keepV1RequestBodyLimit,
  keepV1ViewTransitions,
  keepV1HeadOrder,
  keepV1LinkPrefetch,
  keepLoaderRequestsUncached,
  replaceClientManifestImport,
  ...importRenames,
];

/** Codemods for the current v2 release, also run on v2 apps, so they must be idempotent. */
export const upgradeCodemods: Codemod[] = [bundleV1Libraries];

/** Codemods run on the whole project before the file codemods. */
export const projectCodemods: ProjectCodemod[] = [
  renameV2ErrorBoundaryFiles,
  addNavigationProbeLoaders,
  addV1ErrorResponsePlugin,
  warnLoadersReadingActions,
];
