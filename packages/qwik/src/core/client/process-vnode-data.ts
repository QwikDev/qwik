// NOTE: we want to move this function to qwikloader, and therefore this function should not have any external dependencies
import type { QElement } from '../shared/types';
import {
  VNodeDataChar,
  VNodeDataSeparator,
  getSegmentVNodeRefId,
  BINARY_VNODE_CODES,
  BinaryVNodeKind,
  BinaryVNodeOther,
  VNODE_TABLE_INDEX_SCALE,
} from '../shared/vnode-data-types';
import type { VNode } from '../shared/vnode/vnode';
import { logError } from '../shared/utils/log';
import { qTest } from '../shared/utils/qdev';
import { BinaryStateReader, isBinaryVNodeData } from '../shared/serdes/binary-state';
import type { ContainerElement, QDocument } from './types';
import {
  createYieldingIteratorState,
  scheduleYieldingIterator,
  type YieldingIteratorState,
} from './yielding-iterator';

const Q_PENDING_RESOLVED = 'q:r';
const Q_PATCH = 'q:patch';

type VNodeDataScope = Document | ShadowRoot;

interface ProcessVNodeDataState {
  $queue$: Generator<void, void, void>[];
  $active$: YieldingIteratorState<void> | null;
}

/**
 * Process the VNodeData script tags and store the VNodeData in the VNodeDataMap.
 *
 * The end result of this function is that each DOM element has the associated `VNodeData` attached
 * to it, to be used later `VNode` materialization. The "attachment" is done through the
 * `VNodeDataMap`.
 *
 * Run this function on startup to process the `<script type="qwik/vnode">` tags. The data in the
 * tags needs to be parsed and attached to the DOM elements. (We do this through `VNodeDataMap`)
 * `VNodeDataMap` is then used to lazily materialize the VNodes.
 *
 * Only one invocation of this function is needed per document/browser session.
 *
 * Below is an example of the kinds of constructs which need to be handled when dealing with
 * VNodeData deserialization.
 *
 * ```
 * <html q:container="paused">
 *   <body>
 *     <div q:container="paused">
 *       <script type="qwik/vnode">...</script>
 *     </div>
 *     <div q:container="html">...</div>
 *     before
 *     <!--q:container=ABC-->
 *     ...
 *     <!--/q:container-->
 *     after
 *     <!--q:ignore=FOO-->
 *     ...
 *        <!--q:container-island=BAR-->
 *        <div>some interactive island</div>
 *        <!--/q:container-island-->
 *     ...
 *     <!--/q:ignore-->
 *     <textarea q:container="text">...</textarea>
 *     <script type="qwik/vnode">...</script>
 *   </body>
 * </html>
 * ```
 *
 * Each `qwik/vnode` script assumes that the elements are numbered in depth first order. For this
 * reason, whenever the `processVNodeData` comes across a `q:container` it must ignore its
 * children.
 *
 * IMPLEMENTATION:
 *
 * - Stack to keep track of the current `q:container` being processed.
 * - Attach all `qwik/vnode` scripts (not the data contain within them) to the `q:container` element.
 * - Walk the tree and process each `q:container` element.
 */
export function processVNodeData(document: Document, containerElement?: ContainerElement): void {
  const qDocument = document as QDocument;
  // Per-container gate: a walk already populated this container's refs → done.
  if (containerElement?.qVNodeRefs) {
    return;
  }
  // A document-wide walk is in flight; it will pick up this newly-added container too.
  if (qDocument.qVNodeDataStarted && !qDocument.qVNodeDataProcessed) {
    return;
  }
  qDocument.qVNodeDataStarted = true;
  qDocument.qVNodeData ||= new WeakMap<Element, string | number>();
  enqueueProcessVNodeDataJob(qDocument, processRootVNodeData(document));
}

/**
 * Records that `script` is decoded into `container`'s tables. False when it already was: decoding
 * it again would keep another copy of its table.
 */
const markVNodeScriptDecoded = (container: ContainerElement, script: Element): boolean => {
  const decoded = (container.qDecodedVNodeScripts ||= new WeakSet());
  if (decoded.has(script)) {
    return false;
  }
  decoded.add(script);
  return true;
};

/**
 * The table a vnode data source (a segment's own script, by its id, or a patch script) decoded last
 * replaces the one it decoded before: the latest walk gave each of its elements an entry in it.
 * `slotCount` is `container`'s slot count before that walk.
 */
