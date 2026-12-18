/**
 * @file
 *
 *   Core modules the server imports directly. Core's build bundles the server as an entry, so these
 *   resolve to core's own modules, the same ones `@qwik.dev/core` exports.
 */

export { isConstantWrappedSignal } from '../core/reactive-primitives/impl/wrapped-signal-impl';
export {
  mapApp_remove,
  mapArray_get,
  mapArray_set,
  mapArray_has,
} from '../core/client/util-mapArray';
export { QError, qError } from '../core/shared/error/error';
export { SYNC_QRL } from '../core/shared/qrl/qrl-utils';
export { hmrQrl } from '../core/shared/qrl/handler-qrls';
export { DEBUG_TYPE, QContainerValue, VirtualType, EffectProperty } from '../core/shared/types';
export {
  escapeHTML,
  encodeVNodeDataKey,
  encodeVNodeDataString,
} from '../core/shared/utils/character-escaping';
export {
  ELEMENT_ID,
  ELEMENT_KEY,
  ELEMENT_PROPS,
  ELEMENT_SEQ,
  ELEMENT_SEQ_IDX,
  NON_SERIALIZABLE_MARKER_PREFIX,
  OnRenderProp,
  QBackRefs,
  QBaseAttr,
  QContainerAttr,
  QCtxAttr,
  QHmrAttr,
  QHmrEvent,
  QHmrTargets,
  QDefaultSlot,
  QInstanceAttr,
  QLocaleAttr,
  QManifestHashAttr,
  QRenderAttr,
  QRuntimeAttr,
  QScopedStyle,
  QSlot,
  QSlotParent,
  QStatePatchAttr,
  QStateStreamAttr,
  QStyle,
  QPendingResolved,
  QTemplate,
  QVersionAttr,
  QwikEvContainerReady,
  Q_PROPS_SEPARATOR,
  ELEMENT_BACKPATCH_DATA,
  dangerouslySetInnerHTML,
} from '../core/shared/utils/markers';
export { maybeThen } from '../core/shared/utils/promises';
export {
  convertStyleIdsToString,
  getScopedStyleIdsAsPrefix,
  isClassAttr,
} from '../core/shared/utils/scoped-styles';
export { serializeAttribute } from '../core/shared/utils/styles';
export {
  BINARY_VNODE_CODES,
  BinaryVNodeKind,
  BinaryVNodeOther,
  VNodeDataChar,
  VNodeDataSeparator,
  getSegmentVNodeRefId,
} from '../core/shared/vnode-data-types';
export { getPreloadOrder, preload } from '../core/preloader/queue';
export { initPreloader } from '../core/preloader/bundle-graph';
export {
  BASE_GRAPH_SLICE_FILE,
  getGraphSliceFileName,
  getReachableNames,
  indexBundleGraph,
  serializeGraphPart,
} from '../core/shared/utils/graph-slices';
export { qTest } from '../core/shared/utils/qdev';
export { SsrNodeFlags } from '../core/shared/types';
export { isPromise, retryOnPromise } from '../core/shared/utils/promises';
export { ChoreBits } from '../core/shared/vnode/enums/chore-bits.enum';
export { isHtmlAttributeAnEventName, isPreventDefault } from '../core/shared/utils/event-names';
export { ITERATION_ITEM_SINGLE, ITERATION_ITEM_MULTI } from '../core/shared/utils/markers';
export { isObjectEmpty } from '../core/shared/utils/objects';
export { CatchPhase } from '../core/shared/error/catch-phase';
export { SubscriptionPatchChannel } from '../core/shared/serdes/subscription-patch';
export {
  createStringStreamWriter,
  stringifyRootRefPath,
  writeStringRootRef,
  writeStringRootRefDelta,
  writeStringRootRefPath,
} from '../core/ssr/stream-writer';
export type {
  OutOfOrderRevealBoundary,
  OutOfOrderRevealCoordinator,
} from '../core/control-flow/pending-utils';
export { getSingleton } from '../core/shared/singletons';
export {
  LT,
  GT,
  CLOSE_TAG,
  ESCAPED_CLOSE_TAG,
  SPACE,
  ATTR_EQUALS_QUOTE,
  QUOTE,
  EMPTY_ATTR,
  BRACKET_OPEN,
  BRACKET_CLOSE,
  PAREN_CLOSE,
  COMMA,
} from '../core/shared/ssr-const';
