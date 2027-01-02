/** @file Public APIs for the SSR */
import { isDev } from '@qwik.dev/core/build';
import {
  _SubscriptionData as SubscriptionData,
  _SharedContainer,
  _jsxSorted,
  _jsxSplit,
  _resumeRootsQrl,
  _setEvent,
  _walkJSX,
  _handleSSRError,
  _isTask as isTask,
  _getVarProps,
  isSignal,
  type Signal,
} from '@qwik.dev/core/internal';
import {
  BINARY_VNODE_PREFIX,
  BinaryStateWriter,
  createSerializationContext,
  getBinaryStream,
  serializeBinaryState,
  serializeBinaryStatePatch,
} from '@qwik.dev/core/internal/serializer';
import type { ResolvedManifest } from '@qwik.dev/core/optimizer';
import {
  BINARY_VNODE_CODES,
  BinaryVNodeKind,
  BinaryVNodeOther,
  ATTR_EQUALS_QUOTE,
  BRACKET_CLOSE,
  BRACKET_OPEN,
  CLOSE_TAG,
  COMMA,
  DEBUG_TYPE,
  ELEMENT_BACKPATCH_DATA,
  ELEMENT_ID,
  ELEMENT_KEY,
  ELEMENT_PROPS,
  ELEMENT_SEQ,
  ELEMENT_SEQ_IDX,
  EMPTY_ATTR,
  EffectProperty,
  CatchPhase,
  GT,
  ITERATION_ITEM_MULTI,
  ITERATION_ITEM_SINGLE,
  LT,
  OnRenderProp,
  PAREN_CLOSE,
  QBackRefs,
  QBaseAttr,
  QContainerAttr,
  QContainerValue,
  QCtxAttr,
  QError,
  QHmrAttr,
  QHmrEvent,
  QHmrTargets,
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
  QUOTE,
  QVersionAttr,
  QwikEvContainerReady,
  Q_PROPS_SEPARATOR,
  SPACE,
  VNodeDataChar,
  VNodeDataSeparator,
  VirtualType,
  convertStyleIdsToString,
  dangerouslySetInnerHTML,
  encodeVNodeDataKey,
  encodeVNodeDataString,
  escapeHTML,
  getSegmentVNodeRefId,
  hmrQrl,
  isHtmlAttributeAnEventName,
  isObjectEmpty,
  isPreventDefault,
  isPromise,
  mapArray_get,
  mapArray_has,
  mapArray_set,
  maybeThen,
  qDev,
  qError,
  qTest,
  retryOnPromise,
  serializeAttribute,
  verifySerializable,
} from './qwik-copy';
import {
  type ContextId,
  type HostElement,
  type InnerContainer,
  type SSRContainer as ISSRContainer,
  type ISsrComponentFrame,
  type ISsrNode,
  type IStreamHandler,
  type JSXChildren,
  type JSXNodeInternal,
  type JSXOutput,
  type Props,
  type SerializationContext,
  type SerializationScope,
  type SignalImpl,
  type SSRInternalStreamWriter,
  type SSROutOfOrderSegment,
  type SSRRenderJSXOptions,
  type SSRSegmentContainer as ISSRSegmentContainer,
  type SSRWriteChunk,
  type SymbolToChunkResolver,
  type ValueOrPromise,
  type EffectSubscription,
  type QRLInternal,
  type SubscriptionPatchChannel,
  type SeenRef,
} from './qwik-types';

import {
  collectSubscriptionPatches,
  recordExternalRootEffect,
  type SubscriptionPatchRecord,
} from './ooos-utils';
import { preloaderPost, preloaderPre } from './preload-impl';
import {
  getQwikBackpatchExecutorScript,
  getQwikLoaderScript,
  getQwikErrorSwapExecutorScript,
  getQwikOutOfOrderExecutorScript,
} from './scripts';
import { DomRef, SsrComponentFrame, SsrNode } from './ssr-node';
import { Q_FUNCS_PREFIX } from './ssr-render';
import { renderSSRChunks, StringBufferSegmentWriter, StringSSRWriter } from './ssr-stream-writer';
import {
  TagNesting,
  allowedContent,
  initialTag,
  isSelfClosingTag,
  isTagAllowed,
} from './tag-nesting';
import {
  VNodeDataFlag,
  type BackpatchEntry,
  type RenderOptions,
  type RenderToStreamResult,
  type RenderToStreamOptions,
  type SSRContainerOptions,
  type SSRRenderOptions,
} from './types';
import { createTimer } from './utils';
import {
  CLOSE_FRAGMENT,
  OPEN_FRAGMENT,
  WRITE_ELEMENT_ATTRS,
  encodeAsAlphanumeric,
  vNodeData_addTextSize,
  vNodeData_closeFragment,
  vNodeData_createSsrNodeReference,
  vNodeData_incrementElementCount,
  vNodeData_openElement,
  vNodeData_openFragment,
  type VNodeData,
} from './vnode-data';

enum QwikLoaderInclude {
  Module,
  Inline,
  Done,
}

const VALID_ELEMENT_NAME = /^[A-Za-z][A-Za-z0-9._:-]*$/;

const NO_SCRIPT_HERE_ELEMENTS = new Set([
  'script',
  'style',
  'textarea',
  'title',
  'iframe',
  'noframes',
  'noscript',
  'xmp',
  'template',
  'svg',
  'math',
  // the parser moves a script out of colgroup and splits it
  'colgroup',
]);

export function ssrCreateContainer(opts: SSRRenderOptions): ISSRContainer {
  opts.renderOptions ||= {};
  return new SSRContainer({
    tagName: opts.tagName || 'div',
    writer: opts.writer || new StringSSRWriter(),
    streamHandler: opts.streamHandler,
    locale: opts.locale || '',
    timing: opts.timing || {
      firstFlush: 0,
      render: 0,
      snapshot: 0,
    },
    buildBase: opts.buildBase || '/build/',
    resolvedManifest: opts.resolvedManifest || {
      mapper: {},
      manifest: {
        manifestHash: 'dev',
        mapping: {},
      },
    },
    renderOptions: opts.renderOptions,
  });
}

interface ElementFrame {
  /*
   * Used during development mode to track the nesting of HTML tags
   * in order provide error messages when the nesting is incorrect.
   */
  tagNesting: TagNesting;
  parent: ElementFrame | null;
  /** Element name. */
  elementName: string;
  /**
   * Current element index.
   *
   * This number must match the depth-first traversal of the DOM elements as returned by the
   * https://developer.mozilla.org/en-US/docs/Web/API/TreeWalker
   */
  depthFirstElementIdx: number;
  vNodeData: VNodeData;
  currentFile: string | null;
  refBase: number | string | null;
}

const noopStreamHandler: IStreamHandler = {
  isFirstFlushHeld: false,
  flush() {},
  waitForPendingFlush() {},
  streamBlockStart() {},
  streamBlockEnd() {},
};

/**
 * Stores sequential sequence arrays, which in turn store Tasks which have cleanup functions which
 * need to be executed at the end of SSR.
 */
export type CleanupQueue = any[][];

const QTemplateProps = {
  hidden: true,
  'aria-hidden': true,
};

export const enum SSRContainerState {
  NotReady = 0,
  DataStreamStarted = 1,
  OOOSReady = 2,
}

const enum OutOfOrderSegmentState {
  Rendering = 0,
  EarlyFinalized = 1,
  Done = 2,
}

type VNodeDataOwner = string | undefined;
type PendingVNodeDataPatches = Map<VNodeDataOwner, Map<number, VNodeData>>;
type VNodeDataSerializableNode = Pick<ISsrNode, 'id' | 'vnodeData'>;

/** The one-character codes of the vnode attributes the client knows. */
const VNODE_ATTR_CODES = new Map<string, string>([
  [QScopedStyle, VNodeDataChar.SCOPED_STYLE_CHAR],
  [OnRenderProp, VNodeDataChar.RENDER_FN_CHAR],
  [ELEMENT_ID, VNodeDataChar.ID_CHAR],
  [ELEMENT_PROPS, VNodeDataChar.PROPS_CHAR],
  [ELEMENT_KEY, VNodeDataChar.KEY_CHAR],
  [ELEMENT_SEQ, VNodeDataChar.SEQ_CHAR],
  [ELEMENT_SEQ_IDX, VNodeDataChar.SEQ_IDX_CHAR],
  [QBackRefs, VNodeDataChar.BACK_REFS_CHAR],
  [QSlotParent, VNodeDataChar.SLOT_PARENT_CHAR],
  [QCtxAttr, VNodeDataChar.CONTEXT_CHAR],
  [QSlot, VNodeDataChar.SLOT_CHAR],
]);

/** The index in `BINARY_VNODE_CODES` of the vnode attributes the client knows. */
const BINARY_VNODE_CODE_INDEXES = new Map<string, number>(
  Array.from(VNODE_ATTR_CODES, ([key, code]) => [key, BINARY_VNODE_CODES.indexOf(code)])
);

function getSegmentRefDiagonal(pair: number): number {
  let diagonal = Math.floor((Math.sqrt(8 * pair + 1) - 1) / 2);
  if ((diagonal * (diagonal + 1)) / 2 > pair) {
    diagonal--;
  } else if (((diagonal + 1) * (diagonal + 2)) / 2 <= pair) {
    diagonal++;
  }
  return diagonal;
}

class SSRContainer extends _SharedContainer implements ISSRContainer, SerializationScope {
  public tag: string;
  public isHtml: boolean;
  public writer: SSRInternalStreamWriter;
  public streamHandler: IStreamHandler;
  public timing: RenderToStreamResult['timing'];
  public size = 0;
  public resolvedManifest: ResolvedManifest;
  public symbolToChunkResolver: SymbolToChunkResolver;
  public renderOptions: RenderOptions;
  public readonly outOfOrderStreaming: boolean;
  public readonly $transformError$: ((error: unknown) => unknown) | undefined;
  public serializationCtx: SerializationContext;
  // Sometimes there is no app state, but framework metadata still points to a vnode id.
  // For example, an OOOS segment can point outside the segment to a root vnode through
  // q:sparent, so root vnode data must still be emitted for the client ref table.
  private hasVNodeRefsForSerialization = false;
  /** Context hosts are retained only when the container needs resumability. */
  private contextNodes: ISsrNode[] | null = null;
  private projectionNodes: [ISsrNode, ISsrNode][] | null = null;
  /**
   * We use this to append additional nodes in the head node
   *
   * - From manifest injections
   * - From useStyles and useScopedStyles hooks
   */
  public additionalHeadNodes = new Array<JSXNodeInternal>();

  /**
   * We use this to append additional nodes in the body node
   *
   * - From manifest injections
   */
  public additionalBodyNodes = new Array<JSXNodeInternal>();
  declare $hmrTargets$?: Map<string, Set<number>>;

  private lastNode: ISsrNode | null = null;
  private currentComponentNode: ISsrNode | null = null;
  private styleIds = new Set<string>();
  private isBackpatchExecutorEmitted = false;
  private isOutOfOrderExecutorEmitted = false;
  private isErrorSwapExecutorEmitted = false;
  private backpatchMap = new Map<number | string, BackpatchEntry[]>();

  private currentElementFrame: ElementFrame | null = null;

  private renderTimer: ReturnType<typeof createTimer>;
  /**
   * Current element index.
   *
   * This number must match the depth-first traversal of the DOM elements as returned by the
   * https://developer.mozilla.org/en-US/docs/Web/API/TreeWalker
   */
  private depthFirstElementCount: number = -1;
  protected vNodeDatas: VNodeData[] = [];
  private vNodeDataOffset = 0;
  private componentStack: ISsrComponentFrame[] = [];
  private cleanupQueue: CleanupQueue = [];
  private emitContainerDataFrame: ElementFrame | null = null;
  public $instanceHash$ = randomStr();
  // Temporary flag to find missing roots after the state was serialized
  protected $noMoreRoots$ = false;
  private qlInclude: QwikLoaderInclude;
  private promiseAttributes: Array<Promise<any>> | null = null;
  protected vnodeSegment: string | null = null;
  private $containerState$ = SSRContainerState.NotReady;

