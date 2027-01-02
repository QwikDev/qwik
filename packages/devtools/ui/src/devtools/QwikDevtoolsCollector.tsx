import { component$, useVisibleTask$ } from '@qwik.dev/core';
import { getQwikDevtoolsGlobal, QWIK_DEVTOOLS_GLOBAL } from '@qwik.dev/devtools/kit';
import { isExcludedPathname, normalizeExcludePathnames } from '../../../kit/src/overlay-paths';
import { ensurePreloadRuntime } from '../runtime/preloads';
import { initializeAppBase } from './app-base';

export function initializePageCollection(excludePathnames: string[], appBase?: string) {
  if (isExcludedPathname(location.pathname, excludePathnames)) {
    return;
  }
  if (appBase) {
    initializeAppBase(appBase, location.origin);
  }
  if (!getQwikDevtoolsGlobal(window)?.[QWIK_DEVTOOLS_GLOBAL.props.dataProvider]) {
    ensurePreloadRuntime();
  }
}

export const QwikDevtoolsCollector = component$<{ excludePathnames?: string[]; appBase?: string }>(
  (props) => {
    const excludePathnames = normalizeExcludePathnames(props.excludePathnames);
    useVisibleTask$(() => initializePageCollection(excludePathnames, props.appBase), {
      strategy: 'document-ready',
    });
    return <span style={{ display: 'contents' }} />;
  }
);
