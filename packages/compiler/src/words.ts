/** Emission vocabulary (the pipeline's `src/words.ts` peer) — grows as ops land. */

export const QWIK_CORE_IMPORT = '@qwik.dev/core';
/** `foo$` calls its `fooQrl` twin on the server and its `foo` twin on the client. */
export const QRL_SUFFIX = '$';
export const QRL_TWIN_SUFFIX = 'Qrl';

export const enum QwikMarker {
  Dollar = '$',
  /** An alias of `$`: the same QRL under its own context name. */
  Event = 'event$',
  Sync = 'sync$',
  Component = 'component$',
  /** Build-time only: the marker is stripped and the JS implementation stays the export. */
  Native = 'native$',
  NativeFrom = 'nativeFrom',
  NativeCode = 'nativeCode',
}

/** Runtime names imported from `@qwik.dev/core`. */
export const enum QwikWord {
  // csr
  CreateCollection = 'createCollection',
  WrapArray = '_wrapArray',
  CreateElementTemplate = '_createElementTemplate',
  CreateTemplate = 'createTemplate',
  CreateRangeMarkers = '_createRangeMarkers',
  FirstChild = '_first',
  LastChild = '_last',
  NextSibling = '_next',
  PreviousSibling = '_prev',
  SetEvent = 'setEvent',
  CreateCapturedEvent = 'createCapturedEvent',
  CreatePending = 'createPending',
  CreateCatch = 'createCatch',
  CreateSsrCatch = 'createSsrCatch',
  CreateSsrPending = 'createSsrPending',
  CreateRevealGroup = 'createRevealGroup',
  CreateBranch = 'createBranch',
  WithCaptures = '_withCaptures',
  QrlSync = '_qrlSync',
  QrlWithChunk = '_qrlWithChunk',
  Qrl = 'qrl',
  MarkComponent = '_markComponent',
  ReplaceMarker = '_replaceMarker',
  EmptyObject = '_EMPTY_OBJ',
  CreateTextExpressionEffect = 'createTextExpressionEffect',
  CreateTextNodeEffect = 'createTextNodeEffect',
  CreateDomBatchEffect = 'createDomBatchEffect',
  CreateLazyDomBatchEffect = 'createLazyDomBatchEffect',
  PatchTextValue = 'patchTextValue',
  CreateSsrDomBatchEffect = 'createSsrDomBatchEffect',
  CreateAttrEffect = 'createAttrEffect',
  CreatePropsEffect = 'createPropsEffect',
  CreateAttrExpressionEffect = 'createAttrExpressionEffect',
  PatchAttrValue = 'patchAttrValue',
  PatchCachedAttr = 'patchCachedAttr',
  SetRef = 'setRef',
  InlinedQrl = 'inlinedQrl',
  BindValueHandler = '_val',
  BindCheckedHandler = '_chk',
  CreateEventEffect = 'createEventEffect',
  ReadTrackedSourceValue = 'readTrackedSourceValue',
  ReadTrackedValue = 'readTrackedValue',
  PropSource = 'propSource',
  ComputedProp = 'computedProp',
  IsSource = 'isSource',
  ReadExpression = 'readExpression',
  CreateSlot = 'createSlot',
  CreateSlotScope = 'createSlotScope',
  RenderSlotContent = 'renderSlotContent',
  RenderSsrSlotContent = 'renderSsrSlotContent',
  ForwardSlot = 'forwardSlot',
  RegisterProjection = 'registerProjection',
  CreateContentBlock = 'createContentBlock',
  CreateDynamicContent = 'createDynamicContent',
  RenderSsrDynamicContent = 'renderSsrDynamicContent',
  // ssr
  CreateSsrNodeId = 'createSsrNodeId',
  CreateSsrSlotMarker = '_createSsrSlotMarker',
  CreateSsrMarkup = 'createSsrMarkup',
  CreateSsrOpenTag = 'createSsrOpenTag',
  CreateSsrSection = 'createSsrSection',
  RenderSsrAttr = 'renderSsrAttr',
  RenderSsrProps = 'renderSsrProps',
  RenderSsrAttrExpression = 'renderSsrAttrExpression',
  SerializeAttrExpressionValue = 'serializeAttrExpressionValue',
  RenderSsrEvent = 'renderSsrEvent',
  TextValue = '_textValue',
  EscapeHTML = 'escapeHTML',
  RenderSsrTextExpression = 'renderSsrTextExpression',
  RenderSsrTextNode = 'renderSsrTextNode',
  RenderSsrCollection = 'renderSsrCollection',
  RenderSsrBranch = 'renderSsrBranch',
  RenderSsrSlot = 'renderSsrSlot',
  RenderSsrContent = 'renderSsrContent',
  MaybeThen = 'maybeThen',
  PromiseAll = 'promiseAll',
  // shared
  CreateComponent = 'createComponent',
  ImplicitFirstArg = 'implicit$FirstArg',
  CreateDynamicTag = 'createDynamicTag',
  RenderSsrDynamicTag = 'renderSsrDynamicTag',
  CreatePropsProxy = 'createPropsProxy',
  MergeProps = 'mergeProps',
  Props = '_props',
  NoopQrl = '_noopQrl',
  NoopQrlDev = '_noopQrlDEV',
  RegSymbol = '_regSymbol',
  Captures = '_capturesObj',
  Await = '_await',
  Untrack = 'untrack',
  Invoke = 'invoke',
  GetActiveInvokeContextOrNull = 'getActiveInvokeContextOrNull',
}