  // OOOS related fields
  private outOfOrderId = 0;
  private outOfOrderUsed = false;
  private outOfOrderPendingSegments: Promise<void>[] = [];
  public outOfOrderSegments: SSRSegmentContainer[] = [];
  private rootContainerReadyPromise: Promise<void> | null = null;
  private resolveRootContainerReady: (() => void) | null = null;
  private renderQueue: Promise<unknown> = Promise.resolve();
  private scriptUnsafeEmits: (() => void)[] = [];
  private emittedQwikEventNames = new Set<string>();
  public emittedSyncFnCount = 0;
  private emittedVNodeDataOwners: Set<VNodeDataOwner> | null = null;
  private segmentRootIdMaps: number[][] | null = null;

  constructor(opts: SSRContainerOptions) {
    super(opts.renderOptions.serverData ?? {}, opts.locale);
    this.symbolToChunkResolver = (symbol: string): string => {
      const idx = symbol.lastIndexOf('_');
      const chunk = this.resolvedManifest.mapper[idx == -1 ? symbol : symbol.substring(idx + 1)];
      return chunk ? chunk[1] : '';
    };
    this.serializationCtx = createSerializationContext(
      SsrNode,
      DomRef,
      this.symbolToChunkResolver,
      this.setHostProp.bind(this),
      this.$storeProxyMap$,
      opts.writer as SSRInternalStreamWriter | undefined
    );
    this.renderTimer = createTimer();
    this.tag = opts.tagName;
    this.isHtml = opts.tagName === 'html';
    this.writer = opts.writer;
    this.streamHandler = opts.streamHandler;
    this.timing = opts.timing;
    this.$buildBase$ = opts.buildBase;
    this.resolvedManifest = opts.resolvedManifest;
    this.renderOptions = opts.renderOptions;
    this.$transformError$ = opts.renderOptions.transformError;
    const outOfOrderStreaming =
      (this.renderOptions as RenderToStreamOptions).streaming?.outOfOrder === true;
    if (!__EXPERIMENTAL__.pendingBoundary) {
      if (outOfOrderStreaming) {
        throw new Error(
          'Out-of-order streaming requires `experimental: ["pendingBoundary"]` in the `qwikVite` plugin.'
        );
      }
      this.outOfOrderStreaming = false;
    } else {
      this.outOfOrderStreaming = outOfOrderStreaming;
    }
    // start from 100_000 to avoid interfering with potential existing ids
    this.$currentUniqueId$ = 100_000;

    const qlOpt = this.renderOptions.qwikLoader;
    this.qlInclude = qlOpt
      ? typeof qlOpt === 'object'
        ? qlOpt.include === 'never'
          ? QwikLoaderInclude.Done
          : QwikLoaderInclude.Module
        : qlOpt === 'inline'
          ? QwikLoaderInclude.Inline
          : qlOpt === 'never'
            ? QwikLoaderInclude.Done
            : QwikLoaderInclude.Module
      : QwikLoaderInclude.Module;
    if (this.qlInclude === QwikLoaderInclude.Module) {
      const qwikLoaderChunk = this.resolvedManifest?.manifest.qwikLoader;
      if (!qwikLoaderChunk) {
        this.qlInclude = QwikLoaderInclude.Inline;
      }
    }

    this.$processInjectionsFromManifest$();
  }

  ensureProjectionResolved(_host: HostElement): void {}

  $recordEffect$(
    _producer: unknown,
    effect: EffectSubscription,
    _prop: string | symbol | null = null,
    _channel?: SubscriptionPatchChannel
  ): void {
    const consumer = effect.consumer;
    let qrl: QRLInternal | null = null;
    if (isTask(consumer)) {
      qrl = consumer.$qrl$;
    } else if (isSignal(consumer) && '$computeQrl$' in consumer) {
      qrl = consumer.$computeQrl$ as QRLInternal;
    } else if (effect.property === EffectProperty.COMPONENT) {
      qrl = this.getHostProp<QRLInternal>(consumer as ISsrNode, OnRenderProp);
    }
    if (qrl) {
      this.serializationCtx.$eventQrls$.add(qrl);
    }
  }

  handleError(err: any, host: HostElement | null, phase: CatchPhase = CatchPhase.Render): void {
    _handleSSRError(this, err, host as ISsrNode | null, phase);
  }

  addBackpatchEntry(
    ssrNodeId: string,
    attrName: string,
    serializedValue: string | boolean | null
  ): void {
    // we want to always parse as decimal here
    const elementIndex = parseInt(ssrNodeId, 10);
    const entry: BackpatchEntry = {
      attrName,
      value: serializedValue,
    };
    const entries = this.backpatchMap.get(elementIndex) || [];
    entries.push(entry);
    this.backpatchMap.set(elementIndex, entries);
  }

  async render(jsx: JSXOutput) {
    try {
      this.openContainer();
      await this.renderJSX(jsx, {
        currentStyleScoped: null,
        parentComponentFrame: this.getComponentFrame(),
      });
      await this.closeContainer();
    } finally {
      this.segmentRootIdMaps = null;
      if (this.serializationCtx.$scope$) {
        this.serializationCtx.$scope$ = undefined;
      }
    }
  }

  async renderJSX(jsx: JSXOutput, options: SSRRenderJSXOptions) {
    await _walkJSX(this, jsx, options);
  }

  $isReadyForOOOS$(): boolean {
    return this.$containerState$ === SSRContainerState.OOOSReady;
  }

  /** Queue OOOS serialization/write work that must not overlap with root state serialization. */
  $runQueuedRender$<T>(render: () => ValueOrPromise<T>): ValueOrPromise<T> {
    if (!__EXPERIMENTAL__.pendingBoundary || !this.outOfOrderStreaming) {
      return render();
    }
    if (this.$containerState$ === SSRContainerState.NotReady) {
      return render();
    }
    const result =
      this.$containerState$ === SSRContainerState.DataStreamStarted
        ? this.renderQueue.then(() => this.$waitForRootContainerReady$()).then(render)
        : this.renderQueue.then(render);
    this.renderQueue = result.catch(() => {});
    return result;
  }

  private $waitForRootContainerReady$(): ValueOrPromise<void> {
    if (!__EXPERIMENTAL__.pendingBoundary || !this.outOfOrderStreaming || this.$isReadyForOOOS$()) {
      return;
    }
    return (this.rootContainerReadyPromise ||= new Promise<void>((resolve) => {
      this.resolveRootContainerReady = resolve;
    }));
  }

  private $markRootContainerReady$(): void {
    if (!__EXPERIMENTAL__.pendingBoundary || !this.outOfOrderStreaming || this.$isReadyForOOOS$()) {
      return;
    }
    this.$containerState$ = SSRContainerState.OOOSReady;
    this.resolveRootContainerReady?.();
    this.resolveRootContainerReady = null;
    this.rootContainerReadyPromise = null;
  }

  nextOutOfOrderId(markUsed = true): number {
    const ooosActive = __EXPERIMENTAL__.pendingBoundary && this.outOfOrderStreaming;
    if (!ooosActive && !__EXPERIMENTAL__.catchBoundary) {
      return 0;
    }
    if (markUsed && ooosActive) {
      this.outOfOrderUsed = true;
    }
    return ++this.outOfOrderId;
  }

  emitOutOfOrderSegmentScripts(scripts: string): void {
    if (!__EXPERIMENTAL__.pendingBoundary || !this.outOfOrderStreaming || !scripts) {
      return;
    }
    this.write(scripts);
  }

  $emitWhenScriptSafe$(emit: () => void): void {
    if (this.$noScriptHere$ > 0) {
      this.scriptUnsafeEmits.push(emit);
      return;
    }
    emit();
  }

  async segment(
    segmentId: string,
    jsx: JSXOutput,
    options: SSRRenderJSXOptions
  ): Promise<SSROutOfOrderSegment> {
    if (!__EXPERIMENTAL__.pendingBoundary) {
      throw new Error(
        'Out-of-order streaming requires `experimental: ["pendingBoundary"]` in the `qwikVite` plugin.'
      );
    }
    if (!this.outOfOrderStreaming) {
      throw new Error('Out-of-order streaming requires `streaming.outOfOrder` to be `true`.');
    }
    this.outOfOrderUsed = true;
    this.markVNodeRefForSerialization(options.parentComponentFrame?.componentNode);
    const writer = new StringBufferSegmentWriter();
    const segmentContainer = this.createSegmentContainer(segmentId, writer);
    this.outOfOrderSegments.push(segmentContainer);
    try {
      await segmentContainer.renderJSX(jsx, options);
      await segmentContainer.resolvePromiseAttributes();
      const htmlChunks = writer.extract();
      return {
        container: segmentContainer,
        writer,
        htmlChunks,
      };
    } catch (error) {
      this.removeOutOfOrderSegment(segmentContainer);
      throw error;
    }
  }

  protected $getRootContainer$(): SSRContainer {
    let rootContainer: SSRContainer = this;
    while (rootContainer instanceof SSRSegmentContainer) {
      rootContainer = rootContainer.$rootContainer$;
    }
    return rootContainer;
  }

  protected createSegmentRootIdMap(): number[] {
    const root = this.$getRootContainer$();
    const maps = (root.segmentRootIdMaps ||= []);
    return (maps[Number(this.vnodeSegment)] = []);
  }

  protected getSegmentRootIdMap(segmentId = Number(this.vnodeSegment)): number[] {
    const map = this.$getRootContainer$().segmentRootIdMaps?.[segmentId];
    if (!map) {
      throw qError(QError.serializeErrorMissingRootId, [`segment ${segmentId}`]);
    }
    return map;
  }

  $includesSegment$(ownerId: number | undefined): boolean {
    return ownerId === undefined || this.segmentRootIdMaps?.[ownerId] !== undefined;
  }

  private createSegmentContainer(
    segmentId: string,
    writer: StringBufferSegmentWriter
  ): SSRSegmentContainer {
    const rootContainer = this.$getRootContainer$();
    const contentHostNode = this.getOrCreateLastNode();
    this.$retainForResume$(contentHostNode);
    const rootFrame: ElementFrame = {
      tagNesting: TagNesting.ANYTHING,
      parent: null,
      elementName: '#segment',
      depthFirstElementIdx: -1,
      // OOOS inserts this synthetic root under the Pending content host on the client.
      vNodeData: [VNodeDataFlag.SERIALIZE | VNodeDataFlag.TEXT_DATA],
      currentFile: null,
      refBase: getSegmentVNodeRefId(segmentId, 0),
    };
    const segmentContainer = new SSRSegmentContainer(
      {
        tagName: this.tag,
        writer,
        streamHandler: noopStreamHandler as SSRContainerOptions['streamHandler'],
        locale: this.$locale$,
        timing: this.timing,
        buildBase: this.$buildBase$ || '/build/',
        resolvedManifest: this.resolvedManifest,
        renderOptions: this.renderOptions,
      },
      rootContainer
    );

    const innerSegmentContainer = segmentContainer as typeof segmentContainer & InnerContainer;
    innerSegmentContainer.$isOutOfOrderSegment$ = true;
    innerSegmentContainer.$storeProxyMap$ = this.$storeProxyMap$;
    segmentContainer.serializationCtx.$storeProxyMap$ = this.$storeProxyMap$;
    segmentContainer.serializationCtx.$addSyncFn$ = this.serializationCtx.$addSyncFn$.bind(
      this.serializationCtx
    );
    segmentContainer.currentElementFrame = rootFrame;
    segmentContainer.currentComponentNode = this.currentComponentNode;
    segmentContainer.depthFirstElementCount = 0;
    segmentContainer.vNodeDatas = [rootFrame.vNodeData];
    segmentContainer.componentStack = this.componentStack.slice();
    segmentContainer.vnodeSegment = segmentId;
    segmentContainer.serializationCtx.$scope$ = segmentContainer;
    rootContainer.serializationCtx.$scope$ ||= rootContainer;
    segmentContainer.styleIds = this.styleIds;
    segmentContainer.emittedQwikEventNames = this.emittedQwikEventNames;
    segmentContainer.qlInclude = QwikLoaderInclude.Done;
    segmentContainer.$instanceHash$ = this.$instanceHash$;
    innerSegmentContainer._didAddQwikLoader = true;
    return segmentContainer;
  }