const replaceSourceTable = (
  container: ContainerElement,
  source: string | Element,
  slotCount: number
): void => {
  const slots = container.qVNodeTableSlots;
  const slot = slots?.[slotCount];
  if (slot === undefined) {
    return;
  }
  const sourceSlots = (container.qVNodeSourceSlots ||= new Map());
  const previous = sourceSlots.get(source);
  sourceSlots.set(source, slot);
  if (previous !== undefined) {
    const qDocument = container.ownerDocument as QDocument;
    qDocument.qVNodeTables![previous] = [];
    slots!.splice(slots!.indexOf(previous), 1);
    (qDocument.qVNodeFreeSlots ||= []).push(previous);
  }
};

export function processOutOfOrderSegmentVNodeData(
  document: Document,
  segmentId: string,
  contentNode: Element | null
): void {
  if (!__EXPERIMENTAL__.pendingBoundary || !contentNode) {
    return;
  }
  const qContainerElement = contentNode.closest('[q\\:container]') as ContainerElement | null;
  if (!qContainerElement) {
    return;
  }
  const script = qContainerElement.querySelector(
    `script[type="qwik/vnode"][q\\:r="${segmentId}"]:not([q\\:patch])`
  );
  const patches = qContainerElement.querySelectorAll(
    `script[type="qwik/vnode"][q\\:r="${segmentId}"][q\\:patch]`
  );
  enqueueProcessVNodeDataJob(
    document as QDocument,
    processOutOfOrderSegmentVNodeDataIterator(
      document,
      segmentId,
      qContainerElement,
      contentNode,
      script?.textContent || undefined,
      patches
    )
  );
}

export const onVNodeDataReady = (document: Document, callback: () => void): void => {
  const qDocument = document as QDocument;
  if (qDocument.qVNodeDataReady) {
    callback();
  } else {
    (qDocument.qVNodeDataCallbacks ||= []).push(callback);
  }
};

export const whenVNodeDataReady = <T>(
  document: Document,
  callback: () => T | Promise<T>
): T | Promise<T> => {
  const qDocument = document as QDocument;
  if (qDocument.qVNodeDataReady) {
    return callback();
  }
  return new Promise<T>((resolve, reject) => {
    onVNodeDataReady(document, () => {
      try {
        resolve(callback());
      } catch (error) {
        reject(error);
      }
    });
  });
};

export function enqueueProcessVNodeDataJob(
  qDocument: QDocument,
  iterator: Generator<void, void, void>
): void {
  const state = (qDocument.qVNodeDataState ||= {
    $queue$: [],
    $active$: null,
  }) as ProcessVNodeDataState;
  qDocument.qProcessVNodeDataPatch ||= (script) =>
    enqueueProcessVNodeDataJob(qDocument, processVNodeDataPatch(qDocument, script));
  qDocument.qVNodeDataReady = false;
  state.$queue$.push(iterator);
  scheduleProcessVNodeData(qDocument, state);
}

function scheduleProcessVNodeData(qDocument: QDocument, state: ProcessVNodeDataState): void {
  if (state.$active$) {
    return;
  }
  const iterator = state.$queue$.shift();
  if (!iterator) {
    markVNodeDataReady(qDocument);
    return;
  }
  state.$active$ = createYieldingIteratorState(
    runProcessVNodeData(qDocument, state, iterator),
    () => {
      if (qDocument.qVNodeDataState === state) {
        state.$active$ = null;
        scheduleProcessVNodeData(qDocument, state);
      }
    },
    (error) => {
      state.$active$ = null;
      logError(error);
      // Let a container added later start a walk of its own.
      qDocument.qVNodeDataStarted = false;
      markVNodeDataReady(qDocument);
    }
  );
  scheduleYieldingIterator(state.$active$);
}

function* runProcessVNodeData(
  qDocument: QDocument,
  state: ProcessVNodeDataState,
  iterator: Generator<void, void, void>
): Generator<void, void, void> {
  while (qDocument.qVNodeDataState === state) {
    if (iterator.next().done) {
      return;
    }
    yield;
  }
}

function markVNodeDataReady(document: QDocument): void {
  if (document.qVNodeDataReady) {
    return;
  }
  document.qVNodeDataReady = true;
  document.qVNodeDataState = undefined;
  const callbacks = document.qVNodeDataCallbacks;
  document.qVNodeDataCallbacks = undefined;
  if (callbacks) {
    for (let i = 0; i < callbacks.length; i++) {
      callbacks[i]();
    }
  }
}

function* processRootVNodeData(document: Document): Generator<void, void, void> {
  yield* processVNodeDataImpl(document);
  const qDocument = document as QDocument;
  qDocument.qVNodeDataProcessed = true;
  // Re-open the gate so a container added after this drain re-runs a walk.
  qDocument.qVNodeDataStarted = false;
}

