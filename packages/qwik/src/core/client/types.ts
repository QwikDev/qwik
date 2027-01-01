/** @file Public types for the client deserialization */

import type { QRL } from '../shared/qrl/qrl.public';
import type { Container } from '../shared/types';
import type { ElementVNode } from '../shared/vnode/element-vnode';
import type { VirtualVNode } from '../shared/vnode/virtual-vnode';
import type { VNode } from '../shared/vnode/vnode';
import type { PendingView } from './pending-view';

export type ClientAttrKey = string;
export type ClientAttrValue = string | null;
export type ClientAttrs = Array<ClientAttrKey | ClientAttrValue>;

/** @internal */
export interface ClientContainer extends Container {
  document: QDocument;
  element: ContainerElement;
  qContainer: string;
  $locale$: string;
  qManifestHash: string;
  rootVNode: ElementVNode;
  $forwardRefs$: Array<number | string> | null;
  $pendingView$: PendingView | null;
  vNodeLocate(id: string | Element): VNode;
  parseQRL<T = unknown>(qrl: string): QRL<T>;
  $getForwardRef$(id: number): number | string | undefined;
  /** Returns a state root only when it is already restored; never restores it. */
  $peekObjectById$(id: number): unknown;
  $setRawState$(id: number, vParent: ElementVNode | VirtualVNode): void;
}

/** @internal */
export interface ContainerElement extends HTMLElement {
  qContainer?: ClientContainer;
  /**
   * Map of element ID to Element. If VNodeData has a reference to an element, then it is added to
   * this map for later retrieval.
   *
   * Once retrieved the element is replaced with its VNode.
   *
   * NOTE: This map leaks memory! Once the application is resumed we don't know which element IDs
   * are still in the deserialized state. we will probably need a GC cycle. Some process running in
   * the idle time which processes few elements at a time to see if they are still referenced and
   * removes them from the map if they are not.
   */
  qVNodeRefs?: Map<number, Element | VNode>;

  /** String from `<script type="qwik/vnode">` tag. */
  qVnodeData?: string;
  /** The slots of `qVNodeTables` that hold this container's decoded binary vnode data. */
  qVNodeTableSlots?: number[];
  /** Its vnode scripts that are decoded into `qVNodeTables`. */
  qDecodedVNodeScripts?: WeakSet<Element>;
  /** The slot of the latest table of each segment, by id, and of each patch script. */
  qVNodeSourceSlots?: Map<string | Element, number>;
  qDestroy?: () => void;

  /** Segment-local strings from `<script type="qwik/vnode" q:r="...">` tags. */
  qSegmentVnodeData?: Map<string, string>;
}

/** @internal */
export interface QDocument extends Document {
  /*
   * Map of Element to VNodeData.
   *
   * This map is used to rebuild virtual nodes from the HTML. Missing extra text nodes, and Fragments.
   * A number is the element's record in the decoded binary vnode data.
   */
  qVNodeData: WeakMap<Element, string | number>;

  /** The decoded binary vnode data of the containers, see `VNODE_TABLE_INDEX_SCALE`. */
  qVNodeTables?: unknown[][];
  /** Slots of `qVNodeTables` whose tables nothing reads any more. */
  qVNodeFreeSlots?: number[];

  /** True once root document VNode data has been scheduled at least once. */
  qVNodeDataStarted?: boolean;

  /** True when root, segment, and patch VNode data work is fully drained. */
  qVNodeDataReady?: boolean;

  /** Internal yielding state for queued VNode data jobs. */
  qVNodeDataState?: unknown;

  /** Callbacks waiting for root, segment, and patch VNode data work to drain. */
  qVNodeDataCallbacks?: Array<() => void>;

  /** True once the root document VNode data has been fully processed. */
  qVNodeDataProcessed?: boolean;

  /** Processes one vnode patch script. */
  qProcessVNodeDataPatch?: (script: Element | null) => void;

  /** Processes an out-of-order Pending segment after its resolved HTML is swapped in. */
  qProcessOOOS?: (boundaryId: number, revealNode: Element | null) => void;

  /** Routes `qerror` to the owning container; installed once per document, shared by all bundles. */
  qErrorHandler?: (e: Event) => void;
}

/**
 * Flags for VNode.
 *
 * # Materialize vs Inflation
 *
 * - Materialized: The node has all of its children. Specifically `firstChild`/`lastChild` are NOT
 *   `undefined`. Materialization creates lazy instantiation of the children. NOTE: Only
 *   ElementVNode need to be materialized.
 * - Inflation:
 *
 *   - If Text: It means that it is safe to write to the node. When Text nodes are first Deserialized
 *       multiple text nodes can share the same DOM node. On write the sibling text nodes need to be
 *       converted into separate text nodes.
 *   - If Element: It means that the element tag attributes have not yet been read from the DOM.
 *
 * Inflation and materialization are not the same, they are two independent things.
 *
 * @internal
 */