  queueOutOfOrderSegment(segment: Promise<void>): void {
    if (!__EXPERIMENTAL__.pendingBoundary || !this.outOfOrderStreaming) {
      return;
    }
    // Promise.all observes the rejection only after the shell flush.
    segment.catch(() => {});
    this.outOfOrderPendingSegments.push(segment);
  }

  removeOutOfOrderSegment(segment: SSRSegmentContainer): void {
    segment.releaseSubscriptionRecords();
    const segments = this.outOfOrderSegments;
    for (let i = 0; i < segments.length; i++) {
      if (segments[i] === segment) {
        segments.splice(i, 1);
        return;
      }
    }
  }

  setContext<T>(host: HostElement, context: ContextId<T>, value: T): void {
    const ssrNode: ISsrNode = host as any;
    // Preserve render-time validation when serialization is already unavoidable.
    if (qDev && this.contextSerializationRequired()) {
      verifySerializable(value);
    }
    const ctx = ssrNode.getProp(QCtxAttr);
    if (ctx) {
      mapArray_set(ctx, context.id, value, 0, true);
    } else {
      ssrNode.setProp(QCtxAttr, [context.id, value]);
      (this.contextNodes ||= []).push(ssrNode);
    }
  }

  private needsContext(): boolean {
    const { $roots$, $eagerResume$ } = this.serializationCtx;
    return !this.isStatic() || $roots$.length > 0 || $eagerResume$.size > 0;
  }

  private contextSerializationRequired(): boolean {
    const root = this.$getRootContainer$();
    return this.needsContext() || (root !== this && root.needsContext());
  }

  protected retainContextRoots(): void {
    const needsContext = this.contextSerializationRequired();
    // Preserve projection metadata when no context is being deferred.
    if (!needsContext && this.contextNodes) {
      return;
    }
    if (this.projectionNodes) {
      for (let i = 0; i < this.projectionNodes.length; i++) {
        const [projection, owner] = this.projectionNodes[i];
        this.markVNodeRefForSerialization(projection);
        this.addRoot(owner);
      }
      this.projectionNodes = null;
    }
    if (!this.contextNodes || !needsContext) {
      return;
    }
    for (let index = 0; index < this.contextNodes.length; index++) {
      const node = this.contextNodes[index];
      if (qDev && !(node.vnodeData[0] & VNodeDataFlag.INERT)) {
        const ctx = node.getProp(QCtxAttr);
        if (ctx) {
          for (let i = 1; i < ctx.length; i += 2) {
            verifySerializable(ctx[i]);
          }
        }
      }
      this.addRoot(node);
    }
    this.contextNodes = null;
  }

  resolveContext<T>(host: HostElement, contextId: ContextId<T>): T | undefined {
    let ssrNode: ISsrNode | null = host as any;
    while (ssrNode) {
      const ctx: Array<string | unknown> = ssrNode.getProp(QCtxAttr);
      if (ctx != null && mapArray_has(ctx, contextId.id, 0)) {
        return mapArray_get(ctx, contextId.id, 0) as T;
      }
      ssrNode = ssrNode.parentComponent;
    }
    return undefined;
  }

  getParentHost(host: HostElement): HostElement | null {
    const ssrNode: ISsrNode = host as any;
    return ssrNode.parentComponent as ISsrNode | null;
  }

  setHostProp<T>(host: ISsrNode, name: string, value: T): void {
    const ssrNode: ISsrNode = host as any;
    if (name === ELEMENT_ID && this.vnodeSegment) {
      const localRootId = value as number;
      const encoded = getSegmentVNodeRefId(this.vnodeSegment, localRootId);
      if (!Number.isSafeInteger(localRootId) || localRootId < 0 || !Number.isSafeInteger(encoded)) {
        throw new Error('Invalid segment root id');
      }
      ssrNode.setProp(name, encoded);
      return;
    }
    return ssrNode.setProp(name, value);
  }

  getHostProp<T>(host: ISsrNode, name: string): T | null {
    const ssrNode: ISsrNode = host as any;
    return ssrNode.getProp(name);
  }

  /**
   * Renders opening tag for container. It could be a html tag for regular apps or custom element
   * for micro-frontends
   */
  openContainer() {
    if (this.tag == 'html') {
      this.streamHandler.isFirstFlushHeld = true;
      this.write('<!DOCTYPE html>');
    }

    const containerAttributes = this.renderOptions.containerAttributes || {};
    const qRender = containerAttributes[QRenderAttr];
    containerAttributes[QContainerAttr] = QContainerValue.PAUSED;
    containerAttributes[QRuntimeAttr] = '2';
    containerAttributes[QVersionAttr] = this.$version$ ?? 'dev';
    containerAttributes[QRenderAttr] = (qRender ? qRender + '-' : '') + (isDev ? 'ssr-dev' : 'ssr');
    containerAttributes[QBaseAttr] = this.$buildBase$ || '';
    containerAttributes[QLocaleAttr] = this.$locale$;
    containerAttributes[QManifestHashAttr] = this.resolvedManifest.manifest.manifestHash;
    containerAttributes[QInstanceAttr] = this.$instanceHash$;

    this.$serverData$.containerAttributes = containerAttributes;

    this.openElement(this.tag, null, containerAttributes);
    if (!this.isHtml) {
      // For micro-frontends emit before closing the root custom container element.
      this.emitContainerDataFrame = this.currentElementFrame;
    }
  }

  /** Renders closing tag for current container */
  closeContainer(): ValueOrPromise<void> {
    return this.closeElement();
  }

  $noScriptHere$: number = 0;
  $errorContentHost$: ISsrNode | null = null;

  /** Renders opening tag for DOM element */
  openElement(
    elementName: string,
    key: string | null,
    varAttrs: Props | null,
    constAttrs: Props | null = null,
    styleScopedId: string | null = null,
    currentFile: string | null = null,
    hasMovedCaptures: boolean = true
  ): string | undefined {
    if (!VALID_ELEMENT_NAME.test(elementName)) {
      throw qError(QError.invalidElementName, [JSON.stringify(elementName)]);
    }

    const isQwikStyle =
      isQwikStyleElement(elementName, varAttrs) || isQwikStyleElement(elementName, constAttrs);
    if (
      // don't append scripts before qwik style elements
      // it will confuse the resuming, because styles are expected to be the first nodes in subtree
      !isQwikStyle &&
      this.$noScriptHere$ === 0 &&
      elementName !== 'body'
    ) {
      if (this.qlInclude === QwikLoaderInclude.Inline && this.size > 30 * 1024) {
        // We waited long enough, on slow connections the page is already partially visible
        this.emitQwikLoaderInline();
      }
      if (this.emittedQwikEventNames.size !== this.serializationCtx.$eventNames$.size) {
        // Lets qwikloader catch interactions while the rest of the page streams in
        this.emitNewQwikEvents(false, true);
      }
    }
    // keep track of parser states/contexts where inline scripts are not safe to emit.
    // Non-element tokenizer states are already safe because emission only happens before opening
    // a new element, never while serializing a tag, attribute, comment, or CDATA section.
    // Counted after the flush, since this element's parent context is still script-safe.
    if (NO_SCRIPT_HERE_ELEMENTS.has(elementName)) {
      this.$noScriptHere$++;
    }

    let innerHTML: string | undefined = undefined;
    this.lastNode = null;
    if (!isQwikStyle && this.currentElementFrame) {
      vNodeData_incrementElementCount(this.currentElementFrame.vNodeData);
    }

    this.createAndPushFrame(elementName, this.depthFirstElementCount++, currentFile);
    if (this.isHtml && elementName === 'body' && this.emitContainerDataFrame === null) {
      // For full document rendering emit before closing </body>.
      this.emitContainerDataFrame = this.currentElementFrame;
      this.streamHandler.isFirstFlushHeld = false;
    }
    vNodeData_openElement(this.currentElementFrame!.vNodeData);
    this.write(LT);
    this.write(elementName);
    // create here for writeAttrs method to use it
    const lastNode = this.getOrCreateLastNode();
    if (varAttrs) {
      innerHTML = this.writeAttrs(
        elementName,
        varAttrs,
        false,
        styleScopedId,
        currentFile,
        hasMovedCaptures
      );
    }
    this.write(' ' + Q_PROPS_SEPARATOR);
    if (key !== null) {
      this.write(ATTR_EQUALS_QUOTE);
      this.write(escapeHTML(key));
      this.write(QUOTE);
    } else if (qTest) {
      // Domino sometimes does not like empty attributes, so we need to add a empty value
      this.write(EMPTY_ATTR);
    }
    if (constAttrs && !isObjectEmpty(constAttrs)) {
      innerHTML =
        this.writeAttrs(
          elementName,
          constAttrs,
          true,
          styleScopedId,
          currentFile,
          hasMovedCaptures
        ) || innerHTML;
    }
    this.write(GT);

    if (lastNode) {
      lastNode.setTreeNonUpdatable();
    }
    return innerHTML;
  }

  /** Renders closing tag for DOM element */
  closeElement(): ValueOrPromise<void> {
    if (this.currentElementFrame === this.emitContainerDataFrame) {
      this.emitContainerDataFrame = null;
      // start snapshot timer
      this.onRenderDone();
      const snapshotTimer = createTimer();
      return maybeThen(
        maybeThen(this.emitContainerData(), () => this._closeElement()),
        () => {
          // set snapshot time
          this.timing.snapshot = snapshotTimer();
        }
      );
    }
    this._closeElement();
  }

  private onRenderDone() {
    // Pending segments still read root-owned state, so they drain the queue once settled.
    if (!this.outOfOrderPendingSegments.length) {
      this.drainCleanupQueue();
    }
    // set render time
    this.timing.render = this.renderTimer();
  }

  /** Drain cleanup queue and cleanup tasks etc. */
  protected drainCleanupQueue() {
    let sequences = this.cleanupQueue.pop();
    while (sequences) {
      for (let j = 0; j < sequences.length; j++) {
        const item = sequences[j];
        if (hasDestroy(item)) {
          item.$destroy$();
        }
      }
      sequences = this.cleanupQueue.pop();
    }
  }

  private _closeElement() {
    const currentFrame = this.popFrame();
    const elementName = currentFrame.elementName!;
    if (!isSelfClosingTag(elementName)) {
      this.write(CLOSE_TAG);
      this.write(elementName);
      this.write(GT);
    }
    this.lastNode = null;
    // keep track of where to emit scripts
    if (NO_SCRIPT_HERE_ELEMENTS.has(elementName)) {
      this.$noScriptHere$--;
      if (this.$noScriptHere$ === 0) {
        this.drainScriptUnsafeEmits();
      }
    }
  }

  private drainScriptUnsafeEmits(): void {
    for (let i = 0; i < this.scriptUnsafeEmits.length; i++) {
      this.scriptUnsafeEmits[i]();
    }
    this.scriptUnsafeEmits.length = 0;
  }

  /** Writes opening data to vNodeData for fragment boundaries */
  openFragment(attrs: Props) {
    this.lastNode = null;
    vNodeData_openFragment(this.currentElementFrame!.vNodeData, attrs);
    // create SSRNode and add it as component child to serialize its vnode data
    this.getOrCreateLastNode();
  }

  /** Writes closing data to vNodeData for fragment boundaries */
  closeFragment() {
    vNodeData_closeFragment(this.currentElementFrame!.vNodeData);

    if (this.currentComponentNode) {
      this.currentComponentNode.setTreeNonUpdatable();
    }
    this.lastNode = null;
  }

  openProjection(attrs: Props) {
    this.openFragment(attrs);
    const componentFrame = this.getComponentFrame();
    if (componentFrame) {
      const projectionNode = this.getOrCreateLastNode();
      // Static projections do not require resume metadata by themselves.
      if (!this.vnodeSegment && !this.contextSerializationRequired()) {
        (this.projectionNodes ||= []).push([projectionNode, componentFrame.componentNode]);
      } else {
        this.markVNodeRefForSerialization(projectionNode);
        // TODO: we should probably serialize only projection VNode
        if (!this.vnodeSegment) {
          this.addRoot(componentFrame.componentNode);
        } else {
          this.markVNodeRefForSerialization(componentFrame.componentNode);
        }
      }
      componentFrame.projectionDepth++;
    }
  }