function* processOutOfOrderSegmentVNodeDataIterator(
  document: Document,
  segmentId: string,
  segmentContainer: ContainerElement,
  segmentContent: Element,
  segmentVNodeData: string | undefined,
  patches: NodeListOf<Element>
): Generator<void, void, void> {
  yield* processVNodeDataImpl(
    document,
    segmentId,
    segmentContainer,
    segmentContent,
    segmentVNodeData
  );
  for (let i = 0; i < patches.length; i++) {
    yield* processVNodeDataPatch(document, patches[i]);
  }
}

function* processVNodeDataPatch(
  document: Document,
  script: Element | null
): Generator<void, void, void> {
  const qContainerElement = script?.closest('[q\\:container]') as ContainerElement | null;
  const patchSegment = script?.getAttribute(Q_PENDING_RESOLVED);
  const contentNode =
    qContainerElement &&
    (patchSegment
      ? (qContainerElement.querySelector(`[q\\:rp="${patchSegment}"]`) as Element | null)
      : qContainerElement);
  if (qContainerElement && contentNode) {
    yield* processVNodeDataImpl(
      document,
      patchSegment || undefined,
      qContainerElement,
      contentNode,
      script!.textContent!,
      script!
    );
  }
}

/** @param source - Where `segmentVNodeData` comes from, when it is not the segment's own script. */
function* processVNodeDataImpl(
  document: Document,
  segmentId?: string,
  segmentContainer?: ContainerElement | null,
  segmentContent?: Element | null,
  segmentVNodeData?: string,
  source?: Element
): Generator<void, void, void> {
  const Q_CONTAINER = 'q:container';
  const Q_CONTAINER_END = '/' + Q_CONTAINER;
  const Q_PROPS_SEPARATOR = ':';
  const Q_SHADOW_ROOT = 'q:shadowroot';
  const Q_IGNORE = 'q:ignore';
  const Q_IGNORE_END = '/' + Q_IGNORE;
  const Q_CONTAINER_ISLAND = 'q:container-island';
  const Q_CONTAINER_ISLAND_END = '/' + Q_CONTAINER_ISLAND;
  const Q_PENDING_RESULT_PARENT = 'q:rp';

  const enum NodeType {
    CONTAINER_MASK /* ***************** */ = 0b00000001,
    ELEMENT /* ************************ */ = 0b00000010, // regular element
    ELEMENT_CONTAINER /* ************** */ = 0b00000011, // container element need to descend into it
    ELEMENT_SHADOW_ROOT_WRAPPER /* **** */ = 0b00000110, // shadow root wrapper element with q:shadowroot attribute
    ELEMENT_PENDING_RESULT_PARENT /* * */ = 0b10000010,
    COMMENT_SKIP_START /* ************* */ = 0b00001001, // Comment but skip the content until COMMENT_SKIP_END
    COMMENT_SKIP_END /* *************** */ = 0b00001000, // Comment end
    COMMENT_IGNORE_START /* *********** */ = 0b00010000, // Comment ignore, descend into children and skip the content until COMMENT_ISLAND_START
    COMMENT_IGNORE_END /* ************* */ = 0b00100000, // Comment ignore end
    COMMENT_ISLAND_START /* *********** */ = 0b01000001, // Comment island, count elements for parent container until COMMENT_ISLAND_END
    COMMENT_ISLAND_END /* ************* */ = 0b01000000, // Comment island end
    OTHER /* ************************** */ = 0b00000000,
  }

  const qDocument = document as QDocument;
  const vNodeDataMap = (qDocument.qVNodeData ||= new WeakMap<Element, string | number>());
  const prototype: any = document.body;
  const getter = (prototype: any, name: string) => {
    let getter: any;
    while (prototype && !(getter = Object.getOwnPropertyDescriptor(prototype, name)?.get)) {
      prototype = Object.getPrototypeOf(prototype);
    }
    return (
      getter ||
      function (this: any) {
        return this[name];
      }
    );
  };
  const getAttribute = prototype.getAttribute as (this: Node, name: string) => string | null;
  const hasAttribute = prototype.hasAttribute as (this: Node, name: string) => boolean;
  const getNodeType = getter(prototype, 'nodeType') as (this: Node) => number;

  // Process all of the `qwik/vnode` script tags by attaching them to the corresponding containers.
  const attachVnodeDataAndRefs = function* (element: VNodeDataScope): Generator<void, void, void> {
    const scripts = element.querySelectorAll('script[type="qwik/vnode"]');
    for (let i = 0; i < scripts.length; i++) {
      const script = scripts[i];
      const qContainer = script.closest('[q\\:container]') as ContainerElement;
      qContainer.qVNodeRefs ||= new Map<number, Element | VNode>();
      if (script.hasAttribute(Q_PATCH)) {
        qDocument.qProcessVNodeDataPatch?.(script);
        yield;
        continue;
      }

      const scriptContent = script.textContent!;
      const segment = __EXPERIMENTAL__.pendingBoundary && script.getAttribute(Q_PENDING_RESOLVED);
      if (segment) {
        (qContainer.qSegmentVnodeData ||= new Map()).set(segment, scriptContent);
      } else if (!__EXPERIMENTAL__.binaryState || markVNodeScriptDecoded(qContainer, script)) {
        qContainer.qVnodeData = scriptContent;
      }
      yield;
    }
    const shadowRoots = element.querySelectorAll('[q\\:shadowroot]');
    for (let i = 0; i < shadowRoots.length; i++) {
      const parent = shadowRoots[i];
      const shadowRoot = parent.shadowRoot;
      if (shadowRoot) {
        yield* attachVnodeDataAndRefs(shadowRoot);
      }
      yield;
    }
  };

  ///////////////////////////////
  // Functions to consume the tree.
  ///////////////////////////////

  /**
   * Looks up which type of node this is in a monomorphic way which should be faster.
   *
   * See: https://mhevery.github.io/perf-tests/DOM-megamorphic.html
   */
  const getFastNodeType = (node: Node): NodeType => {
    const nodeType = getNodeType.call(node);
    if (nodeType === 1 /* Node.ELEMENT_NODE */) {
      if (getAttribute.call(node, Q_CONTAINER) !== null) {
        return NodeType.ELEMENT_CONTAINER;
      }
      if (hasAttribute.call(node, Q_SHADOW_ROOT)) {
        return NodeType.ELEMENT_SHADOW_ROOT_WRAPPER;
      }
      if (
        __EXPERIMENTAL__.pendingBoundary &&
        getAttribute.call(node, Q_PENDING_RESULT_PARENT) !== null
      ) {
        return NodeType.ELEMENT_PENDING_RESULT_PARENT;
      }
      return hasAttribute.call(node, Q_PROPS_SEPARATOR) ? NodeType.ELEMENT : NodeType.OTHER;
    } else if (nodeType === 8 /* Node.COMMENT_NODE */) {
      const nodeValue = node.nodeValue || ''; // nodeValue is monomorphic so it does not need fast path
      if (nodeValue.startsWith(Q_CONTAINER_ISLAND)) {
        return NodeType.COMMENT_ISLAND_START;
      } else if (nodeValue.startsWith(Q_IGNORE)) {
        return NodeType.COMMENT_IGNORE_START;
      } else if (nodeValue.startsWith(Q_CONTAINER)) {
        return NodeType.COMMENT_SKIP_START;
      } else if (nodeValue.startsWith(Q_CONTAINER_ISLAND_END)) {
        return NodeType.COMMENT_ISLAND_END;
      } else if (nodeValue.startsWith(Q_IGNORE_END)) {
        return NodeType.COMMENT_IGNORE_END;
      } else if (nodeValue.startsWith(Q_CONTAINER_END)) {
        return NodeType.COMMENT_SKIP_END;
      }
    }
    return NodeType.OTHER;
  };

  const nextSibling = (node: Node | null) => {
    // eslint-disable-next-line no-empty
    while (node && (node = node.nextSibling) && getFastNodeType(node) === NodeType.OTHER) {}
    return node;
  };

  // Scoped walks must stop after the subtree, even when it ends its parent.
  const nextNodeAfterSubtree = (node: Node | null) => {
    let next: Node | null = null;
    while (node && !(next = nextSibling(node))) {
      node = node.parentNode;
    }
    return next;
  };

  const isInRoot = (root: Node, target: Node | null): target is Node =>
    !!target && root.contains(target);

  const isWalkerNode = (target: Node): boolean => {
    const nt = getNodeType.call(target);
    return nt === 1 /* Node.ELEMENT_NODE */ || nt === 8 /* Node.COMMENT_NODE */;
  };

  const moveWalkerTo = (walker: TreeWalker, target: Node): Node | null => {
    walker.currentNode = target;
    return isWalkerNode(target) ? target : walker.nextNode();
  };

  const moveWalkerAfterSubtree = (walker: TreeWalker, anchor: Node): Node | null => {
    const root = walker.root;
    let cur: Node | null = anchor;
    while (cur && cur !== root) {
      if (cur.nextSibling) {
        return moveWalkerTo(walker, cur.nextSibling);
      }
      cur = cur.parentNode;
    }
    return null;
  };

  const recoverWalker = (
    walker: TreeWalker,
    savedNext: Node | null,
    savedPrev: Node | null,
    savedParent: Node | null,
    lastSignificant: Node | null,
    lastSignificantSkipped: boolean
  ): Node | null => {
    const root = walker.root;
    if (isInRoot(root, savedNext)) {
      return moveWalkerTo(walker, savedNext);
    }
    if (isInRoot(root, savedPrev)) {
      return moveWalkerAfterSubtree(walker, savedPrev);
    }
    if (isInRoot(root, lastSignificant)) {
      if (lastSignificantSkipped) {
        return moveWalkerAfterSubtree(walker, lastSignificant);
      }
      walker.currentNode = lastSignificant;
      return walker.nextNode();
    }
    if (isInRoot(root, savedParent)) {
      walker.currentNode = savedParent;
      return walker.nextNode();
    }
    return null;
  };

  /**
   * Process the container
   *
   * @param walker TreeWalker
   * @param containerNode The root of container element
   * @param exitNode The node which represents the last node and we should exit.
   * @param qVNodeRefs Place to store the VNodeRefs
   */
  const walkContainer = function* (
    walker: TreeWalker,
    containerNode: Node | null,
    node: Node | null,
    exitNode: Node | null,
    vData: string,
    qVNodeRefs: Map<number, Element | VNode>,
    qContainerElement: ContainerElement | null,
    segmentId?: string
  ): Generator<void, void, void> {
    const isSegment = __EXPERIMENTAL__.pendingBoundary && segmentId !== undefined;
    const vData_length = vData.length;
    // Tests also hand the walk text vnode data.
    const binaryCursor =
      __EXPERIMENTAL__.binaryState && vData && (!qTest || isBinaryVNodeData(vData))
        ? new BinaryVNodeCursor(vData)
        : null;
    /// An element's entry for binary vnode data is its record's start plus this.
    let tableOffset = 0;
    if (__EXPERIMENTAL__.binaryState && binaryCursor) {
      const tables = (qDocument.qVNodeTables ||= []);
      // Not the slot of a table in use: elements of an earlier walk keep reading theirs.
      const tableIndex = qDocument.qVNodeFreeSlots?.pop() ?? tables.length;
      tables[tableIndex] = binaryCursor.$table$;
      (qContainerElement!.qVNodeTableSlots ||= []).push(tableIndex);
      tableOffset = tableIndex * VNODE_TABLE_INDEX_SCALE;
    }
    /// Stores the current element index as the TreeWalker traverses the DOM.
    let elementIdx = 0;
    /// Stores the current VNode index as derived from the VNodeData script tag.
    let vNodeElementIndex = -1;
    let vData_start = 0;
    let vData_end = 0;
    let ch = 0;
    let needsToStoreRef = -1;
    let nextNode: Node | null = null;
    const walkerRoot = walker.root;
    let lastSignificant: Node | null = null;
    let lastSignificantSkipped = false;

    /** Computes number of elements which need to be skipped to get to the next VNodeData section. */
    const howManyElementsToSkip = () => {
      let elementsToSkip = 0;
      while (isSeparator((ch = vData.charCodeAt(vData_start)))) {
        // Keep consuming the separators and incrementing the vNodeIndex
        elementsToSkip += 1 << (ch - VNodeDataSeparator.ADVANCE_1);
        vData_start++;
        if (vData_start >= vData_length) {
          // we reached the end of the vNodeData stop.
          break;
        }
      }
      return elementsToSkip;
    };

    if (!node) {
      return;
    }

    do {
      if (node === exitNode) {
        return;
      }
      nextNode = null;
      let savedNext = node.nextSibling;
      let savedPrev = node.previousSibling;
      let savedParent = node.parentNode;
      const nodeType = node == containerNode ? NodeType.ELEMENT : getFastNodeType(node!);
      if (nodeType === NodeType.ELEMENT_CONTAINER) {
        // If we are in a container, we need to skip the children.
        const container = node as ContainerElement;
        nextNode = nextNodeAfterSubtree(node);
        yield* walkContainer(
          walker,
          container,
          node,
          nextNode,
          container.qVnodeData || '',
          container.qVNodeRefs!,
          container
        );
        if (__EXPERIMENTAL__.binaryState) {
          // The decoded table holds what the elements need.
          container.qVnodeData = undefined;
        }
      } else if (nodeType === NodeType.COMMENT_IGNORE_START) {
        let islandNode: Node | null = node;
        do {
          islandNode = walker.nextNode();
          if (!islandNode) {
            throw new Error(`Island inside <!--${node?.nodeValue}--> not found!`);
          }
        } while (getFastNodeType(islandNode) !== NodeType.COMMENT_ISLAND_START);
      } else if (nodeType === NodeType.COMMENT_ISLAND_END) {
        // Walk forward to find either the next container-island or the end of the q:ignore block.
        // This handles multiple islands within a single q:ignore block.
        nextNode = node;
        let nextNodeType: NodeType;
        do {
          nextNode = walker.nextNode();
          if (!nextNode) {
            throw new Error(`Ignore block not closed!`);
          }
          nextNodeType = getFastNodeType(nextNode);
        } while (
          nextNodeType !== NodeType.COMMENT_IGNORE_END &&
          nextNodeType !== NodeType.COMMENT_ISLAND_START
        );
        nextNode = null;
      } else if (nodeType === NodeType.COMMENT_SKIP_START) {
        // If we are in a container, we need to skip the children.
        nextNode = node;
        do {
          nextNode = nextSibling(nextNode);
          if (!nextNode) {
            throw new Error(`<!--${node?.nodeValue}--> not closed!`);
          }
        } while (getFastNodeType(nextNode) !== NodeType.COMMENT_SKIP_END);
        yield* walkContainer(walker, node, node, nextNode, '', null!, qContainerElement);
      } else if (nodeType === NodeType.ELEMENT_SHADOW_ROOT_WRAPPER) {
        // If we are in a shadow root, we need to get the shadow root element.
        nextNode = nextSibling(node);
        const shadowRootContainer = node as Element | null;
        const shadowRoot = shadowRootContainer?.shadowRoot;
        if (shadowRoot) {
          yield* walkContainer(
            // we need to create a new walker for the shadow root
            document.createTreeWalker(
              shadowRoot,
              0x1 /* NodeFilter.SHOW_ELEMENT  */ | 0x80 /*  NodeFilter.SHOW_COMMENT */
            ),
            null,
            shadowRoot,
            null,
            '',
            null!,
            null
          );
        }
      }

      if ((nodeType & NodeType.ELEMENT) === NodeType.ELEMENT) {
        if (isSegment && node !== containerNode) {
          const element = node as QElement;
          element._qSegment = segmentId;
        }
        if (vNodeElementIndex < elementIdx) {
          // VNodeData needs to catch up with the elementIdx
          if (vNodeElementIndex === -1) {
            vNodeElementIndex = 0;
          }
          vData_start = vData_end;
          if (__EXPERIMENTAL__.binaryState && binaryCursor) {
            if (binaryCursor.$next$()) {
              vNodeElementIndex += binaryCursor.$skip$ >> 1;
              if (binaryCursor.$skip$ & 1) {
                needsToStoreRef = vNodeElementIndex;
              }
            } else {
              vNodeElementIndex = Number.MAX_SAFE_INTEGER;
            }
          } else if ((!__EXPERIMENTAL__.binaryState || qTest) && vData_start < vData_length) {
            vNodeElementIndex += howManyElementsToSkip();
            if (ch === VNodeDataSeparator.REFERENCE) {
              // if we need to store the ref handle it here.
              needsToStoreRef = vNodeElementIndex;
              vData_start++;
              if (vData_start < vData_length) {
                ch = vData.charCodeAt(vData_end);
              } else {
                // assume separator on end.
                ch = VNodeDataSeparator.ADVANCE_1;
              }
            }
            vData_end = findVDataSectionEnd(vData, vData_start, vData_length);
          } else {
            vNodeElementIndex = Number.MAX_SAFE_INTEGER;
          }
        }
        const contentBoundaryId =
          __EXPERIMENTAL__.pendingBoundary &&
          !isSegment &&
          nodeType === NodeType.ELEMENT_PENDING_RESULT_PARENT
            ? getAttribute.call(node!, Q_PENDING_RESULT_PARENT)!
            : null;
        if (elementIdx === vNodeElementIndex) {
          if (needsToStoreRef === elementIdx) {
            qVNodeRefs.set(
              isSegment ? getSegmentVNodeRefId(segmentId!, elementIdx) : elementIdx,
              node as Element
            );
          }
          const data =
            __EXPERIMENTAL__.binaryState && binaryCursor
              ? binaryCursor.$recordStart$ < 0
                ? ''
                : tableOffset + binaryCursor.$recordStart$
              : vData.substring(vData_start, vData_end);
          if (isSegment && node === containerNode) {
            (node as QElement)._qSegmentVNodeData = data;
          } else if (data !== '' && nodeType !== NodeType.ELEMENT_CONTAINER) {
            // A nested container's root data comes from its own container only.
            vNodeDataMap.set(node as Element, data);
          }
        }
        elementIdx++;
        if (__EXPERIMENTAL__.pendingBoundary && contentBoundaryId !== null) {
          yield* processPendingContentSegment(
            qContainerElement,
            node as Element,
            contentBoundaryId
          );
          nextNode = nextNodeAfterSubtree(node);
          if (nextNode) {
            walker.currentNode = nextNode;
          }
        }
      }
      if (!nextNode) {
        const anchor = walker.currentNode;
        if (anchor !== node) {
          savedNext = anchor.nextSibling;
          savedPrev = anchor.previousSibling;
          savedParent = anchor.parentNode;
        }
      }
      yield;
      if (nextNode) {
        if (isInRoot(walkerRoot, nextNode)) {
          if (nodeType !== NodeType.OTHER && isInRoot(walkerRoot, node)) {
            lastSignificant = node;
            lastSignificantSkipped = true;
          }
          walker.currentNode = nextNode;
          node = nextNode;
        } else if (isInRoot(walkerRoot, node)) {
          if (nodeType !== NodeType.OTHER) {
            lastSignificant = node;
            lastSignificantSkipped = true;
          }
          node = moveWalkerAfterSubtree(walker, node);
        } else {
          node = recoverWalker(
            walker,
            savedNext,
            savedPrev,
            savedParent,
            lastSignificant,
            lastSignificantSkipped
          );
        }
      } else {
        const anchor = walker.currentNode;
        if (isInRoot(walkerRoot, anchor)) {
          if (nodeType !== NodeType.OTHER) {
            lastSignificant = anchor;
            lastSignificantSkipped = false;
          }
          node = walker.nextNode();
        } else {
          node = recoverWalker(
            walker,
            savedNext,
            savedPrev,
            savedParent,
            lastSignificant,
            lastSignificantSkipped
          );
        }
      }
    } while (node);
  };

  const processVNodeDataScope = function* (
    qContainerElement: ContainerElement,
    contentNode: Element,
    vData: string,
    scopeSegmentId?: string,
    source?: string | Element
  ): Generator<void, void, void> {
    qContainerElement.qVNodeRefs ||= new Map<number, Element | VNode>();
    const scopeWalker = document.createTreeWalker(
      document,
      0x1 /* NodeFilter.SHOW_ELEMENT  */ | 0x80 /*  NodeFilter.SHOW_COMMENT */
    );
    scopeWalker.currentNode = contentNode;
    const slotCount = qContainerElement.qVNodeTableSlots?.length ?? 0;
    yield* walkContainer(
      scopeWalker,
      contentNode,
      contentNode,
      nextNodeAfterSubtree(contentNode),
      vData,
      qContainerElement.qVNodeRefs!,
      qContainerElement,
      scopeSegmentId
    );
    if (__EXPERIMENTAL__.binaryState && source !== undefined) {
      replaceSourceTable(qContainerElement, source, slotCount);
    }
  };

  const processPendingContentSegment = function* (
    qContainerElement: ContainerElement | null,
    contentNode: Element,
    boundaryId: string,
    vData?: string,
    source: string | Element = boundaryId
  ): Generator<void, void, void> {
    vData ||= qContainerElement?.qSegmentVnodeData?.get(boundaryId);
    if (qContainerElement && vData) {
      yield* processVNodeDataScope(qContainerElement, contentNode, vData, boundaryId, source);
    }
  };

  if (segmentContainer && segmentContent && segmentVNodeData !== undefined) {
    segmentContainer.qVNodeRefs ||= new Map<number, Element | VNode>();
    if (__EXPERIMENTAL__.pendingBoundary && segmentId !== undefined) {
      yield* processPendingContentSegment(
        segmentContainer,
        segmentContent,
        segmentId,
        segmentVNodeData,
        source
      );
    } else {
      yield* processVNodeDataScope(
        segmentContainer,
        segmentContent,
        segmentVNodeData,
        undefined,
        source
      );
    }
    return;
  }

  yield* attachVnodeDataAndRefs(document);

  // Walk the tree and process each `q:container` element.
  const walker = document.createTreeWalker(
    document,
    0x1 /* NodeFilter.SHOW_ELEMENT  */ | 0x80 /*  NodeFilter.SHOW_COMMENT */
  );

  yield* walkContainer(walker, null, walker.firstChild(), null, '', null!, null);
}

