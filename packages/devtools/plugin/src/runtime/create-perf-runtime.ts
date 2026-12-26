import {
  DEFAULT_PERF_STORE_EXPRESSION,
  DEVTOOLS_MESSAGES,
  MAX_TIMING_ENTRIES,
  PERF_PHASE_CSR,
  PERF_PHASE_SSR,
  QRL_COMPONENT_CONTEXT,
  QWIK_DEVTOOLS_GLOBAL,
} from '@qwik.dev/devtools/kit';
import {
  createRuntimeAssignment,
  createRuntimeInstallerSource,
  createRuntimeModule,
  runtimeExpression,
  serializeRuntimeValue,
} from './create-runtime-module';
import { __qwik_install_perf_runtime__ } from './installers';

export function createPerfRuntime(): string {
  return createRuntimeModule([
    '// [qwik-perf-runtime] shared helpers (injected)',
    createRuntimeInstallerSource(__qwik_install_perf_runtime__),
    createRuntimeAssignment(
      '__qwik_wrap__',
      `__qwik_install_perf_runtime__(${runtimeOptionsSource()})`
    ),
  ]);
}

function runtimeOptionsSource(): string {
  return serializeRuntimeValue({
    componentContext: QRL_COMPONENT_CONTEXT,
    defaultPerfStore: runtimeExpression(DEFAULT_PERF_STORE_EXPRESSION),
    devtoolsGlobalKey: QWIK_DEVTOOLS_GLOBAL.key,
    globalVersion: QWIK_DEVTOOLS_GLOBAL.version,
    hookKey: QWIK_DEVTOOLS_GLOBAL.props.hook,
    pageMessageSource: DEVTOOLS_MESSAGES.pageSource,
    perfStoreKey: QWIK_DEVTOOLS_GLOBAL.props.perf,
    renderEventType: DEVTOOLS_MESSAGES.types.render,
    executionsUpdate: DEVTOOLS_MESSAGES.events.executionsUpdate,
    ssrPerfCountKey: QWIK_DEVTOOLS_GLOBAL.ssr.perfCount,
    ssrPerfIdKey: QWIK_DEVTOOLS_GLOBAL.ssr.perfId,
    ssrPerfIndexKey: QWIK_DEVTOOLS_GLOBAL.ssr.perfIndex,
    ssrPerfStoreKey: QWIK_DEVTOOLS_GLOBAL.ssr.perfStore,
    maxTimingEntries: MAX_TIMING_ENTRIES,
    csrPhase: PERF_PHASE_CSR,
    ssrPhase: PERF_PHASE_SSR,
  });
}