  closeProjection() {
    const componentFrame = this.getComponentFrame();
    if (componentFrame) {
      componentFrame.projectionDepth--;
    }
    this.closeFragment();
  }

  /** Writes opening data to vNodeData for component boundaries */
  openComponent(attrs: Props) {
    this.openFragment(attrs);
    this.currentComponentNode = this.getOrCreateLastNode();
    this.componentStack.push(new SsrComponentFrame(this.currentComponentNode));
  }

  /**
   * Returns the current component frame.
   *
   * @param projectionDepth - How many levels of projection to skip. This is needed when projections
   *   are nested inside other projections we need to have a way to read from a frame above.
   * @returns
   */
  getComponentFrame(projectionDepth: number = 0): ISsrComponentFrame | null {
    const length = this.componentStack.length;
    const idx = length - projectionDepth - 1;
    return idx >= 0 ? this.componentStack[idx] : null;
  }

  getParentComponentFrame(): ISsrComponentFrame | null {
    const localProjectionDepth = this.getComponentFrame()?.projectionDepth || 0;
    return this.getComponentFrame(localProjectionDepth);
  }

  /** Writes closing data to vNodeData for component boundaries and emit unclaimed projections inline */
  async closeComponent() {
    const componentFrame = this.componentStack.pop()!;
    await this.emitUnclaimedProjectionForComponent(componentFrame);
    this.closeFragment();
    this.currentComponentNode = this.currentComponentNode?.parentComponent || null;
  }

  private async emitUnclaimedProjectionForComponent(
    componentFrame: ISsrComponentFrame
  ): Promise<void> {
    if (componentFrame.slots.length === 0) {
      return;
    }

    this.openElement(QTemplate, null, QTemplateProps, null);

    const scopedStyleId = componentFrame.projectionScopedStyle;
    for (let i = 0; i < componentFrame.slots.length; i += 2) {
      const slotName = componentFrame.slots[i] as string;
      const children = componentFrame.slots[i + 1] as JSXOutput;

      if (this.vnodeSegment) {
        this.markVNodeRefForSerialization(componentFrame.componentNode);
      }
      this.openFragment(
        isDev
          ? {
              [DEBUG_TYPE]: VirtualType.Projection,
              [QSlotParent]: componentFrame.componentNode.id,
              [QSlot]: slotName,
            }
          : { [QSlotParent]: componentFrame.componentNode.id, [QSlot]: slotName }
      );
      const lastNode = this.getOrCreateLastNode();
      lastNode.vnodeData[0] |= VNodeDataFlag.SERIALIZE;
      componentFrame.componentNode.setProp(slotName, lastNode.id);
      // Use projectionComponentFrame so that Slots can find their projections from the correct parent
      await this.renderJSX(children, {
        currentStyleScoped: scopedStyleId,
        parentComponentFrame: componentFrame.projectionComponentFrame,
      });
      this.closeFragment();
    }

    this.closeElement();
  }

  /** Write a text node with correct escaping. Save the length of the text node in the vNodeData. */
  textNode(text: string) {
    this.write(escapeHTML(text));
    vNodeData_addTextSize(this.currentElementFrame!.vNodeData, text.length);
    this.lastNode = null;
  }

  htmlNode(rawHtml: string) {
    this.write(rawHtml);
  }

  commentNode(text: string) {
    this.write('<!--' + escapeHTML(text) + '-->');
  }

  addRoot(obj: unknown) {
    if (this.$noMoreRoots$) {
      const rootId = this.serializationCtx.$hasRootId$(obj);
      return rootId;
    }
    return this.serializationCtx.$addRoot$(obj);
  }

  getOrCreateLastNode(): ISsrNode {
    if (!this.lastNode) {
      const currentFrame = this.currentElementFrame!;
      const elementIndex = currentFrame.depthFirstElementIdx + 1;
      const refBase =
        currentFrame.refBase ??
        (this.vnodeSegment
          ? getSegmentVNodeRefId(this.vnodeSegment, elementIndex)
          : elementIndex + this.vNodeDataOffset);
      this.lastNode = vNodeData_createSsrNodeReference(
        this.currentComponentNode,
        currentFrame.vNodeData,
        refBase,
        this.cleanupQueue,
        currentFrame.currentFile
      );
    }
    return this.lastNode!;
  }

  addUnclaimedProjection(frame: ISsrComponentFrame, name: string, children: JSXChildren): void {
    // With inline emission, just add the children back to the frame's slots
    // They will be emitted when the component closes
    frame.slots.push(name, children);
  }

  private $processInjectionsFromManifest$(): void {
    const injections = this.resolvedManifest.manifest.injections;
    if (!injections) {
      return;
    }

    for (let i = 0; i < injections.length; i++) {
      const injection = injections[i];

      const jsxNode = _jsxSplit(injection.tag, null, injection.attributes || {}, null, 0, null);
      if (injection.location === 'head') {
        this.additionalHeadNodes.push(jsxNode);
      } else {
        this.additionalBodyNodes.push(jsxNode);
      }
    }
  }

  $appendStyle$(content: string, styleId: string, host: ISsrNode, scoped: boolean): void {
    if (scoped) {
      const componentFrame = this.getComponentFrame(0)!;
      componentFrame.scopedStyleIds.add(styleId);
      const scopedStyleIds = convertStyleIdsToString(componentFrame.scopedStyleIds);
      this.setHostProp(host, QScopedStyle, scopedStyleIds);
    }

    if (!this.styleIds.has(styleId)) {
      this.styleIds.add(styleId);
      if (this.currentElementFrame?.elementName === 'html') {
        this.additionalHeadNodes.push(
          _jsxSorted(
            'style',
            null,
            { dangerouslySetInnerHTML: content, [QStyle]: styleId },
            null,
            0,
            styleId
          )
        );
      } else {
        this._styleNode(styleId, content);
      }
    }
  }

  private _styleNode(styleId: string, content: string) {
    this.openElement('style', null, {
      [QStyle]: styleId,
    });
    this.write(content);
    this.closeElement();
  }

  $deferRootPlaceholder$(scriptNode: JSXNodeInternal<string>): boolean {
    // At the document root a placeholder `<script>` would be an illegal child of `<html>`, so defer
    // it into `<head>` instead.
    if (this.isHtml && this.currentElementFrame?.elementName === 'html') {
      this.additionalHeadNodes.push(scriptNode);
      return true;
    }
    return false;
  }

  ////////////////////////////////////

  private emitContainerData(): ValueOrPromise<void> {
    const isStreamingDisabled =
      (this.renderOptions as RenderToStreamOptions).streaming?.inOrder?.strategy === 'disabled';
    const shouldFlushShell =
      !isStreamingDisabled ||
      (__EXPERIMENTAL__.pendingBoundary && this.outOfOrderStreaming && this.outOfOrderUsed);
    // TODO first emit state, then only emit slots where the parent is serialized (so they could rerender)
    return maybeThen(
      maybeThen(shouldFlushShell ? this.streamHandler.flush() : undefined, () =>
        this.resolvePromiseAttributes()
      ),
      () => {
        this.$containerState$ = SSRContainerState.DataStreamStarted;
        this.retainContextRoots();
        this.$noScriptHere$++;
        return maybeThen(this.emitStateData(), () => {
          this.$noScriptHere$--;
          this.drainScriptUnsafeEmits();
          this.$noMoreRoots$ = true;
          return maybeThen(this.emitRestStateData(), () => this.emitOutOfOrderSegmentsAndData());
        });
      }
    );
  }

  private emitRestStateData(): void {
    this.emitVNodeData();
    this.emitDelayedOutOfOrderSegmentVNodeData();
    if (!isDev) {
      preloaderPost(this, this.renderOptions, this.$serverData$?.nonce);
    }
    this.emitSyncFnsData();
    this.emitPatchDataIfNeeded();
    this.emitExecutorIfNeeded();
    this.emitQwikLoaderAtBottomIfNeeded();
  }

  private emitDelayedOutOfOrderSegmentVNodeData(): void {
    if (!__EXPERIMENTAL__.pendingBoundary || !this.outOfOrderStreaming || !this.outOfOrderUsed) {
      return;
    }
    for (let i = 0; i < this.outOfOrderSegments.length; i++) {
      const segment = this.outOfOrderSegments[i];
      if (segment.$outOfOrderState$ === OutOfOrderSegmentState.EarlyFinalized) {
        segment.$emitDelayedOutOfOrderVNodeData$();
        i--;
      }
    }
  }

  private emitOutOfOrderSegmentsAndData(): ValueOrPromise<void> {
    if (!__EXPERIMENTAL__.pendingBoundary || !this.outOfOrderStreaming || !this.outOfOrderUsed) {
      return;
    }
    this.emitOutOfOrderExecutorIfNeeded();

    return maybeThen(this.streamHandler.flush(), async () => {
      this.$markRootContainerReady$();
      if (this.outOfOrderPendingSegments.length) {
        // A failed segment must not tear down state its siblings still read.
        const settled = await Promise.allSettled(this.outOfOrderPendingSegments);
        this.drainCleanupQueue();
        const failed = settled.find((result) => result.status === 'rejected');
        if (failed) {
          throw failed.reason;
        }
      }
      this.writeScript(
        {
          type: 'text/javascript',
          nonce: this.renderOptions.serverData?.nonce,
          [QInstanceAttr]: this.$instanceHash$,
          [QStateStreamAttr]: 'done',
        },
        'qO(0)'
      );
    });
  }

  /**
   * Serialize the vNodeData into a string and emit it as a script tag.
   *
   * ## Encoding:
   *
   * - Alphabetical characters are text node lengths.
   * - Numbers are element counts.
   * - `{` is start of virtual node.
   * - `}` is end of virtual node.
   * - `~` Store as reference for data deserialization.
   * - `!"#$%&'()*+'-./` are separators (sequential characters in ASCII table)
   *
   * Attribute and separators encoding described here:
   * `packages/qwik/src/core/v2/shared/vnode-data-types.ts`
   *
   * NOTE: Not every element will need vNodeData. So we need to encode how many elements should be
   * skipped. By choosing different separators we can encode different numbers of elements to skip.
   */
  emitVNodeData(segmentId?: string) {
    this.$getRootContainer$().markVNodeDataOwnerEmitted(segmentId);
    if (!segmentId && !this.serializationCtx.$roots$.length && !this.hasVNodeRefsForSerialization) {
      return;
    }
    this.writeVNodeDataScript(segmentId, this.vNodeDatas.entries());
  }

  protected writeVNodeDataScript(
    segmentId: string | undefined,
    entries: Iterable<[number, VNodeData]>,
    patch = false
  ): void {
    if (__EXPERIMENTAL__.binaryState) {
      this.emitBinaryVNodeDataScript(segmentId, entries, patch);
    } else {
      this.emitVNodeDataScript(segmentId, entries, patch);
    }
    if (patch && !segmentId) {
      this.emitInlineScript(
        'document.qProcessVNodeDataPatch&&document.qProcessVNodeDataPatch(document.currentScript.previousElementSibling)'
      );
    }
  }

  private openVNodeDataScript(segmentId: string | undefined, patch: boolean): void {
    const attrs: Props = { type: 'qwik/vnode' };
    if (isDev && this.$hmrTargets$ && !patch) {
      attrs[QHmrAttr] = hmrQrl();
      const targets: SSRWriteChunk[] = ['['];
      for (const [file, rootIds] of this.$hmrTargets$) {
        if (targets.length > 1) {
          targets.push(',');
        }
        targets.push('[', JSON.stringify(file), ',[');
        let separator = '';
        for (const id of rootIds) {
          targets.push(separator, id);
          separator = ',';
        }
        targets.push(']]');
      }
      targets.push(']');
      attrs[QHmrTargets] = targets;
    }
    if (__EXPERIMENTAL__.pendingBoundary && this.outOfOrderStreaming && segmentId) {
      attrs[QPendingResolved] = segmentId;
    }
    if (patch) {
      attrs[QStatePatchAttr] = true;
    }
    this.openScript(attrs);
  }

