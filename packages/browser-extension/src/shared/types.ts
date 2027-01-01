import type {
  DevtoolsVNodeTreeNode as VNodeTreeNode,
  DevtoolsComponentDetailEntry as ComponentDetailEntry,
  DevtoolsRenderEvent as RenderEvent,
  QwikDevtoolsComponentSnapshot,
  QwikDevtoolsSignalsSnapshot,
  QwikPerfStoreRemembered,
  QwikPreloadStoreRemembered,
  ExtensionMessage,
  QwikContainerInfo,
} from '@qwik.dev/devtools/kit';

// The VNode/detail/render shapes are the shared data contract, owned by @qwik.dev/devtools/kit.
// Re-export under the local names so consumers keep one import source and cannot drift.
export type {
  VNodeTreeNode,
  ComponentDetailEntry,
  RenderEvent,
  ExtensionMessage,
  QwikContainerInfo,
};

export interface PageRuntimeSnapshot {
  components: QwikDevtoolsComponentSnapshot[] | null;
  signals: QwikDevtoolsSignalsSnapshot | null;
  perf: QwikPerfStoreRemembered | null;
  preloads: QwikPreloadStoreRemembered | null;
}