const isSeparator = (ch: number) =>
  /* `!` */ VNodeDataSeparator.ADVANCE_1 <= ch && ch <= VNodeDataSeparator.ADVANCE_8192; /* `.` */

/** Given the `vData` string, `start` index, and `end` index, find the end of the VNodeData section. */
export const findVDataSectionEnd = (vData: string, start: number, end: number): number => {
  let depth = 0;
  while (true as boolean) {
    // look for the end of VNodeData
    if (start < end) {
      const ch = vData.charCodeAt(start);
      if (ch === 92 /* \ */) {
        // Backslash escape - skip both the backslash and the next character
        start += 2;
      } else if (depth === 0 && isSeparator(ch)) {
        break;
      } else {
        if (ch === VNodeDataChar.OPEN) {
          depth++;
        } else if (ch === VNodeDataChar.CLOSE) {
          depth--;
        }
        start++;
      }
    } else {
      break;
    }
  }
  return start;
};

/** Decodes binary vnode data in document order into one flat table, one element at a time. */
export class BinaryVNodeCursor {
  /** The elements skipped before the current element times two, plus one when it is referenced. */
  $skip$ = 0;
  /** Where the current element's record starts in `$table$`, or -1 when it has none. */
  $recordStart$ = -1;
  /** Starts with a terminator, so that no entry is 0, which reads as no vnode data. */
  $table$: unknown[] = [null];
  private $reader$: BinaryStateReader;
  private $tokensLeft$: number;
  /** The token that starts the next element, or -1. */
  private $nextStart$: number;
  private $previousRootId$ = 0;
  private $previousRootIdByCode$: number[] = [];