  /**
   * Writes the vnode data as a binary state stream of its own: one root, the array of tokens
   * `BINARY_VNODE_CODES` describes. The tokens are written last first, so that the reader, which
   * reads backwards, gets them in document order.
   */
  protected emitBinaryVNodeDataScript(
    segmentId: string | undefined,
    entries: Iterable<[number, VNodeData]>,
    patch = false
  ): void {
    const tokens: (number | string)[] = [];
    // A segment's root ids are its own; the text format maps them when the segment is written out.
    const rootIdMap = this.vnodeSegment ? this.getSegmentRootIdMap() : null;
    let lastElementIdx = 0;
    let previousRootId = 0;
    const previousRootIdByCode: number[] = [];
    const pushAttrs = (attrs: Props) =>
      this.forEachVNodeAttr(attrs, (key, value, isRootRef) => {
        const codeIndex = BINARY_VNODE_CODE_INDEXES.get(key) ?? BINARY_VNODE_CODES.length;
        tokens.push((codeIndex + BinaryVNodeOther.FirstCode) * 4 + BinaryVNodeKind.Other);
        if (codeIndex === BINARY_VNODE_CODES.length) {
          tokens.push(key);
        }
        if (typeof value === 'string') {
          tokens.push(value);
          return;
        }
        if (isRootRef && rootIdMap) {
          value = rootIdMap[value] ?? value;
        }
        // Root ids come in interleaved runs; the closer base keeps the distances small.
        const sameCodeBase = previousRootIdByCode[codeIndex] ?? 0;
        const isSameCodeBase = Math.abs(value - sameCodeBase) < Math.abs(value - previousRootId);
        const distance = value - (isSameCodeBase ? sameCodeBase : previousRootId);
        const zigzag = distance >= 0 ? distance * 2 : -distance * 2 - 1;
        tokens.push(zigzag * 2 + (isSameCodeBase ? 1 : 0));
        previousRootId = previousRootIdByCode[codeIndex] = value;
      });
    // eslint-disable-next-line qwik-local/loop-style -- entries is an iterator
    for (const [elementIdx, vNodeData] of entries) {
      const flags = vNodeData[0];
      const isReferenced = flags & VNodeDataFlag.REFERENCE ? 1 : 0;
      // Paired with serialize.ts's INERT gate: drop the vnode path AND the state root together.
      const hasRecord =
        !(flags & VNodeDataFlag.INERT) &&
        flags & (VNodeDataFlag.TEXT_DATA | VNodeDataFlag.VIRTUAL_NODE | VNodeDataFlag.ELEMENT_NODE);
      if (!(flags & VNodeDataFlag.SERIALIZE) || !(hasRecord || isReferenced)) {
        continue;
      }
      tokens.push(
        ((elementIdx - lastElementIdx) * 2 + isReferenced) * 4 + BinaryVNodeKind.ElementStart
      );
      lastElementIdx = elementIdx;
      if (hasRecord) {
        this.pushBinaryVNodeTokens(vNodeData, tokens, pushAttrs);
      }
    }
    this.openVNodeDataScript(segmentId, patch);
    const writer = new BinaryStateWriter(
      { $stringEnds$: new Map(), $length$: 0 },
      (text) => this.write(text),
      BINARY_VNODE_PREFIX
    );
    for (let i = tokens.length - 1; i >= 0; i--) {
      const token = tokens[i];
      if (typeof token === 'number') {
        writer.$number$(token);
      } else {
        writer.$string$(token);
      }
    }
    writer.$endArray$(0, tokens.length);
    writer.$endArray$(0, 1);
    writer.$finish$();
    this.closeScript();
  }

  private pushBinaryVNodeTokens(
    vNodeData: VNodeData,
    tokens: (number | string)[],
    pushAttrs: (attrs: Props) => void
  ): void {
    const attrsStack: (Props | null)[] = [];
    let fragmentAttrs: Props | null = null;
    let depth = 0;
    const closeVirtual = () => {
      if (fragmentAttrs) {
        pushAttrs(fragmentAttrs);
        fragmentAttrs = attrsStack.pop()!;
      }
      depth--;
      tokens.push(BinaryVNodeOther.CloseVirtual * 4 + BinaryVNodeKind.Other);
    };
    for (let i = 1; i < vNodeData.length; i++) {
      const value = vNodeData[i];
      if (typeof value === 'object' && value !== null) {
        attrsStack.push(fragmentAttrs);
        fragmentAttrs = value;
      } else if (value === OPEN_FRAGMENT) {
        depth++;
        tokens.push(BinaryVNodeOther.OpenVirtual * 4 + BinaryVNodeKind.Other);
      } else if (value === CLOSE_FRAGMENT) {
        closeVirtual();
      } else if (value === WRITE_ELEMENT_ATTRS) {
        // As in the text format, empty element attributes stay current until the next close.
        if (fragmentAttrs && !isObjectEmpty(fragmentAttrs)) {
          pushAttrs(fragmentAttrs);
          fragmentAttrs = attrsStack.pop()!;
        }
      } else if (value < 0) {
        tokens.push(-value * 4 + BinaryVNodeKind.ElementCount);
      } else {
        tokens.push(value * 4 + BinaryVNodeKind.TextLength);
      }
    }
    // Fragments around `<body>` are never closed; close them here, as the text format does.
    while (depth > 0) {
      closeVirtual();
    }
  }

  protected emitVNodeDataScript(
    segmentId: string | undefined,
    entries: Iterable<[number, VNodeData]>,
    patch = false
  ) {
    this.openVNodeDataScript(segmentId, patch);
    const vNodeAttrsStack: Props[] = [];
    let lastSerializedIdx = 0;

    // eslint-disable-next-line qwik-local/loop-style -- we want to keep the for..of loop for better readability here
    for (const [elementIdx, vNode] of entries) {
      const flag = vNode[0];
      if (flag & VNodeDataFlag.SERIALIZE) {
        lastSerializedIdx = this.emitVNodeSeparators(lastSerializedIdx, elementIdx);
        if (flag & VNodeDataFlag.REFERENCE) {
          this.write(VNodeDataSeparator.REFERENCE_CH);
        }
        // Paired with serialize.ts's INERT gate: drop the vnode path AND the state root together.
        if (
          !(flag & VNodeDataFlag.INERT) &&
          flag & (VNodeDataFlag.TEXT_DATA | VNodeDataFlag.VIRTUAL_NODE | VNodeDataFlag.ELEMENT_NODE)
        ) {
          let fragmentAttrs: Props | null = null;
          /**
           * We keep track of how many virtual open/close fragments we have seen so far. Normally we
           * should not have to do it, but if you put a fragment around `<body>` tag than we start
           * emitting before `<body/>` close tag. This means that the system did not get a chance to
           * insert the close fragment. So we just assume that there will be nothing else and
           * auto-close.
           */
          let depth = 0;
          for (let i = 1; i < vNode.length; i++) {
            const value = vNode[i];
            if (typeof value === 'object' && value !== null) {
              vNodeAttrsStack.push(fragmentAttrs!);
              fragmentAttrs = value;
            } else if (value === OPEN_FRAGMENT) {
              depth++;
              this.write(VNodeDataChar.OPEN_CHAR);
            } else if (value === CLOSE_FRAGMENT) {
              // write out fragment attributes
              if (fragmentAttrs) {
                this.writeFragmentAttrs(fragmentAttrs);
                fragmentAttrs = vNodeAttrsStack.pop()!;
              }
              depth--;
              this.write(VNodeDataChar.CLOSE_CHAR);
            } else if (value === WRITE_ELEMENT_ATTRS) {
              // this is executed only for VNodeDataFlag.ELEMENT_NODE and written as `||some encoded attrs here||`
              if (fragmentAttrs && !isObjectEmpty(fragmentAttrs)) {
                // double `|` to handle the case when the separator character is also at the beginning or end of the string
                this.write(VNodeDataChar.SEPARATOR_CHAR);
                this.write(VNodeDataChar.SEPARATOR_CHAR);
                this.writeFragmentAttrs(fragmentAttrs);
                this.write(VNodeDataChar.SEPARATOR_CHAR);
                this.write(VNodeDataChar.SEPARATOR_CHAR);
                fragmentAttrs = vNodeAttrsStack.pop()!;
              }
            } else if (value >= 0) {
              // Text nodes get encoded as alphanumeric characters.
              this.write(encodeAsAlphanumeric(value));
            } else {
              // Element counts get encoded as numbers.
              this.write(String(0 - value));
            }
          }
          while (depth-- > 0) {
            if (fragmentAttrs) {
              this.writeFragmentAttrs(fragmentAttrs);
              fragmentAttrs = vNodeAttrsStack.pop()!;
            }
            this.write(VNodeDataChar.CLOSE_CHAR);
          }
        }
      }
    }
    this.closeScript();
  }

  $retainForResume$(node: ISsrNode | null | undefined): number | undefined {
    if (node) {
      const id = this.addRoot(node);
      this.markVNodeRefForSerialization(node);
      return id;
    }
  }

  private markVNodeRefForSerialization(node: ISsrNode | null | undefined): void {
    if (node) {
      this.hasVNodeRefsForSerialization = true;
      node.vnodeData[0] |= VNodeDataFlag.SERIALIZE | VNodeDataFlag.REFERENCE;
    }
  }

  private markVNodeDataOwnerEmitted(segmentId?: string): void {
    if (!__EXPERIMENTAL__.pendingBoundary || !this.outOfOrderStreaming) {
      return;
    }
    (this.emittedVNodeDataOwners ||= new Set()).add(segmentId);
  }

  isVNodeDataOwnerEmitted(owner: VNodeDataOwner): boolean {
    return this.emittedVNodeDataOwners?.has(owner) === true;
  }

  protected getVNodeDataOwnerFromNodeId(id: string): { owner: VNodeDataOwner; localIndex: number } {
    const refBase = parseInt(id, 10);
    if (refBase >= 0) {
      return { owner: undefined, localIndex: refBase };
    }
    const pair = -refBase - 1;
    const diagonal = getSegmentRefDiagonal(pair);
    const diagonalStart = (diagonal * (diagonal + 1)) / 2;
    const localIndex = pair - diagonalStart;
    const segmentIndex = diagonal - localIndex;
    return { owner: String(segmentIndex + 1), localIndex };
  }

  protected getSubscriptionSegmentId(effect: EffectSubscription): number | undefined {
    const consumer = effect.consumer;
    const signal = isSignal(consumer)
      ? (consumer as SignalImpl & { $hostElement$?: HostElement })
      : null;
    const host = isTask(consumer) ? consumer.$el$ : signal ? signal.$hostElement$ : consumer;
    if (host instanceof SsrNode) {
      const owner = this.getVNodeDataOwnerFromNodeId(host.id).owner;
      if (owner !== undefined) {
        return Number(owner);
      }
      // Deferred content can reuse a host reserved in the shell.
      if (consumer instanceof SsrNode && this.vnodeSegment) {
        return Number(this.vnodeSegment);
      }
    }
    const owner = signal?.$container$;
    return owner instanceof SSRContainer && owner.vnodeSegment
      ? Number(owner.vnodeSegment)
      : undefined;
  }

  /**
   * Calls `emit` for every attribute the client needs, with its resolved value. An empty value is a
   * `q:props` the client cannot diff; a render function without a root is sent as its hash.
   */
  private forEachVNodeAttr(
    fragmentAttrs: Props,
    emit: (key: string, value: string | number, isRootRef: boolean) => void
  ): void {
    for (const key in fragmentAttrs) {
      const rawValue = fragmentAttrs[key];
      if (key === ELEMENT_ID && typeof rawValue === 'number') {
        emit(key, this.getGlobalElementId(rawValue), false);
      } else if (typeof rawValue === 'string') {
        emit(key, rawValue, false);
      } else {
        const rootId = this.addRoot(rawValue);
        if (rootId !== undefined) {
          emit(key, rootId, true);
        } else if (key === OnRenderProp) {
          emit(
            key,
            VNodeDataChar.RENDER_HASH_PREFIX_CHAR + (rawValue as QRLInternal).$hash$,
            false
          );
        } else if (key === ELEMENT_PROPS) {
          const varProps = _getVarProps(rawValue as Props);
          if (varProps && !isObjectEmpty(varProps)) {
            emit(key, '', false);
          }
        }
      }
    }
  }

