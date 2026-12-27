export {
  _noopQrl,
  _noopQrlDEV,
  _qrlWithChunk,
  _qrlWithChunkDEV,
  _regInlinedQrl,
  _regSymbol,
} from './shared/qrl/qrl';
export type { QRLInternal as _QRLInternal } from './shared/qrl/qrl-class';
export { isSyncQrl as _isSyncQrl } from './shared/qrl/qrl-utils';
export { createQRL as _createQRL } from './shared/qrl/qrl-class';
export { qrlToString as _qrlToString } from './shared/serdes/qrl-to-string';
// ^ keep this above to avoid circular dependency issues

export {
  DomContainer as _DomContainer,
  getDomContainer as _getDomContainer,
} from './client/dom-container';
export { whenContainerDataReady as _whenContainerDataReady } from './client/process-state-data';
export { _run } from './client/run-qrl';
export type {
  ContainerElement as _ContainerElement,
  QDocument as _QDocument,
  VNodeFlags as _VNodeFlags,
} from './client/types';
export {
  mapApp_findIndx as _mapApp_findIndx,
  mapArray_get as _mapArray_get,
  mapArray_set as _mapArray_set,
} from './client/util-mapArray';
export {
  vnode_ensureElementInflated as _vnode_ensureElementInflated,
  vnode_getAttrKeys as _vnode_getAttrKeys,
  vnode_getFirstChild as _vnode_getFirstChild,
  vnode_isMaterialized as _vnode_isMaterialized,
  vnode_isTextVNode as _vnode_isTextVNode,
  vnode_isVNode as _vnode_isVNode,
  vnode_isVirtualVNode as _vnode_isVirtualVNode,
  vnode_newVirtual as _vnode_newVirtual,
  vnode_setProp as _vnode_setProp,
  vnode_toString as _vnode_toString,
} from './client/vnode-utils';
export { _executeSsrChores } from './shared/cursor/ssr-chore-execution';
export { getAsyncLocalStorage as _getAsyncLocalStorage } from '@qwik.dev/core/async-local-storage';
export type { Container as _Container, HostElement as _HostElement } from './shared/types';
export type { ElementVNode as _ElementVNode } from './shared/vnode/element-vnode';
export type { TextVNode as _TextVNode } from './shared/vnode/text-vnode';
export type { VirtualVNode as _VirtualVNode } from './shared/vnode/virtual-vnode';
export type { VNode as _VNode } from './shared/vnode/vnode';