/** Name stems for generated locals. */
export const enum QwikGenWord {
  Template = 'tmpl',
  Fragment = 'fragment',
  Element = 'el',
  Text = 'text',
  Effect = 'effect',
  DomProps = 'domProps',
  Id = 'id',
  Marker = 'marker',
  Branch = 'branch',
  BranchId = 'branchId',
  Collection = 'collection',
  CollectionId = 'collectionId',
  CollectionSource = 'collectionSource',
  Component = 'component',
  Content = 'content',
  Reveal = 'reveal',
  Tag = 'tag',
  Slot = 'slot',
  SlotName = 'slotName',
  SlotScope = 'slotScope',
  PropSource = 'prop',
  RangeId = 'rangeId',
  Range = 'range',
  Start = 'start',
  End = 'end',
  ComponentProps = 'props',
  ComponentContext = 'ctx',
  Attribute = 'attr',
  DefaultValue = 'defaultValue',
  InvokeContext = 'invokeCtx',
  ContextScope = 'contextScope',
}

/** Authored hook names recognized in component setup. */
export const enum QwikHook {
  UseComputed = 'useComputed$',
  UseComputedQrl = 'useComputedQrl',
  UseSignal = 'useSignal',
  UseStore = 'useStore',
  UseId = 'useId',
  UseChildrenInfo = 'useChildrenInfo',
  UseVisibleTask = 'useVisibleTask$',
  UseVisibleTaskQrl = 'useVisibleTaskQrl',
  UseTask = 'useTask$',
  UseTaskQrl = 'useTaskQrl',
  UseContextProvider = 'useContextProvider',
  UseOn = 'useOn',
  UseOnDocument = 'useOnDocument',
  UseOnWindow = 'useOnWindow',
  UseStyles = 'useStyles$',
  UseStylesFunction = 'useStyles',
  UseStylesScoped = 'useStylesScoped$',
  UseStylesScopedFunction = 'useStylesScoped',
  UseSerializer = 'useSerializer$',
  UseSerializerQrl = 'useSerializerQrl',
  /** Internal: holds back the calling component's render until a promise settles. */
  WaitOn = '_waitOn',
}

/** Authored Qwik JSX directives recognized by the compiler. */
export const enum QwikDirective {
  Slot = 'q:slot',
  /** The author's label for a projected child, reported through `props.children`. */
  Type = 'q:type',
  InnerHtml = 'dangerouslySetInnerHTML',
  Ref = 'ref',
  Value = 'value',
  BindValue = 'bind:value',
  BindChecked = 'bind:checked',
}

/** Compiler-invented segment contexts — the exact legacy strings; authored names stay plain. */
/** Qwik marker attributes the generators stamp into markup. */
export const enum QwikAttr {
  Id = 'q:id',
  Row = 'q:row',
  /** Dev tools read the element's authored `file:line:column` from it. */
  Inspector = 'data-qwik-inspector',
}

export const enum SegmentContext {
  JsxValue = 'jsx',
  Text = 'text',
  BranchCondition = 'branch:condition',
  BranchThen = 'branch:then',
  BranchElse = 'branch:else',
  ForKey = 'for:key',
  ForRender = 'for:render',
  CollectionSource = 'collection:source',
  Projection = 'slot:render',
  DynamicSlot = 'slot:dynamic',
  DynamicTag = 'tag:dynamic',
  /** A `q:slot={expr}` name, read by the dynamic slot. */
  SlotName = 'slot-name',
  /** The segment a dynamic slot's content range runs: resolve the slot again, tracked. */
  SlotContent = 'slot:content',
  PendingContent = 'suspense:content',
  CatchContent = 'catch:content',
  CatchFallback = 'catch:fallback',
  PendingFallback = 'suspense:fallback',
  Content = 'content',
}

const RENDER_PART_CONTEXTS: ReadonlySet<string> = new Set([
  SegmentContext.JsxValue,
  SegmentContext.BranchThen,
  SegmentContext.BranchElse,
  SegmentContext.ForRender,
  SegmentContext.Projection,
  SegmentContext.DynamicSlot,
  SegmentContext.DynamicTag,
  SegmentContext.SlotContent,
  SegmentContext.PendingContent,
  SegmentContext.PendingFallback,
  SegmentContext.CatchContent,
  SegmentContext.CatchFallback,
]);

/** A manifest keeps only a segment's context name, so a chunk's kind is told by it. */
export function isRenderPartContext(ctxName: string): boolean {
  return RENDER_PART_CONTEXTS.has(ctxName);
}