  /** Inside a segment, element ids are local root ids that map to the container's root ids. */
  private getGlobalElementId(elementId: number): number {
    if (elementId >= 0) {
      return elementId;
    }
    const pair = -elementId - 1;
    const diagonal = getSegmentRefDiagonal(pair);
    const localRootId = pair - (diagonal * (diagonal + 1)) / 2;
    const segmentId = diagonal - localRootId + 1;
    const globalId = this.getSegmentRootIdMap(segmentId)[localRootId];
    if (globalId === undefined) {
      throw qError(QError.serializeErrorMissingRootId, [
        `segment ${segmentId} root ${localRootId}`,
      ]);
    }
    return globalId;
  }

  private writeFragmentAttrs(fragmentAttrs: Props): void {
    this.forEachVNodeAttr(fragmentAttrs, (key, value, isRootRef) => {
      const code = VNODE_ATTR_CODES.get(key);
      let encodeValue: ((value: string) => string) | null = null;
      if (code === undefined) {
        encodeValue = encodeURI;
        this.write(VNodeDataChar.SEPARATOR_CHAR);
        this.write(encodeVNodeDataString(encodeVNodeDataKey(key)));
        this.write(VNodeDataChar.SEPARATOR_CHAR);
      } else {
        this.write(code);
        if (code === VNodeDataChar.KEY_CHAR || code === VNodeDataChar.SLOT_CHAR) {
          encodeValue = encodeVNodeDataKey;
        }
      }
      if (isRootRef) {
        this.writeRootRef(value as number);
        return;
      }
      const text = String(value);
      if (code === VNodeDataChar.RENDER_FN_CHAR) {
        // `_` followed by the encoded hash
        this.write(text[0] + encodeVNodeDataString(encodeVNodeDataKey(text.slice(1))));
        return;
      }
      const encodedValue = encodeVNodeDataString(encodeValue ? encodeValue(text) : text);
      if (encodeValue && encodedValue !== text) {
        // add separator only before and after the encoded value
        this.write(VNodeDataChar.SEPARATOR_CHAR);
        this.write(encodedValue);
        this.write(VNodeDataChar.SEPARATOR_CHAR);
      } else {
        this.write(text);
      }
    });
  }

  private emitStateData(): ValueOrPromise<void> {
    // eagerResume signals become roots when the qidle QRL captures are serialized
    if (!this.serializationCtx.$roots$.length && !this.serializationCtx.$eagerResume$.size) {
      return;
    }

    const attrs = this.stateScriptAttrs();
    if (__EXPERIMENTAL__.pendingBoundary && this.outOfOrderStreaming && this.outOfOrderUsed) {
      attrs[QStateStreamAttr] = true;
    }

    this.openScript(attrs);
    this.serializationCtx.$setWriter$(this.writer);
    if (__EXPERIMENTAL__.binaryState) {
      return maybeThen(serializeBinaryState(this.serializationCtx), () => {
        this.closeScript();
      });
    }
    return maybeThen(this.serializationCtx.$serialize$(), () => {
      this.closeScript();
    });
  }

  /** Add q-d:qidle attribute to eagerly resume some state if needed */
  protected stateScriptAttrs(): Props {
    const attrs: Props = { type: 'qwik/state', [QInstanceAttr]: this.$instanceHash$ };
    const eagerResume = this.serializationCtx.$eagerResume$;
    if (eagerResume.size > 0) {
      attrs['q-d:qidle'] = _resumeRootsQrl([...eagerResume]);
    }
    return attrs;
  }

  protected emitSyncFnsData(append = false) {
    const fns = this.serializationCtx.$syncFns$;
    const start = append ? this.emittedSyncFnCount : 0;
    if (fns.length > start) {
      const scriptAttrs: Record<string, string> = { 'q:func': 'qwik/json' };
      if (this.renderOptions.serverData?.nonce) {
        scriptAttrs['nonce'] = this.renderOptions.serverData.nonce;
      }
      this.openScript(scriptAttrs);
      if (append) {
        const qFuncsExpr = Q_FUNCS_PREFIX.replace('HASH', this.$instanceHash$).slice(0, -1);
        this.write(`(${qFuncsExpr}||(${qFuncsExpr}=[])).push(`);
      } else {
        this.write(Q_FUNCS_PREFIX.replace('HASH', this.$instanceHash$));
      }
      if (!append) {
        this.write(BRACKET_OPEN);
      }
      this.writeArray(fns, COMMA, append ? start : 0);
      if (!append) {
        this.write(BRACKET_CLOSE);
      }
      if (append) {
        this.write(')');
      }
      this.closeScript();
      this.emittedSyncFnCount = fns.length;
    }
  }

  emitPatchDataIfNeeded(): void {
    if (this.backpatchMap.size === 0) {
      return;
    }
    const patches: (string | number | boolean | null)[] = [];
    // TODO(eb): create backpatch sorted instead of sorting here
    const sortedBackpatches = [...this.backpatchMap.entries()].sort(
      ([a], [b]) => Number(a) - Number(b)
    );
    for (let entryIdx = 0; entryIdx < sortedBackpatches.length; entryIdx++) {
      const [elementIndex, backpatchEntries] = sortedBackpatches[entryIdx];
      for (let i = 0; i < backpatchEntries.length; i++) {
        const backpatchEntry = backpatchEntries[i];
        patches.push(
          elementIndex,
          backpatchEntry.attrName,
          isSignal(backpatchEntry.value)
            ? (backpatchEntry.value as unknown as SignalImpl<string>).untrackedValue
            : (backpatchEntry.value as string)
        );
      }
    }

    this.backpatchMap.clear();

    this.isBackpatchExecutorEmitted = true;
    const scriptAttrs: Record<string, string> = { type: ELEMENT_BACKPATCH_DATA };
    if (this.renderOptions.serverData?.nonce) {
      scriptAttrs['nonce'] = this.renderOptions.serverData.nonce;
    }
    this.writeScript(scriptAttrs, JSON.stringify(patches).replaceAll('<', '\\u003C'));
  }

  emitBackpatchDataAndExecutorIfNeeded(): void {
    if (this.backpatchMap.size === 0) {
      return;
    }
    this.emitPatchDataIfNeeded();
    this.emitExecutorIfNeeded();
  }

  private emitExecutorIfNeeded(): void {
    if (!this.isBackpatchExecutorEmitted) {
      return;
    }
    this.isBackpatchExecutorEmitted = false;

    const scriptAttrs: Record<string, string> = { type: 'text/javascript' };
    if (this.renderOptions.serverData?.nonce) {
      scriptAttrs['nonce'] = this.renderOptions.serverData.nonce;
    }

    const backpatchScript = getQwikBackpatchExecutorScript({ debug: isDev });
    this.writeScript(scriptAttrs, backpatchScript);
  }

  emitOutOfOrderExecutorIfNeeded(): void {
    if (
      !__EXPERIMENTAL__.pendingBoundary ||
      !this.outOfOrderStreaming ||
      !this.outOfOrderUsed ||
      this.isOutOfOrderExecutorEmitted
    ) {
      return;
    }
    this.isOutOfOrderExecutorEmitted = true;
    this.writeScript(
      { type: 'text/javascript', nonce: this.renderOptions.serverData?.nonce },
      getQwikOutOfOrderExecutorScript({ debug: isDev })
    );
  }

  emitErrorSwapExecutorIfNeeded(): void {
    if (!__EXPERIMENTAL__.catchBoundary || this.isErrorSwapExecutorEmitted) {
      return;
    }
    this.isErrorSwapExecutorEmitted = true;
    this.emitInlineScript(getQwikErrorSwapExecutorScript({ debug: isDev }));
  }

  // Root containers emit qErr inline at the swap site; only segment containers defer ids.
  $registerErrorSwap$(_boundaryId: number): void {}

  emitInlineScript(script: string): void {
    const scriptAttrs: Record<string, string> = { type: 'text/javascript' };
    if (this.renderOptions.serverData?.nonce) {
      scriptAttrs['nonce'] = this.renderOptions.serverData.nonce;
    }
    this.writeScript(scriptAttrs, script);
  }

  writeScript(attrs: Props, body?: string): void {
    this.openScript(attrs);
    if (body) {
      this.write(body);
    }
    this.closeScript();
  }

  protected openScript(attrs: Props): void {
    this.write('<script');
    this.writeAttrs('script', attrs, true, null, null, true);
    this.write(GT);
  }

  protected closeScript(): void {
    this.write('</script>');
  }

  emitPreloaderPre() {
    if (!isDev) {
      preloaderPre(this, this.renderOptions.preloader, this.renderOptions.serverData?.nonce);
    }
  }

  isStatic(): boolean {
    return (
      !(__EXPERIMENTAL__.pendingBoundary && this.outOfOrderStreaming && this.outOfOrderUsed) &&
      this.serializationCtx.$eventQrls$.size === 0
    );
  }

  emitQwikLoaderAtTopIfNeeded() {
    if (this.qlInclude === QwikLoaderInclude.Module) {
      this.qlInclude = QwikLoaderInclude.Done;
      // always emit the preload+import. It will probably be used at some point on the site
      const qwikLoaderBundle = this.$buildBase$ + this.resolvedManifest.manifest.qwikLoader!;
      const linkAttrs: Record<string, string> = { rel: 'modulepreload', href: qwikLoaderBundle };
      const nonce = this.renderOptions.serverData?.nonce;
      if (nonce) {
        linkAttrs['nonce'] = nonce;
      }
      this.openElement('link', null, linkAttrs);
      this.closeElement();
      // WebKit can defer async module scripts during a held stream.
      this.emitInlineScript(
        `import(new URL(${JSON.stringify(qwikLoaderBundle).replaceAll('<', '\\u003C')},document.baseURI).href)`
      );
    }
  }

  emitQwikLoaderInline() {
    this.qlInclude = QwikLoaderInclude.Done;
    // if at the end, only include when snapshot is not static
    const qwikLoaderScript = getQwikLoaderScript({ debug: this.renderOptions.debug });
    // module + async lets it run asap without waiting for DOM, even when inline
    const scriptAttrs: Record<string, string | boolean> = {
      id: 'qwikloader',
      async: true,
      type: 'module',
    };
    if (this.renderOptions.serverData?.nonce) {
      scriptAttrs['nonce'] = this.renderOptions.serverData.nonce;
    }
    this.writeScript(scriptAttrs, qwikLoaderScript);
  }

  private emitQwikLoaderAtBottomIfNeeded() {
    if (!this.isStatic()) {
      if (this.qlInclude !== QwikLoaderInclude.Done) {
        this.emitQwikLoaderInline();
      }
      // emit the used events so the loader can subscribe to them
      this.emitNewQwikEvents(true);
    }
  }

  protected emitNewQwikEvents(includeContainerReady = false, removeScript = false) {
    const qwikEventItems: string[] = [];
    for (const eventName of this.serializationCtx.$eventNames$) {
      if (!this.emittedQwikEventNames.has(eventName)) {
        this.emittedQwikEventNames.add(eventName);
        qwikEventItems.push(JSON.stringify(eventName));
      }
    }
    if (includeContainerReady) {
      qwikEventItems.push(`${QwikEvContainerReady}`, JSON.stringify(this.$instanceHash$));
    }
    this.emitQwikEvents(qwikEventItems, removeScript);
  }

  private emitQwikEvents(qwikEventItems: string[], removeScript = false) {
    if (qwikEventItems.length > 0) {
      // TODO fix qwikloader so it handles qvisible added after init
      // const scriptAttrs = ['async', true, 'type', 'module'];
      const scriptAttrs: Record<string, string> = {};
      const nonce = this.renderOptions.serverData?.nonce;
      if (nonce) {
        scriptAttrs['nonce'] = nonce;
      }
      this.openScript(scriptAttrs);
      this.write(`(window._qwikEv||(window._qwikEv=[])).push(`);
      this.writeArray(qwikEventItems, COMMA);
      this.write(PAREN_CLOSE);
      if (removeScript) {
        // Inside the app's elements, so it must not stay in their DOM
        this.write(';document.currentScript.remove()');
      }
      this.closeScript();
    }
  }