export { _EFFECT_BACK_REF } from './reactive-primitives/backref';
export {
  _hasStoreEffects,
  createStore as _createStore,
  getStoreHandler as _getStoreHandler,
  getStoreTarget as _getStoreTarget,
  isStore as _isStore,
} from './reactive-primitives/impl/store';
export { SignalImpl as _SignalImpl } from './reactive-primitives/impl/signal-impl';
export { ComputedSignalImpl as _ComputedSignalImpl } from './reactive-primitives/impl/computed-signal-impl';
export { WrappedSignalImpl as _WrappedSignalImpl } from './reactive-primitives/impl/wrapped-signal-impl';
export { SerializerSignalImpl as _SerializerSignalImpl } from './reactive-primitives/impl/serializer-signal-impl';
export { isSerializerObj as _isSerializerObj, isSignal } from './reactive-primitives/utils';
export {
  isQwikComponent as _isQwikComponent,
  SERIALIZABLE_STATE as _SERIALIZABLE_STATE,
} from './shared/component.public';
export { _wrapProp, _wrapSignal } from './reactive-primitives/internal-api';
export { getSubscriber as _getSubscriber } from './reactive-primitives/subscriber';
export { SubscriptionData as _SubscriptionData } from './reactive-primitives/subscription-data';
export {
  isStringifiable as _isStringifiable,
  type Stringifiable as _Stringifiable,
} from './shared-types';
export { _chk, _res, _resumeRootsQrl, _val } from './shared/jsx/bind-handlers';
export { _jsxC, _jsxQ, _jsxS, _jsxSorted, _jsxSplit } from './shared/jsx/jsx-internal';
export { isJSXNode as _isJSXNode } from './shared/jsx/jsx-node';
export {
  _getConstProps,
  _getVarProps,
  isPropsProxy as _isPropsProxy,
} from './shared/jsx/props-proxy';
export { _fnSignal } from './shared/qrl/inlined-fn';
export {
  _deserialize,
  _dumpState,
  canSerialize as _canSerialize,
  preprocessState as _preprocessState,
} from './shared/serdes/index';
export { isBinaryState as _isBinaryState } from './shared/serdes/binary-state';
export { binaryStateRootsToJson as _binaryStateToJson } from './shared/serdes/binary-state-dump';
export { _setDomRefCheck } from './shared/serdes/can-serialize';
export {
  BIGINT_PAYLOAD_REGEXP as _BIGINT_PAYLOAD_REGEXP,
  EMPTY_OBJECT_PAYLOAD as _EMPTY_OBJECT_PAYLOAD,
  explicitUndefined as _explicitUndefined,
} from './shared/serdes/constants';
export { SubscriptionPatch as _SubscriptionPatch } from './shared/serdes/subscription-patch';
export {
  fastSkipSerialize as _fastSkipSerialize,
  verifySerializable as _verifySerializable,
} from './shared/serdes/verify';
export { _SharedContainer } from './shared/shared-container';
export { _CONST_PROPS, _IMMUTABLE, _UNINITIALIZED, _VAR_PROPS } from './shared/utils/constants';
export { EMPTY_ARRAY as _EMPTY_ARRAY, EMPTY_OBJ as _EMPTY_OBJ } from './shared/utils/flyweight';
export { ELEMENT_SEQ as _ELEMENT_SEQ } from './shared/utils/markers';
export { hasSlotProps as _hasSlotProps, _restProps } from './shared/utils/prop';
export { _walkJSX } from './ssr/ssr-render-jsx';
export { handleSSRError as _handleSSRError } from './ssr/catch-ssr';
export { redactToGeneric as _redactToGeneric } from './shared/error/error-handling';
export { _resolveContextWithoutSequentialScope } from './use/use-context';
export {
  _getContextContainer,
  _getContextEvent,
  _getContextHostElement,
  _jsxBranch,
  _waitOn,
  _waitUntilRendered,
  invoke as _invoke,
  newInvokeContext as _newInvokeContext,
} from './use/use-core';
export {
  _openView,
  _preloadReaders,
  _usePendingOutlet,
  type PendingView as _PendingView,
} from './client/pending-view';
export { useLexicalScope } from './use/use-lexical-scope.public';
export { isTask as _isTask, scheduleTask as _task, Task as _Task } from './use/use-task';
export { _captures, _capturesObj } from './shared/qrl/qrl-class';
export {
  getSingleton as _getSingleton,
  qwikSymbol as _qwikSymbol,
  registerSingleton as _registerSingleton,
} from './shared/singletons';
export { _rsc } from './use/use-resource';
export type { AsyncSignalImpl as _AsyncSignalImpl } from './reactive-primitives/impl/async-signal-impl';
export type {
  ComputedSignalInternal as _ComputedSignalInternal,
  SignalInternal as _SignalInternal,
} from './reactive-primitives/signal.public';
export { _injectAsyncSignalValue } from './reactive-primitives/impl/async-signal-impl';
export {
  EffectProperty as _EffectProperty,
  EffectSubscription as _EffectSubscription,
  NEEDS_COMPUTATION as _NEEDS_COMPUTATION,
  STORE_ALL_PROPS as _STORE_ALL_PROPS,
  StoreFlags as _StoreFlags,
  type AsyncSignalOptions,
} from './reactive-primitives/types';
export { setEvent as _setEvent } from './ssr/ssr-events';
export { _useHmr, _hmr } from './use/use-hmr';
export {
  _addProjection,
  _setProjectionTarget,
  _updateProjectionProps,
  _removeProjection,
} from './shared/projection/external-projection';
export { delay as _delay, retryOnPromise as _retryOnPromise } from './shared/utils/promises';
export { _createDeserializeContainer } from './shared/serdes/serdes.public';
export { requestPreload as _requestPreload } from './preloader/bridge';

/** TESTING */
export {
  type VNodeJournal as _VNodeJournal,
  vnode_getElementName as _vnode_getElementName,
  vnode_getProp as _vnode_getProp,
  vnode_getVNodeForChildNode as _vnode_getVNodeForChildNode,
  vnode_insertBefore as _vnode_insertBefore,
  vnode_remove as _vnode_remove,
  vnode_isElementVNode as _vnode_isElementVNode,
} from './client/vnode-utils';