export const enum VNodeFlags {
  Element /* ****************** */ = 0b000_000000001,
  Virtual /* ****************** */ = 0b000_000000010,
  ELEMENT_OR_VIRTUAL_MASK /* ** */ = 0b000_000000011,
  Text /* ********************* */ = 0b000_000000100,
  ELEMENT_OR_TEXT_MASK /* ***** */ = 0b000_000000101,
  TYPE_MASK /* **************** */ = 0b000_000000111,
  INFLATED_TYPE_MASK /* ******* */ = 0b000_000001111,
  /// Extra flag which marks if a node needs to be inflated.
  Inflated /* ***************** */ = 0b000_000001000,
  /// Marks if the `ensureProjectionResolved` has been called on the node.
  Resolved /* ***************** */ = 0b000_000010000,
  /// Marks if the vnode is deleted.
  Deleted /* ****************** */ = 0b000_000100000,
  HasIterationItems /* ******** */ = 0b000_001000000,
  InflatedIterationItems /* *** */ = 0b000_010000000,
  /// Marks if the vnode is a cursor (has priority set).
  Cursor /* ******************* */ = 0b000_100000000,
  /// Flags for Namespace
  NAMESPACE_MASK /* *********** */ = 0b011_000000000,
  NEGATED_NAMESPACE_MASK /* ** */ = ~0b011_000000000,
  NS_html /* ****************** */ = 0b000_000000000, // http://www.w3.org/1999/xhtml
  NS_svg /* ******************* */ = 0b001_000000000, // http://www.w3.org/2000/svg
  NS_math /* ****************** */ = 0b010_000000000, // http://www.w3.org/1998/Math/MathML
  /// Marks if the vnode has a target element for external projection rendering.
  HasTargetElement /* ********* */ = 0b100_000000000,
}

export const enum VNodeFlagsIndex {
  mask /* ************** */ = 0b111_111111111,
  shift /* ************* */ = 12,
}

export const enum VNodeProps {
  flags = 0,
  parent = 1,
  previousSibling = 2,
  nextSibling = 3,
}

export const enum ElementVNodeProps {
  firstChild = 4,
  lastChild = 5,
  element = 6,
  elementName = 7,
  PROPS_OFFSET = 8,
}

/** @internal */
// export type ElementVNode = [
//   /// COMMON: VNodeProps
//   VNodeFlags.Element, ////////////// 0 - Flags
//   VNode | null, /////////////// 1 - Parent
//   VNode | null, /////////////// 2 - Previous sibling
//   VNode | null, /////////////// 3 - Next sibling
//   /// SPECIFIC: ElementVNodeProps
//   VNode | null | undefined, /// 4 - First child - undefined if children need to be materialize
//   VNode | null | undefined, /// 5 - Last child - undefined if children need to be materialize
//   Element, //////////////////// 6 - Element
//   string | undefined, ///////// 7 - tag
//   /// Props
//   (string | null)[], /////// 8 - attrs
// ] & { __brand__: 'ElementVNode' };

export const enum TextVNodeProps {
  node = 4,
  text = 5,
}

/** @internal */
// export type TextVNode = [
//   /// COMMON: VNodeProps
//   VNodeFlags.Text | VNodeFlags.Inflated, // 0 - Flags
//   VNode | null, ///////////////// 1 - Parent
//   VNode | null, ///////////////// 2 - Previous sibling
//   VNode | null, ///////////////// 3 - Next sibling
//   /// SPECIFIC: TextVNodeProps
//   Text | null | undefined, ////// 4 - TextNode or SharedTextNode if Flags.SharedText
//   string, /////////////////////// 5 - text content
// ] & { __brand__: 'TextVNode' };

export const enum VirtualVNodeProps {
  firstChild = ElementVNodeProps.firstChild,
  lastChild = ElementVNodeProps.lastChild,
  PROPS_OFFSET = 6,
}

/** @internal */
// export type VirtualVNode = [
//   /// COMMON: VNodeProps
//   VNodeFlags.Virtual, ///////////// 0 - Flags
//   VNode | null, /////////////// 1 - Parent
//   VNode | null, /////////////// 2 - Previous sibling
//   VNode | null, /////////////// 3 - Next sibling
//   /// SPECIFIC: VirtualVNodeProps
//   VNode | null, /////////////// 4 - First child
//   VNode | null, /////////////// 5 - Last child
//   /// Props
//   (string | null | boolean)[], /////// 6 - attrs
// ] & { __brand__: 'FragmentNode' & 'HostElement' };

/** @internal */
// export type VNode = ElementVNode | TextVNode | VirtualVNode;

/** @public */
export interface RenderOptions {
  serverData?: Record<string, any>;
}

/** @public */
export interface RenderResult {
  cleanup(): void;
}