  // Keep in sync with process-vnode-data.unit.ts
  private emitVNodeSeparators(lastSerializedIdx: number, elementIdx: number): number {
    let skipCount = elementIdx - lastSerializedIdx;
    // console.log('emitVNodeSeparators', lastSerializedIdx, elementIdx, skipCount);
    while (skipCount != 0) {
      if (skipCount >= 8192) {
        this.write(VNodeDataSeparator.ADVANCE_8192_CH);
        skipCount -= 8192;
      } else {
        skipCount & 4096 && this.write(VNodeDataSeparator.ADVANCE_4096_CH);
        skipCount & 2048 && this.write(VNodeDataSeparator.ADVANCE_2048_CH);
        skipCount & 1024 && this.write(VNodeDataSeparator.ADVANCE_1024_CH);
        skipCount & 512 && this.write(VNodeDataSeparator.ADVANCE_512_CH);
        skipCount & 256 && this.write(VNodeDataSeparator.ADVANCE_256_CH);
        skipCount & 128 && this.write(VNodeDataSeparator.ADVANCE_128_CH);
        skipCount & 64 && this.write(VNodeDataSeparator.ADVANCE_64_CH);
        skipCount & 32 && this.write(VNodeDataSeparator.ADVANCE_32_CH);
        skipCount & 16 && this.write(VNodeDataSeparator.ADVANCE_16_CH);
        skipCount & 8 && this.write(VNodeDataSeparator.ADVANCE_8_CH);
        skipCount & 4 && this.write(VNodeDataSeparator.ADVANCE_4_CH);
        skipCount & 2 && this.write(VNodeDataSeparator.ADVANCE_2_CH);
        skipCount & 1 && this.write(VNodeDataSeparator.ADVANCE_1_CH);
        skipCount = 0;
      }
    }
    return elementIdx;
  }

  private createAndPushFrame(
    elementName: string,
    depthFirstElementIdx: number,
    currentFile?: string | null
  ) {
    let tagNesting: TagNesting = TagNesting.ANYTHING;
    if (isDev) {
      if (!this.currentElementFrame) {
        tagNesting = initialTag(elementName);
      } else {
        let frame: ElementFrame | null = this.currentElementFrame;
        const previousTagNesting = frame!.tagNesting;
        tagNesting = isTagAllowed(previousTagNesting, elementName);
        if (tagNesting === TagNesting.NOT_ALLOWED) {
          const frames: ElementFrame[] = [];
          while (frame) {
            frames.unshift(frame);
            frame = frame.parent;
          }
          const text: string[] = [];

          if (currentFile) {
            text.push(`Error found in file: ${currentFile}`);
          }

          text.push(
            `HTML rules do not allow '<${elementName}>' at this location.`,
            `  (The HTML parser will try to recover by auto-closing or inserting additional tags which will confuse Qwik when it resumes.)`,
            `  Offending tag: <${elementName}>`,
            `  Existing tag context:`
          );
          let indent = '    ';
          let lastName = '';
          for (let i = 0; i < frames.length; i++) {
            const frame = frames[i];
            const [name, example] = allowedContent(frame.tagNesting);
            text.push(
              `${indent}<${frame.elementName}>${
                lastName !== name ? ` [${name}]${example ? ` -> ${example}` : ''}` : ''
              }`
            );
            lastName = name;
            indent += ' ';
          }
          text.push(
            `${indent}<${elementName}> <= is not allowed as a child of ${
              allowedContent(previousTagNesting)[0]
            }.`
          );
          throw newTagError(text.join('\n'));
        }
      }
    }
    const frame: ElementFrame = {
      tagNesting,
      parent: this.currentElementFrame,
      elementName,
      depthFirstElementIdx,
      vNodeData: [VNodeDataFlag.NONE],
      currentFile: isDev ? currentFile || null : null,
      refBase: null,
    };
    this.currentElementFrame = frame;
    this.vNodeDatas.push(frame.vNodeData);
  }
  private popFrame() {
    const closingFrame = this.currentElementFrame!;
    this.currentElementFrame = closingFrame.parent;
    return closingFrame;
  }

  ////////////////////////////////////
  write(text: string) {
    this.size += text.length;
    this.writer.write(text);
  }

  writeRootRef(id: number) {
    this.size += String(id).length;
    this.writer.writeRootRef(id);
  }

  writeRootRefPath(path: number[]) {
    this.size += String(path[0]).length;
    this.writer.writeRootRefPath(path);
    for (let i = 1; i < path.length; i++) {
      this.size += 1 + String(path[i]).length;
    }
  }

  writeRootRefDelta(id: number, base: number) {
    const delta = id - base;
    this.size += String(delta).length;
    this.writer.writeRootRefDelta(id, base);
  }

  writeArray(array: string[], separator: string, start = 0) {
    for (let i = start; i < array.length; i++) {
      const element = array[i];
      if (i > start) {
        this.write(separator);
      }
      this.write(element);
    }
  }

  private writeAttrs(
    tag: string,
    attrs: Props,
    isConst: boolean,
    styleScopedId: string | null,
    currentFile: string | null,
    hasMovedCaptures: boolean
  ): string | undefined {
    let innerHTML: string | undefined = undefined;
    for (let key in attrs) {
      let value = attrs[key];
      if (isSSRUnsafeAttr(key)) {
        if (isDev) {
          throw qError(QError.unsafeAttr, [key]);
        }
        continue;
      }

      if (isHtmlAttributeAnEventName(key)) {
        value = _setEvent(this.serializationCtx, key, value, hasMovedCaptures);
      } else if (key === 'ref') {
        const lastNode = this.getOrCreateLastNode();
        if (isSignal(value)) {
          (value as SignalImpl<unknown>).$untrackedValue$ = new DomRef(lastNode);
          continue;
        } else if (typeof value === 'function') {
          value(new DomRef(lastNode));
          continue;
        } else if (value == null) {
          continue;
        } else {
          throw qError(QError.invalidRefValue, [currentFile]);
        }
      } else if (key === ITERATION_ITEM_SINGLE || key === ITERATION_ITEM_MULTI) {
        const rootId = this.addRoot(value);
        if (rootId === undefined) {
          continue;
        }
        value = typeof rootId === 'number' ? [rootId] : String(rootId);
      } else if (isSignal(value)) {
        const lastNode = this.getOrCreateLastNode();
        const signalData = new SubscriptionData({
          $scopedStyleIdPrefix$: styleScopedId,
          $isConst$: isConst,
        });
        const signal = value as Signal<unknown>;
        value = retryOnPromise(() =>
          this.trackSignalValue(signal, lastNode, key, signalData)
        ) as Promise<string>;
      }
      if (isPromise<string | boolean | null>(value)) {
        const lastNode = this.getOrCreateLastNode();
        this.addPromiseAttribute(value);
        value.then((resolvedValue) => {
          this.addBackpatchEntry(
            lastNode.id,
            key,
            serializeAttribute(key, resolvedValue, styleScopedId)
          );
        });
        continue;
      }
      if (key === dangerouslySetInnerHTML) {
        if (value) {
          innerHTML = String(value);
          key = QContainerAttr;
          value = QContainerValue.HTML;
        }
        // we can skip this attribute for a style node
        // because we skip materializing the style node
        if (tag === 'style') {
          continue;
        }
      } else if (isPreventDefault(key)) {
        addPreventDefaultEventToSerializationContext(this.serializationCtx, key);
      }
      if (tag === 'textarea' && key === 'value') {
        if (value && typeof value !== 'string') {
          if (isDev) {
            throw qError(QError.wrongTextareaValue, [currentFile, value]);
          }
          continue;
        }
        innerHTML = escapeHTML((value as string) || '');
        key = QContainerAttr;
        value = QContainerValue.TEXT;
      }

      const serializedValue = serializeAttribute(key, value, styleScopedId);
      if (serializedValue != null && serializedValue !== false) {
        this.write(SPACE);
        this.write(key);
        // write `true` (serialized to '') as a bare attribute
        if (!(value === true && serializedValue === '')) {
          this.write(ATTR_EQUALS_QUOTE);
          if (Array.isArray(serializedValue)) {
            this.writeEscapedChunks(serializedValue as SSRWriteChunk[]);
          } else {
            const strValue = escapeHTML(String(serializedValue));
            this.write(strValue);
          }
          this.write(QUOTE);
        }
      }
    }
    return innerHTML;
  }

  private writeEscapedChunks(chunks: SSRWriteChunk[]): void {
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (typeof chunk === 'string') {
        this.write(escapeHTML(chunk));
      } else if (typeof chunk === 'number') {
        this.writeRootRef(chunk);
      } else if ('base' in chunk) {
        this.writeRootRefDelta(chunk.id, chunk.base);
      } else {
        this.writeRootRefPath(chunk.path);
      }
    }
  }

  private addPromiseAttribute(promise: Promise<any>) {
    this.promiseAttributes ||= [];
    this.promiseAttributes.push(promise);
  }

  private async resolvePromiseAttributes() {
    if (this.promiseAttributes) {
      await Promise.all(this.promiseAttributes);
      this.promiseAttributes = null;
    }
  }
}

interface SegmentRootCommit {
  newRootStart: number;
  newRootLocalIds: number[];
  reusedRootIds?: Set<number>;
}

export class SSRSegmentContainer extends SSRContainer implements ISSRSegmentContainer {
  $outOfOrderState$ = OutOfOrderSegmentState.Rendering;
  $errorSwapIds$: number[] | null = null;
  private subscriptionPatchRecords: SubscriptionPatchRecord[] = [];
  private pendingVNodeDataPatches: PendingVNodeDataPatches | null = null;

  constructor(
    opts: SSRContainerOptions,
    public override $rootContainer$: SSRContainer
  ) {
    super(opts);
  }

  releaseSubscriptionRecords(): void {
    this.subscriptionPatchRecords.length = 0;
  }

  override $includesSegment$(ownerId: number | undefined): boolean {
    return ownerId === undefined || ownerId === Number(this.vnodeSegment);
  }

  $getSharedRef$(obj: unknown): SeenRef | undefined {
    return this.$rootContainer$.serializationCtx.getSeenRef(obj);
  }

  override nextOutOfOrderId(markUsed = true): number {
    return this.$rootContainer$.nextOutOfOrderId(markUsed);
  }

  override $registerErrorSwap$(boundaryId: number): void {
    (this.$errorSwapIds$ ||= []).push(boundaryId);
  }

  override emitErrorSwapExecutorIfNeeded(): void {
    this.$rootContainer$.emitErrorSwapExecutorIfNeeded();
  }

  override addRoot(obj: unknown) {
    // Reuse roots discovered while serializing the shell.
    if (
      this.$outOfOrderState$ === OutOfOrderSegmentState.EarlyFinalized &&
      this.$rootContainer$.serializationCtx.$hasRootId$(obj) !== undefined
    ) {
      return this.serializationCtx.$addRoot$(obj);
    }
    return super.addRoot(obj);
  }

  override $recordEffect$(
    producer: unknown,
    effect: EffectSubscription,
    prop: string | symbol | null = null,
    channel?: SubscriptionPatchChannel
  ): void {
    super.$recordEffect$(producer, effect, prop, channel);
    if (!__EXPERIMENTAL__.pendingBoundary) {
      return;
    }
    const ownerId = this.getSubscriptionSegmentId(effect);
    if (ownerId !== undefined) {
      effect.$ssrSegmentId$ = ownerId;
    }
    recordExternalRootEffect(
      this.serializationCtx,
      this.$rootContainer$.$storeProxyMap$,
      this.subscriptionPatchRecords,
      producer,
      effect,
      prop,
      channel
    );
  }