  constructor(text: string) {
    const reader = (this.$reader$ = new BinaryStateReader(text));
    this.$tokensLeft$ = reader.$rootEnds$.length ? reader.$openArrayRoot$(0) : 0;
    this.$nextStart$ = this.$tokensLeft$ ? (this.$read$() as number) : -1;
  }

  /** Moves to the next element with vnode data; false when there is none. */
  $next$(): boolean {
    const start = this.$nextStart$;
    if (start < 0) {
      return false;
    }
    this.$nextStart$ = -1;
    this.$skip$ = start >> 2;
    const table = this.$table$;
    const recordStart = table.length;
    while (this.$tokensLeft$ > 0) {
      const token = this.$read$() as number;
      const kind = token & 3;
      const payload = token >> 2;
      if (kind === BinaryVNodeKind.ElementStart) {
        this.$nextStart$ = token;
        break;
      } else if (kind === BinaryVNodeKind.ElementCount) {
        table.push(-payload);
      } else if (kind === BinaryVNodeKind.TextLength) {
        table.push(payload);
      } else if (payload === BinaryVNodeOther.OpenVirtual) {
        table.push(VNodeDataChar.OPEN_CHAR);
      } else if (payload === BinaryVNodeOther.CloseVirtual) {
        table.push(VNodeDataChar.CLOSE_CHAR);
      } else {
        let codeIndex = payload - BinaryVNodeOther.FirstCode;
        let code: string;
        if (codeIndex < BINARY_VNODE_CODES.length) {
          code = BINARY_VNODE_CODES[codeIndex];
        } else {
          codeIndex = BINARY_VNODE_CODES.length;
          code = VNodeDataChar.SEPARATOR_CHAR + this.$read$();
        }
        const value = this.$read$();
        table.push(
          code,
          typeof value === 'number'
            ? this.$rootId$(codeIndex, value)
            : // V8 keeps longer slices as views that hold the whole script text.
              (value as string).length > 12
              ? (' ' + value).slice(1)
              : value
        );
      }
    }
    if (table.length === recordStart) {
      this.$recordStart$ = -1;
    } else {
      this.$recordStart$ = recordStart;
      table.push(null);
    }
    return true;
  }

  private $read$(): unknown {
    this.$tokensLeft$--;
    return this.$reader$.$readNext$();
  }

  /** A root id is the zigzag distance from the previous id, or from the previous id of its code. */
  private $rootId$(codeIndex: number, token: number): number {
    const isSameCodeBase = token & 1;
    const zigzag = token >> 1;
    const distance = zigzag & 1 ? -((zigzag + 1) >> 1) : zigzag >> 1;
    const base = isSameCodeBase
      ? (this.$previousRootIdByCode$[codeIndex] ?? 0)
      : this.$previousRootId$;
    return (this.$previousRootId$ = this.$previousRootIdByCode$[codeIndex] = base + distance);
  }
}