  async $finalizeOutOfOrderSegment$(
    segmentId: string,
    segment: SSROutOfOrderSegment
  ): Promise<{ html: string; scripts: string }> {
    const rootContainer = this.$rootContainer$;
    const rootReadyAtSegment = rootContainer.$isReadyForOOOS$();
    const segmentSerializationCtx = this.serializationCtx;
    const streamedRootCount = rootContainer.serializationCtx.$roots$.length;

    try {
      this.retainContextRoots();
      const commit = this.$commitRoots$(rootContainer, segmentSerializationCtx);
      this.$mergeSegmentEventData$(rootContainer, segmentSerializationCtx);
      const subscriptionPatchRootId = this.$addSubscriptionsToRoots$(
        rootContainer,
        rootReadyAtSegment,
        segmentSerializationCtx,
        streamedRootCount,
        commit.reusedRootIds
      );
      if (
        rootReadyAtSegment &&
        (commit.newRootLocalIds.length > 0 || subscriptionPatchRootId !== undefined)
      ) {
        segmentSerializationCtx.$forwardRefOffset$ =
          rootContainer.serializationCtx.$serializedForwardRefCount$;
        await this.emitStatePatchData(
          segmentId,
          commit.newRootStart,
          commit.newRootLocalIds,
          subscriptionPatchRootId
        );
        rootContainer.serializationCtx.$serializedRootCount$ =
          rootContainer.serializationCtx.$roots$.length +
          (rootContainer.serializationCtx.$hasRootStateForwardRefs$ ? 1 : 0);
        rootContainer.serializationCtx.$serializedForwardRefCount$ +=
          segmentSerializationCtx.$serializedForwardRefCount$;
      }
      if (rootReadyAtSegment) {
        this.$noMoreRoots$ = true;
      }
      this.emitPendingVNodeDataPatches();
      if (rootReadyAtSegment) {
        this.emitVNodeData(segmentId);
        const segmentCtx = this.serializationCtx;
        this.serializationCtx = rootContainer.serializationCtx;
        this.emittedSyncFnCount = rootContainer.emittedSyncFnCount;
        this.emitSyncFnsData(true);
        rootContainer.emittedSyncFnCount = this.emittedSyncFnCount;
        this.serializationCtx = segmentCtx;
        this.emitNewQwikEvents();
      }
      this.emitPatchDataIfNeeded();
      this.drainCleanupQueue();
      const rootIdMap = this.getSegmentRootIdMap();
      if (rootReadyAtSegment) {
        this.$outOfOrderState$ = OutOfOrderSegmentState.Done;
      } else {
        this.$outOfOrderState$ = OutOfOrderSegmentState.EarlyFinalized;
      }
      return {
        html: renderSSRChunks(segment.htmlChunks, rootIdMap),
        scripts: segment.writer.toString(rootIdMap),
      };
    } finally {
      if (this.$outOfOrderState$ !== OutOfOrderSegmentState.EarlyFinalized) {
        segmentSerializationCtx.$onAddRoot$ = undefined;
        rootContainer.removeOutOfOrderSegment(this);
      }
      rootContainer.serializationCtx.$setWriter$(rootContainer.writer);
    }
  }

  $emitDelayedOutOfOrderVNodeData$(): void {
    try {
      this.$noMoreRoots$ = true;
      this.emitVNodeData(this.vnodeSegment!);
      this.emitPendingVNodeDataPatches();
      this.$rootContainer$.emitOutOfOrderSegmentScripts(
        this.writer.toString(this.getSegmentRootIdMap())
      );
      this.$outOfOrderState$ = OutOfOrderSegmentState.Done;
      this.$rootContainer$.removeOutOfOrderSegment(this);
    } finally {
      this.serializationCtx.$onAddRoot$ = undefined;
    }
  }

  private markVNodeDataForSerialization(
    node: VNodeDataSerializableNode,
    flags = VNodeDataFlag.SERIALIZE,
    isStateRoot = false
  ): void {
    const previousFlags = node.vnodeData[0];
    const nextFlags = previousFlags | flags;
    node.vnodeData[0] = nextFlags;
    // Already-emitted vnode data wrote this node's attrs before they became roots.
    if (isStateRoot || nextFlags !== previousFlags) {
      this.queueLateVNodeDataPatch(node, isStateRoot ? nextFlags : nextFlags & ~previousFlags);
    }
  }

  private queueLateVNodeDataPatch(node: VNodeDataSerializableNode, addedFlags: number): void {
    if (!(addedFlags & (VNodeDataFlag.SERIALIZE | VNodeDataFlag.REFERENCE))) {
      return;
    }
    const owner = this.getVNodeDataOwnerFromNodeId(node.id);
    if (!this.$getRootContainer$().isVNodeDataOwnerEmitted(owner.owner)) {
      return;
    }
    let ownerPatches = (this.pendingVNodeDataPatches ||= new Map()).get(owner.owner);
    if (!ownerPatches) {
      this.pendingVNodeDataPatches.set(owner.owner, (ownerPatches = new Map()));
    }
    ownerPatches.set(owner.localIndex, node.vnodeData);
  }

  private emitPendingVNodeDataPatches(): void {
    const pendingPatches = this.pendingVNodeDataPatches;
    this.pendingVNodeDataPatches = null;
    if (!pendingPatches) {
      return;
    }
    for (const [owner, entries] of pendingPatches) {
      if (entries.size === 0) {
        continue;
      }
      const sortedEntries = Array.from(entries).sort((a, b) => a[0] - b[0]);
      this.writeVNodeDataScript(owner, sortedEntries, true);
    }
  }

  private $commitRoots$(
    rootContainer: SSRContainer,
    segmentSerializationCtx: SerializationContext
  ): SegmentRootCommit {
    const commit = this.commitSegmentRoots(rootContainer, segmentSerializationCtx);
    segmentSerializationCtx.$onAddRoot$ = (localId, root, obj) => {
      this.commitSegmentRoot(rootContainer, localId, root, obj, commit);
    };
    return commit;
  }

  private $addSubscriptionsToRoots$(
    rootContainer: SSRContainer,
    rootReadyAtSegment: boolean,
    segmentSerializationCtx: SerializationContext,
    streamedRootCount: number,
    reusedRootIds?: Set<number>
  ) {
    let subscriptionPatchRootId: number | undefined = undefined;
    const subscriptionPatches = rootReadyAtSegment
      ? collectSubscriptionPatches(
          rootContainer.serializationCtx,
          this.subscriptionPatchRecords,
          streamedRootCount,
          reusedRootIds
        )
      : undefined;
    if (subscriptionPatches) {
      subscriptionPatchRootId = segmentSerializationCtx.$addRoot$(subscriptionPatches);
    }
    return subscriptionPatchRootId;
  }

  private commitSegmentRoots(
    rootContainer: SSRContainer,
    segmentSerializationCtx: SerializationContext
  ): SegmentRootCommit {
    this.createSegmentRootIdMap();
    const newRootStart = rootContainer.$isReadyForOOOS$()
      ? rootContainer.serializationCtx.$serializedRootCount$
      : rootContainer.serializationCtx.$roots$.length;
    const newRootLocalIds: number[] = [];
    const commit = {
      newRootStart,
      newRootLocalIds,
    };
    const segmentRoots = segmentSerializationCtx.$roots$;
    const segmentRootObjs = segmentSerializationCtx.$rootObjs$;
    for (let i = 0; i < segmentRoots.length; i++) {
      const rootObj = segmentRootObjs[i];
      this.commitSegmentRoot(rootContainer, i, segmentRoots[i], rootObj, commit);
    }
    return commit;
  }

  private commitSegmentRoot(
    rootContainer: SSRContainer,
    localId: number,
    root: unknown,
    rootObj: unknown,
    commit: SegmentRootCommit
  ): void {
    const rootIdMap = this.getSegmentRootIdMap();
    if (rootIdMap[localId] !== undefined) {
      return;
    }
    const rootCtx = rootContainer.serializationCtx;
    let rootId = rootCtx.$hasRootId$(rootObj);
    if (rootId === undefined) {
      const seen = rootCtx.getSeenRef(rootObj);
      const isReference =
        (typeof rootObj === 'object' && rootObj !== null) || typeof rootObj === 'function';
      if (
        rootContainer.$isReadyForOOOS$() &&
        seen?.$parent$ &&
        isReference &&
        !(rootObj instanceof SsrNode)
      ) {
        // Preserve objects already sent inside shell roots.
        const path: SeenRef[] = [];
        let parent = seen;
        while (parent.$parent$) {
          path.push(parent);
          parent = parent.$parent$;
        }
        let localRef = this.serializationCtx.$addRoot$(rootCtx.$rootObjs$[parent.$index$], true);
        for (let i = path.length - 1; i >= 0; i--) {
          localRef = { $index$: path[i].$index$, $parent$: localRef };
        }
        // The binary state refers to the object by where the shell wrote it.
        localRef.$end$ = seen.$end$;
        this.serializationCtx.$promoteToRoot$(localRef, rootObj, localId);
        rootCtx.$promoteToRoot$(seen, rootObj);
        rootId = rootCtx.$hasRootId$(rootObj)!;
        (commit.reusedRootIds ||= new Set()).add(rootId);
      } else {
        rootId = rootCtx.$commitRoot$(root, rootObj);
      }
      commit.newRootLocalIds.push(localId);
    }
    rootIdMap[localId] =
      rootContainer.$isReadyForOOOS$() && rootId >= rootCtx.$rootStateRootCount$
        ? rootId + (rootCtx.$hasRootStateForwardRefs$ ? 1 : 0)
        : rootId;
  }

  private $mergeSegmentEventData$(
    rootContainer: SSRContainer,
    segmentSerializationCtx: SerializationContext
  ): void {
    if (isDev && this.$hmrTargets$) {
      rootContainer.serializationCtx.$eventNames$.add(QHmrEvent);
    }
    for (const eventName of segmentSerializationCtx.$eventNames$) {
      rootContainer.serializationCtx.$eventNames$.add(eventName);
    }
    for (const qrl of segmentSerializationCtx.$eventQrls$) {
      rootContainer.serializationCtx.$eventQrls$.add(qrl);
    }
  }

  private emitStatePatchData(
    segmentId: string,
    rootStart: number,
    rootIds: number[],
    subscriptionPatchRootId?: number | string | number[]
  ): ValueOrPromise<void> {
    const attrs = this.statePatchScriptAttrs(segmentId);
    this.openScript(attrs);
    this.serializationCtx.$setWriter$(this.writer);
    this.serializationCtx.$markSsrNodeForSerialization$ =
      this.markVNodeDataForSerialization.bind(this);
    if (__EXPERIMENTAL__.binaryState) {
      const rootIdMap = this.getSegmentRootIdMap();
      return maybeThen(
        serializeBinaryStatePatch(
          this.serializationCtx,
          getBinaryStream(this.$getRootContainer$().serializationCtx),
          rootStart,
          rootIds,
          subscriptionPatchRootId,
          (localId) => rootIdMap[localId] ?? localId
        ),
        () => {
          this.closeScript();
        }
      );
    }
    return maybeThen(
      this.serializationCtx.$serializePatch$(rootStart, rootIds, subscriptionPatchRootId, 0),
      () => {
        this.closeScript();
      }
    );
  }

  private statePatchScriptAttrs(segmentId?: string): Props {
    const attrs = this.stateScriptAttrs();
    attrs[QStatePatchAttr] = true;
    if (segmentId) {
      attrs[QPendingResolved] = segmentId;
    }
    return attrs;
  }
}

const isQwikStyleElement = (tag: string, attrs: Props | null) => {
  if (tag === 'style' && attrs != null) {
    return (
      Object.prototype.hasOwnProperty.call(attrs, QStyle) ||
      Object.prototype.hasOwnProperty.call(attrs, QScopedStyle)
    );
  }
  return false;
};

function newTagError(text: string) {
  return qError(QError.tagError, [text]);
}

function hasDestroy(obj: any): obj is { $destroy$(): void } {
  return obj && typeof obj === 'object' && typeof obj.$destroy$ === 'function';
}

// https://html.spec.whatwg.org/multipage/syntax.html#attributes-2
function isSSRUnsafeAttr(name: string): boolean {
  for (let idx = 0; idx < name.length; idx++) {
    const ch = name.charCodeAt(idx);
    if (
      ch === 62 /* > */ ||
      ch === 47 /* / */ ||
      ch === 61 /* = */ ||
      ch === 34 /* " */ ||
      ch === 39 /* ' */ ||
      ch === 9 /* \t */ ||
      ch === 10 /* \n */ ||
      ch === 12 /* \f */ ||
      ch === 13 /* \r */ ||
      ch === 32 /* space */
    ) {
      return true;
    }
  }
  return false;
}

function randomStr() {
  return (Math.random().toString(36) + '000000').slice(2, 8);
}

function addPreventDefaultEventToSerializationContext(
  serializationCtx: SerializationContext,
  key: string
) {
  // skip the `preventdefault`, leave the ':'
  const eventName = 'e' + key.substring(14);
  if (eventName) {
    serializationCtx.$eventNames$.add(eventName);
  }
}
