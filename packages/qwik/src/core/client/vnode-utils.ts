/**
 * @file
 *
 *   VNode is a DOM like API for walking the DOM but it:
 *
 *   1. Encodes virtual nodes which don't exist in the DOM
 *   2. Can serialize as part of SSR and than deserialize on the client.
 *
 *   # Virtual
 *
 *   You can think of a Virtual node just like an additional `<div>` in that it groups related child
 *   nodes together. But unlike a `<div>` which has a real DOM node and hence implications for CSS,
 *   Virtual nodes have no DOM impact, they are invisible.
 *
 *   # Portal
 *
 *   Two Virtual nodes can be linked together to form a Portal. Portals are useful for projecting
 *   content or just rendering content in a different location in the tree, while maintaining a
 *   logical relationship.
 *
 *   Portals have:
 *
 *   - Portal Source: A Virtual node which can refer to one ore more Destination Portals by name.
 *   - Destination Portal: A Virtual node which acts as a destination but also has a pointer back to the
 *       Portal Source
 *
 *   ## Example:
 *
 *   Given this code:
 *
 *   ```typescript
 *   const Parent = component$(() => {
 *     return (
 *       <Child>
 *         Projection Content
 *         <span q:slot="secondary">Secondary Content</span>
 *         <span q:slot="other">Other Content</span>
 *       </Child>
 *     };
 *   });
 *
 *   const Child = component$(() => {
 *     return (
 *       <div>
 *         <Slot>Default Primary</Slot>
 *         <Slot name="secondary">Default Secondary</Slot>
 *       </div>
 *     );
 *   });
 *
 *   render(<body><main><Parent/></main><body>);
 * ```
 *
 *   Will render like so:
 *
 *   ```html
 *   <body>
 *     <main>
 *       <Virtual Parent q:portal=":3A;secondary:3B;other:5A" q:id="2A">
 *         <Virtual Child>
 *           <div>
 *             <Virtual Slot q:id="3A" q:portal="^:2A;:3A"> Projection Content </Virtual>
 *             <Virtual Slot q:id="3B" q:portal="^:2A;:3B">
 *               <span q:slot="secondary">Secondary Content</span>
 *             </Virtual>
 *           </div>
 *         </Virtual>
 *       </Virtual>
 *     </main>
 *     <q:template>
 *       <Virtual q:portal="^:2A" q:id="5A">
 *         <span q:slot="other">Other Content</span>
 *       </Virtual>
 *       <Virtual q:portal="^:2A" q:id="3A">
 *         Default Primary
 *       </Virtual>
 *       <Virtual q:portal="^:2A" q:id="3B">
 *         Default Secondary
 *       </Virtual>
 *     <q:template>
 *   </body>
 * ```
 *
 *   Explanation:
 *
 *   - `q:portal=":3A;secondary:3B;other:5A"`
 *
 *       - Name: ``; Ref: `3A` - Where the default content went.
 *       - Name: `secondary`; Ref: `3B` - Where the 'secondary' content went.
 *       - Name: `other`; Ref: `%A` - Where the `other` content went. (Notice in this case the content is
 *               left over and os it ends up en the `q:templates`. We can share one '<q:template>`
 *               for all left over content.)
 *   - `q:portal="^:2A;:3A"`
 *
 *       - Name: `^`; Ref: `2A` - Special pointer to the parent portal
 *       - Name: ``; Ref: `3A` - Location of the default content in case there is nothing projected here.
 *
 *   ## Rendering
 *
 *   During SSR, the rendered can delay rendering the JSX nodes until correct portal comes up. The ID
 *   system is already can make lazy references to the Nodes.
 *
 *   Client side rendering does not need to deal with IDs or `<q:template>` as un-rendered vNodes do
 *   not need to be serialized into DOM, and can remain on heap.
 *
 *   ## Context
 *
 *   When looking up context it is possible to follow you real render parents or follow the portals.
 *   All information is encoded in the portals.
 *
 *   ## Slot Projection
 *
 *   The ultimate user of portals is Slot projection. But the vNode do not understand slots, rather
 *   they understand portal primitives which makes Slot implementation much simpler.
 *
 *   NOTE: The portals need to have IDs during serialization only. Once runtime takes over, there is
 *   no need to have IDs or to write overflow to the `<q:template>`
 */

import { isDev } from '@qwik.dev/core/build';
import { qTest } from '../shared/utils/qdev';
import { qwikDebugToString } from '../debug';
import { assertDefined, assertEqual, assertFalse, assertTrue } from '../shared/error/assert';
import { codeToText, QError, qError } from '../shared/error/error';
import { logError } from '../shared/utils/log';
import {
  type Container,
  DEBUG_TYPE,
  QContainerValue,
  type QElement,
  type qWindow,
  VirtualType,
  VirtualTypeName,
} from '../shared/types';
import { isText } from '../shared/utils/element';
import {
  dangerouslySetInnerHTML,
  debugStyleScopeIdPrefixAttr,
  ELEMENT_ID,
  ELEMENT_PROPS,
  ELEMENT_SEQ,
  ELEMENT_SEQ_IDX,
  ITERATION_ITEM_MULTI,
  ITERATION_ITEM_SINGLE,
  OnRenderProp,
  QComponentHash,
  Q_PROPS_SEPARATOR,
  QContainerAttr,
  QContainerAttrEnd,
  QContainerIsland,
  QContainerIslandEnd,
  QCtxAttr,
  QIgnore,
  QIgnoreEnd,
  QScopedStyle,
  QSlot,
  QStyle,
  QPendingResolved,
  QPendingResultParent,
  QTargetElement,
} from '../shared/utils/markers';
import { isHtmlElement } from '../shared/utils/types';
import {
  VNodeDataChar,
  VNODE_TABLE_INDEX_SCALE,
  getSegmentVNodeRefId,
  type VNodeRecord,
} from '../shared/vnode-data-types';
import {
  _getQContainerElement,
  getDomContainer,
  getDomContainerFromQContainerElement,
} from './dom-container';
import {
  type ClientContainer,
  type ContainerElement,
  type QDocument,
  VNodeFlags,
  VNodeFlagsIndex,
} from './types';
import {
  getNewElementNamespaceData,
  vnode_cloneElementWithNamespace,
  vnode_getElementNamespaceFlags,
} from './vnode-namespace';
import { mergeMaps } from '../shared/utils/maps';
import { isHtmlAttributeAnEventName } from '../shared/utils/event-names';
import { VNode } from '../shared/vnode/vnode';
import { ElementVNode } from '../shared/vnode/element-vnode';
import { TextVNode } from '../shared/vnode/text-vnode';
import { VirtualVNode } from '../shared/vnode/virtual-vnode';
import { addVNodeOperation, markVNodeDirty } from '../shared/vnode/vnode-dirty';
import { ChoreBits } from '../shared/vnode/enums/chore-bits.enum';
import { NODE_DIFF_DATA_KEY } from '../shared/cursor/cursor-props';
import { EffectProperty } from '../reactive-primitives/types';
import {
  createTranslatedTextNode,
  getOriginalText,
  getTranslatedStandIn,
  getTranslatedTextNode,
  isTranslatedText,
  isTranslatorTextNode,
} from './translated-text';
import {
  createDeleteOperation,
  createInsertOrMoveOperation,
  createRemoveAllChildrenOperation,
  createSetAttributeOperation,
  createSetTextOperation,
  DeleteOperation,
  InsertOrMoveOperation,
  RemoveAllChildrenOperation,
  SetAttributeOperation,
  SetTextOperation,
} from '../shared/vnode/types/dom-vnode-operation';
import { isCursor } from '../shared/cursor/cursor';
import type { EventHandler } from '../shared/jsx/types/jsx-qwik-attributes';
import { _EFFECT_BACK_REF } from '../reactive-primitives/backref';
import type { VNodeOperation } from '../shared/vnode/types/dom-vnode-operation';
import { _flushJournal } from '../shared/cursor/cursor-flush';
import { createFastGetter, fastGetter } from './prototype-utils';
import { decodeVNodeDataString } from '../shared/utils/character-escaping';
import { isQrl } from '../shared/qrl/qrl-utils';
import { emitEvent } from '../shared/qrl/qrl-class';
import { runQrl } from '../shared/qrl/handler-qrls';
import { parseQRL } from '../shared/serdes/index';
import { runEventHandlerQRL } from './run-qrl';
import type { QRL } from '../shared/qrl/qrl.public';

//////////////////////////////////////////////////////////////////////////////////////////////////////

/** @internal */
export type VNodeJournal = Array<VNodeOperation>;

//////////////////////////////////////////////////////////////////////////////////////////////////////

export const vnode_newElement = (
  element: Element,
  elementName: string,
  key: string | null = null
): ElementVNode => {
  isDev && assertEqual(fastNodeType(element), 1 /* ELEMENT_NODE */, 'Expecting element node.');
  const vnode: ElementVNode = new ElementVNode(
    key,
    VNodeFlags.Element | VNodeFlags.Inflated | (-1 << VNodeFlagsIndex.shift), // Flag
    null,
    null,
    null,
    null,
    null,
    null,
    element,
    elementName
  );
  (element as QElement).vNode = vnode;
  return vnode;
};

export const vnode_newUnMaterializedElement = (element: Element): ElementVNode => {
  isDev && assertEqual(fastNodeType(element), 1 /* ELEMENT_NODE */, 'Expecting element node.');
  const vnode: ElementVNode = new ElementVNode(
    null,
    VNodeFlags.Element | (-1 << VNodeFlagsIndex.shift), // Flag
    null,
    null,
    null,
    null,
    undefined,
    undefined,
    element,
    undefined
  );
  (element as QElement).vNode = vnode;
  return vnode;
};

export const vnode_newSharedText = (
  previousTextNode: TextVNode | null,
  sharedTextNode: Text | null,
  textContent: string | undefined
): TextVNode => {
  isDev &&
    sharedTextNode &&
    assertEqual(fastNodeType(sharedTextNode), 3 /* TEXT_NODE */, 'Expecting text node.');
  const vnode: TextVNode = new TextVNode(
    VNodeFlags.Text | (-1 << VNodeFlagsIndex.shift), // Flag
    null, // Parent
    previousTextNode, // Previous TextNode (usually first child)
    null, // Next sibling
    null,
    sharedTextNode,
    textContent
  );
  return vnode;
};

export const vnode_newText = (textNode: Text, textContent: string | undefined): TextVNode => {
  const vnode: TextVNode = new TextVNode(
    VNodeFlags.Text | VNodeFlags.Inflated | (-1 << VNodeFlagsIndex.shift), // Flags
    null, // Parent
    null, // No previous sibling
    null, // We may have a next sibling.
    null,
    textNode, // TextNode
    textContent // Text Content
  );
  isDev && assertEqual(fastNodeType(textNode), 3 /* TEXT_NODE */, 'Expecting text node.');
  isDev && assertFalse(vnode_isElementVNode(vnode), 'Incorrect format of TextVNode.');
  isDev && assertTrue(vnode_isTextVNode(vnode), 'Incorrect format of TextVNode.');
  isDev && assertFalse(vnode_isVirtualVNode(vnode), 'Incorrect format of TextVNode.');
  return vnode;
};

/** @internal */
export const vnode_newVirtual = (): VirtualVNode => {
  const vnode: VirtualVNode = new VirtualVNode(
    null,
    VNodeFlags.Virtual | (-1 << VNodeFlagsIndex.shift), // Flags
    null,
    null,
    null,
    null,
    null,
    null
  );
  isDev && assertFalse(vnode_isElementVNode(vnode), 'Incorrect format of TextVNode.');
  isDev && assertFalse(vnode_isTextVNode(vnode), 'Incorrect format of TextVNode.');
  isDev && assertTrue(vnode_isVirtualVNode(vnode), 'Incorrect format of TextVNode.');
  return vnode;
};

//////////////////////////////////////////////////////////////////////////////////////////////////////

/** @internal */
export const vnode_isVNode = (vNode: any): vNode is VNode => {
  return vNode instanceof VNode;
};

/** @internal */
export const vnode_isElementVNode = (vNode: VNode): vNode is ElementVNode => {
  return (vNode.flags & VNodeFlags.Element) === VNodeFlags.Element;
};

export const vnode_isElementOrTextVNode = (vNode: VNode): vNode is ElementVNode | TextVNode => {
  isDev && assertDefined(vNode, 'Missing vNode');
  const flag = vNode.flags;
  return (flag & VNodeFlags.ELEMENT_OR_TEXT_MASK) !== 0;
};

export const vnode_isElementOrVirtualVNode = (
  vNode: VNode
): vNode is ElementVNode | VirtualVNode => {
  isDev && assertDefined(vNode, 'Missing vNode');
  const flag = vNode.flags;
  return (flag & VNodeFlags.ELEMENT_OR_VIRTUAL_MASK) !== 0;
};

/** @internal */
export const vnode_isMaterialized = (vNode: VNode): boolean => {
  isDev && assertDefined(vNode, 'Missing vNode');
  const flag = vNode.flags;
  return (
    (flag & VNodeFlags.Element) === VNodeFlags.Element &&
    (vNode as ElementVNode).firstChild !== undefined &&
    (vNode as ElementVNode).lastChild !== undefined
  );
};

/** @internal */
export const vnode_isTextVNode = (vNode: VNode): vNode is TextVNode => {
  return (vNode.flags & VNodeFlags.Text) === VNodeFlags.Text;
};

/** @internal */
export const vnode_isVirtualVNode = (vNode: VNode): vNode is VirtualVNode => {
  return (vNode.flags & VNodeFlags.Virtual) === VNodeFlags.Virtual;
};

export const vnode_isProjection = (vNode: VNode): vNode is VirtualVNode => {
  isDev && assertDefined(vNode, 'Missing vNode');
  const flag = vNode.flags;
  return (
    (flag & VNodeFlags.Virtual) === VNodeFlags.Virtual && vnode_getProp(vNode, QSlot, null) !== null
  );
};

const ensureTextVNode = (vNode: VNode): TextVNode => {
  isDev &&
    assertTrue(
      vnode_isTextVNode(vNode),
      'Expecting TextVNode was: ' + vnode_getNodeTypeName(vNode)
    );
  return vNode as TextVNode;
};

const ensureElementOrVirtualVNode = (vNode: VNode) => {
  isDev && assertDefined(vNode, 'Missing vNode');
  isDev &&
    assertTrue(
      (vNode.flags & VNodeFlags.ELEMENT_OR_VIRTUAL_MASK) !== 0,
      'Expecting ElementVNode or VirtualVNode was: ' + vnode_getNodeTypeName(vNode)
    );
};

export const ensureElementVNode = (vNode: VNode): ElementVNode => {
  isDev &&
    assertTrue(
      vnode_isElementVNode(vNode),
      'Expecting ElementVNode was: ' + vnode_getNodeTypeName(vNode)
    );
  return vNode as ElementVNode;
};

export const vnode_getNodeTypeName = (vNode: VNode): string => {
  if (vNode) {
    const flags = vNode.flags;
    switch (flags & VNodeFlags.TYPE_MASK) {
      case VNodeFlags.Element:
        return 'Element';
      case VNodeFlags.Virtual:
        return 'Virtual';
      case VNodeFlags.Text:
        return 'Text';
    }
  }
  return '<unknown>';
};

/** @internal */
export const vnode_getProp = <T = unknown>(
  vNode: VNode,
  key: string,
  getObject: ((id: string) => unknown) | null
): T | null => {
  if (vnode_isElementVNode(vNode) || vnode_isVirtualVNode(vNode)) {
    const value = vNode.props?.[key] ?? null;
    if (typeof value === 'string' && getObject) {
      const result = getObject(value) as T | null;
      vNode.props![key] = result;
      return result;
    }
    return value as T | null;
  }
  return null;
};

/** @internal */
export const vnode_setProp = (vNode: VNode, key: string, value: unknown) => {
  const isNullItem = key === ITERATION_ITEM_SINGLE && value === null;
  if (value == null && !isNullItem && vNode.props) {
    delete vNode.props[key];
  } else {
    vNode.props ||= {};
    vNode.props[key] = value;
  }
};

export const vnode_setAttr = (
  journal: VNodeJournal,
  vNode: VNode,
  key: string,
  value: any,
  scopedStyleIdPrefix: string | null = null
) => {
  if (vnode_isElementVNode(vNode)) {
    qTest &&
      scopedStyleIdPrefix &&
      vnode_setProp(vNode, debugStyleScopeIdPrefixAttr, scopedStyleIdPrefix);
    vnode_setProp(vNode, key, value);
    addVNodeOperation(
      journal,
      createSetAttributeOperation(
        vNode.node,
        key,
        value,
        scopedStyleIdPrefix,
        (vNode.flags & VNodeFlags.NS_svg) !== 0
      )
    );
  }
};

export const registerQwikLoaderEvent = (container: ClientContainer, eventName: string) => {
  const win = qTest
    ? (container.document.defaultView as qWindow | null)
    : (window as unknown as qWindow);
  if (win) {
    (win._qwikEv ||= [] as any).push(eventName);
  }
};

export const vnode_ensureElementKeyInflated = (vnode: ElementVNode) => {
  if (vnode.key) {
    return;
  }
  const value = fastGetAttribute(vnode.node, Q_PROPS_SEPARATOR);
  if (value) {
    vnode.key = value;
  }
};

/** @internal */
export const vnode_ensureElementInflated = (container: Container, vnode: VNode) => {
  if ((vnode.flags & VNodeFlags.INFLATED_TYPE_MASK) === VNodeFlags.Element) {
    const elementVNode = vnode as ElementVNode;
    elementVNode.flags ^= VNodeFlags.Inflated;
    const element = elementVNode.node as QElement;
    const attributes = element.attributes;
    let isConst = false;
    for (let idx = 0; idx < attributes.length; idx++) {
      const attr = attributes[idx];
      const key = attr.name;
      // We need to grab all handlers, even const ones, because as soon as qDispatch exists, qwikloader will use it
      if (isHtmlAttributeAnEventName(key)) {
        registerQrlHandlers(attr, key, container, element);
        continue;
      }
      if (isConst) {
        // Do nothing, we're only interested in recovering event handlers from the const attributes.
      } else if (key === Q_PROPS_SEPARATOR || !key) {
        // SVG in Domino does not support ':' so it becomes an empty string.
        // all attributes after the ':' are considered immutable, and so we ignore them.
        const value = attr.value;
        if (value) {
          // don't assign empty string as a key
          elementVNode.key = value;
        }
        isConst = true;
      } else if (key.startsWith(QContainerAttr)) {
        const value = attr.value;
        if (value === QContainerValue.HTML) {
          vnode_setProp(elementVNode, 'dangerouslySetInnerHTML', element.innerHTML);
        } else if (value === QContainerValue.TEXT && 'value' in element) {
          vnode_setProp(elementVNode, 'value', element.value);
        }
      } else {
        const value = attr.value;
        vnode_setProp(elementVNode, key, value);
      }
    }
    if (
      vnode_getProp<unknown>(elementVNode, ITERATION_ITEM_SINGLE, null) !== null ||
      vnode_getProp<unknown>(elementVNode, ITERATION_ITEM_MULTI, null) !== null
    ) {
      vnode.flags |= VNodeFlags.HasIterationItems;
    }
  }
};

const unwrapEventHandlerQrl = (
  handler: ReturnType<typeof parseQRL>
): QRL<(...args: any[]) => void> => {
  if (handler.$hash$ === runQrl().$hash$) {
    const innerHandler = handler.getCaptured()?.[0];
    if (isQrl(innerHandler)) {
      return innerHandler as QRL<(...args: any[]) => void>;
    }
  }
  return handler as QRL<(...args: any[]) => void>;
};

function registerQrlHandlers(attr: Attr, key: string, container: Container, element: QElement) {
  const value = attr.value;
  const scopedKebabName = key.slice(2);
  const qrls = value.split('|');
  const handlers: EventHandler[] = [];
  for (let i = 0; i < qrls.length; i++) {
    const handler = unwrapEventHandlerQrl(parseQRL(qrls[i], container));
    // These QRLs are mostly _run and _task and don't need wrapping with retryOnPromise
    handlers.push(runEventHandlerQRL.bind(null, handler));
  }
  (element._qDispatch ||= {})[scopedKebabName] = handlers.length === 1 ? handlers[0] : handlers;
}

/** Walks the direct children of a parent node and calls the callback for each child. */
export function vnode_walkDirectChildren(
  journal: VNodeJournal,
  vParent: VNode,
  callback?: (vNode: ElementVNode | TextVNode, vParent: VNode | null) => boolean | void
): void {
  let vNode = vnode_getFirstChild(vParent);
  while (vNode) {
    if (vnode_isTextVNode(vNode)) {
      vnode_ensureTextInflated(journal, vNode);
      callback?.(vNode, vParent);
    } else if (vnode_isElementVNode(vNode)) {
      callback?.(vNode, vParent);
    } else {
      // for virtual nodes, we need to walk their children
      vnode_walkDirectChildren(journal, vNode, callback);
    }
    vNode = vNode.nextSibling as VNode | null;
  }
}

/** Walks the VNode tree and materialize it using `vnode_getFirstChild`. */
export function vnode_walkVNode(
  vNode: VNode,
  callback?: (vNode: VNode, vParent: VNode | null) => boolean | void
): void {
  let vCursor: VNode | null = vNode;
  // Depth first traversal
  if (vnode_isTextVNode(vNode)) {
    callback?.(vNode, null);
    return;
  }
  let vParent: VNode | null = null;
  do {
    if (callback?.(vCursor, vParent)) {
      return;
    }
    const vFirstChild = vnode_getFirstChild(vCursor);
    if (vFirstChild) {
      vCursor = vFirstChild;
      continue;
    }
    // Out of children
    if (vCursor === vNode) {
      // we are where we started, this means that vNode has no children, so we are done.
      return;
    }
    // Out of children, go to next sibling
    const vNextSibling = vCursor.nextSibling as VNode | null;
    if (vNextSibling) {
      vCursor = vNextSibling;
      continue;
    }
    // Out of siblings, go to parent
    vParent = vCursor.parent;
    while (vParent) {
      if (vParent === vNode) {
        // We are back where we started, we are done.
        return;
      }
      const vNextParentSibling = vParent.nextSibling as VNode | null;
      if (vNextParentSibling) {
        vCursor = vNextParentSibling;
        break;
      }
      vParent = vParent.parent;
    }
    if (vParent == null) {
      // We are done.
      return;
    }
  } while (true as boolean);
}

export function vnode_getDOMContainer(vNode: VNode): ClientContainer | null {
  let cursor: VNode | null = vNode;
  while (cursor) {
    if (vnode_isElementVNode(cursor)) {
      const qContainerElement = _getQContainerElement(cursor.node);
      if (!qContainerElement) {
        return null;
      }
      return getDomContainerFromQContainerElement(qContainerElement!);
    }
    cursor = cursor.parent;
  }
  return null;
}

/**
 * Returns the previous/next sibling but from the point of view of the DOM.
 *
 * Given:
 *
 * ```
 * <div>
 *   <>a</>
 *   <>
 *     <></>
 *     <>b</>
 *     <></>
 *   </>
 *   <>c</>
 * </div>
 * ```
 *
 * Then:
 *
 * - Next: if we start at `a` the next DOM sibling is `b`, than `c`.
 * - Previous: if we start at `c` the next DOM sibling is `b`, than `a`.
 *
 * @param vNode - Starting node
 * @param nextDirection - Direction to search true=next, false=previous
 * @param descend - If true, than we will descend into the children first.
 * @returns
 */
// TODO: split this function into two, one for next and one for previous.
const vnode_getDomSibling = (
  vNode: VNode,
  nextDirection: boolean,
  descend: boolean
): ElementVNode | TextVNode | null => {
  let cursor: VNode | null = vNode;
  // first make sure we have a DOM node or no children.
  while (descend && cursor && vnode_isVirtualVNode(cursor)) {
    const child: VNode | null | undefined = nextDirection ? cursor.firstChild : cursor.lastChild;
    if (!child) {
      break;
    }
    if (child.flags & VNodeFlags.ELEMENT_OR_TEXT_MASK) {
      return child as ElementVNode | TextVNode;
    }
    cursor = child;
  }
  while (cursor) {
    // Look at the previous/next sibling.
    let sibling: VNode | null | undefined = nextDirection
      ? cursor.nextSibling
      : cursor.previousSibling;
    if (sibling && sibling.flags & VNodeFlags.ELEMENT_OR_TEXT_MASK && vnode_getNode(sibling)) {
      // we found a previous/next DOM node, return it.
      return sibling as ElementVNode | TextVNode;
    } else if (!sibling) {
      // If we don't have a sibling than walk up the tree until you find one.
      let virtual: VNode | null | undefined = cursor.parent;
      if (virtual && !vnode_isVirtualVNode(virtual)) {
        return null;
      }
      while (
        virtual &&
        !(sibling = nextDirection ? virtual.nextSibling : virtual.previousSibling)
      ) {
        virtual = virtual.parent;

        if (virtual && !vnode_isVirtualVNode(virtual)) {
          // the parent node is not virtual, so we are done here.
          return null;
        }
      }
      if (!sibling) {
        // If we did not find a sibling, than we are done.
        return null;
      }
      if (vnode_isTextVNode(sibling) && virtual && vnode_isElementVNode(virtual)) {
        // sibling to the real element is a text node, this is not a sibling
        return null;
      }
    }
    // At this point `sibling` is a next node to look at.
    // Next step is to descend until we find a DOM done.
    while (sibling) {
      cursor = sibling;
      if (cursor.flags & VNodeFlags.ELEMENT_OR_TEXT_MASK && vnode_getNode(cursor)) {
        // we have to check that we actually have a node, because it could be a text node which is
        // zero length and which does not have a representation in the DOM.
        return cursor as ElementVNode | TextVNode;
      }
      sibling = nextDirection
        ? (cursor as VirtualVNode).firstChild
        : (cursor as VirtualVNode).lastChild;
    }
    // If we are here we did not find anything and we need to go up the tree again.
  }
  return null;
};

export const vnode_ensureTextInflated = (journal: VNodeJournal, vnode: TextVNode) => {
  const textVNode = ensureTextVNode(vnode);
  const flags = textVNode.flags;
  if ((flags & VNodeFlags.Inflated) === 0) {
    const parentNode = vnode_getDomParent(vnode, true);
    isDev && assertDefined(parentNode, 'Missing parent node.');
    const sharedTextNode = textVNode.node as Text;
    if (__EXPERIMENTAL__.pageTranslation) {
      const translation = sharedTextNode && getTranslatedStandIn(sharedTextNode);
      if (translation) {
        return vnode_inflateTranslatedText(journal, textVNode, parentNode!, translation);
      }
    }
    const doc = fastOwnerDocument(parentNode!);
    // Walk the previous siblings and inflate them.
    let vCursor = vnode_getDomSibling(vnode, false, true);
    // If text node is 0 length, than there is no text node.
    // In that case we use the next node as a reference, in which
    // case we know that the next node MUST be either NULL or an Element.
    const node = vnode_getDomSibling(vnode, true, true);
    const insertBeforeNode: Element | Text | null =
      sharedTextNode ||
      (((node && vnode_isElementVNode(node) ? node.node : node?.node) || null) as
        | Element
        | Text
        | null);

    // Only text vnodes that still point at the same SSR Text node belong to this run. A keyed diff can make text
    // vnodes from two different SSR Text nodes adjacent (e.g. it removed the element that separated them), and
    // splitting across them duplicates or overwrites text.
    let lastPreviousTextNode = insertBeforeNode;
    while (vCursor && vnode_isTextVNode(vCursor) && vCursor.node === sharedTextNode) {
      if ((vCursor.flags & VNodeFlags.Inflated) === 0) {
        const textNode = doc.createTextNode(vCursor.text!);
        addVNodeOperation(
          journal,
          createInsertOrMoveOperation(textNode, parentNode!, lastPreviousTextNode)
        );
        lastPreviousTextNode = textNode;
        vCursor.node = textNode;
        vCursor.flags |= VNodeFlags.Inflated;
      }
      vCursor = vnode_getDomSibling(vCursor, false, true);
    }
    // Walk the next siblings and inflate them.
    vCursor = vnode;
    while (vCursor && vnode_isTextVNode(vCursor) && vCursor.node === sharedTextNode) {
      const next = vnode_getDomSibling(vCursor, true, true);
      const isLastNode = !next || !vnode_isTextVNode(next) || next.node !== sharedTextNode;
      if ((vCursor.flags & VNodeFlags.Inflated) === 0) {
        if (isLastNode && sharedTextNode) {
          addVNodeOperation(journal, createSetTextOperation(sharedTextNode, vCursor.text!));
        } else {
          const textNode = doc.createTextNode(vCursor.text!);
          addVNodeOperation(
            journal,
            createInsertOrMoveOperation(textNode, parentNode!, insertBeforeNode)
          );
          vCursor.node = textNode;
        }
        vCursor.flags |= VNodeFlags.Inflated;
      }
      vCursor = next;
    }
  }
};

/** Inflates the text vnodes of a sentence that a page translator replaced with `translation`. */
const vnode_inflateTranslatedText = (
  journal: VNodeJournal,
  vnode: TextVNode,
  parentNode: Element,
  translation: Element | Text
) => {
  const sharedTextNode = vnode.node as Text;
  const doc = fastOwnerDocument(parentNode);
  let vCursor = vnode_getDomSibling(vnode, false, true);
  const isShared =
    vCursor?.node === sharedTextNode ||
    vnode_getDomSibling(vnode, true, true)?.node === sharedTextNode;
  const isTextUnknown = getOriginalText(translation) === undefined;
  // Without its original text a translation can't be split, so its vnodes have to render again.
  const container = isTextUnknown && isShared ? getDomContainer(parentNode) : null;
  // Text that can't render again only exists in the translation, which then has to stay.
  let isTextLost = false;
  const getInflatedText = (vText: TextVNode): string => {
    if (container && !vnode_rerenderText(container, vText)) {
      isTextLost = true;
    }
    return isTextUnknown ? '' : vText.text!;
  };
  const insertNewTextNode = (vText: TextVNode, text: string, insertBefore: Text): Text => {
    const textNode = doc.createTextNode((vText.text = text));
    addVNodeOperation(journal, createInsertOrMoveOperation(textNode, parentNode, insertBefore));
    return (vText.node = textNode);
  };

  let lastPreviousTextNode = sharedTextNode;
  while (vCursor && vnode_isTextVNode(vCursor) && vCursor.node === sharedTextNode) {
    if ((vCursor.flags & VNodeFlags.Inflated) === 0) {
      const text = getInflatedText(vCursor);
      lastPreviousTextNode = insertNewTextNode(vCursor, text, lastPreviousTextNode);
      vCursor.flags |= VNodeFlags.Inflated;
    }
    vCursor = vnode_getDomSibling(vCursor, false, true);
  }
  vCursor = vnode;
  while (vCursor && vnode_isTextVNode(vCursor) && vCursor.node === sharedTextNode) {
    const next = vnode_getDomSibling(vCursor, true, true);
    const isLastNode = !next || !vnode_isTextVNode(next) || next.node !== sharedTextNode;
    if ((vCursor.flags & VNodeFlags.Inflated) === 0) {
      const text = getInflatedText(vCursor);
      if (!isLastNode || isTextLost) {
        insertNewTextNode(vCursor, text, sharedTextNode);
      } else if (isShared && !isTextUnknown) {
        // The translation also covers the other vnodes, so a new node takes its place.
        vCursor.node = createTranslatedTextNode(translation);
        addVNodeOperation(journal, createSetTextOperation(vCursor.node, text));
      }
      // Otherwise the translation stays in place until its vnode gets a new text.
      vCursor.flags |= VNodeFlags.Inflated;
    }
    vCursor = next;
  }
  if (isTextLost) {
    reportTranslatedTextLost();
  }
};

let isTranslatedTextLostReported = false;
/** Nothing here can restore the text, so the app gets to decide, e.g. to reload the page. */
const reportTranslatedTextLost = () => {
  if (!isTranslatedTextLostReported) {
    isTranslatedTextLostReported = true;
    // Not `qError`: it pauses and rethrows in dev, while the page keeps working here.
    emitEvent('qerror', { error: logError(codeToText(QError.translatedTextLost)) });
  }
};

/**
 * Schedules whatever rendered the text to render again, because a translation replaced it.
 *
 * @returns `false` when nothing on the client can render the text again.
 */
const vnode_rerenderText = (container: ClientContainer, textVNode: TextVNode): boolean => {
  // Projected content is rendered by the owner of the component it is projected into.
  let projectionDepth = 0;
  let vHost: VNode | null = textVNode;
  while (vHost) {
    const vSlotParent: VNode | null | undefined = vnode_isVirtualVNode(vHost)
      ? vHost.slotParent
      : null;
    if (vSlotParent) {
      projectionDepth++;
    }
    vHost = vSlotParent || vHost.parent;
    if (!vHost || !vnode_isVirtualVNode(vHost)) {
      continue;
    }
    const canRender = vnode_getProp(vHost, OnRenderProp, null) !== null;
    if (canRender || vnode_getProp(vHost, QComponentHash, null) !== null) {
      if (projectionDepth > 0) {
        projectionDepth--;
        continue;
      }
      // The server only serializes the render function of a component that can render again.
      if (canRender) {
        markVNodeDirty(container, vHost, ChoreBits.COMPONENT);
      }
      return canRender;
    }
    const signals = vHost[_EFFECT_BACK_REF]?.get(EffectProperty.VNODE)?.backRef;
    if (projectionDepth === 0 && signals?.size) {
      // A component render skips a signal it already tracks, so the signal has to diff again.
      vnode_setProp(vHost, NODE_DIFF_DATA_KEY, signals.values().next().value);
      markVNodeDirty(container, vHost, ChoreBits.NODE_DIFF);
      return true;
    }
  }
  return false;
};

/**
 * Where a vnode is in the document: the index of its element, then the index of each child on the
 * way down. Text state writes it as `12AB`, binary state as `12` or `[12, 0, 1]`.
 */
export type VNodeRefId = string | number | number[];

export const vnode_locate = (rootVNode: ElementVNode, id: VNodeRefId | Element): VNode => {
  ensureElementVNode(rootVNode);
  let vNode: VNode = rootVNode;
  const containerElement = rootVNode.node as ContainerElement;
  const qVNodeRefs = containerElement.qVNodeRefs;
  let elementOffset: number = -1;
  let refElement: Element | VNode;
  const localId = typeof id === 'string' ? id : '';
  const isRefId = typeof id !== 'object' || Array.isArray(id);
  if (isRefId) {
    isDev && assertDefined(qVNodeRefs, 'Missing qVNodeRefs.');
    elementOffset = typeof id === 'number' ? id : Array.isArray(id) ? id[0] : parseInt(localId);
    refElement = qVNodeRefs!.get(elementOffset)!;
  } else {
    refElement = id;

    const qElement = refElement as QElement;
    const cachedVNode = qElement.vNode;
    if (cachedVNode) {
      return cachedVNode;
    }
  }
  isDev && assertDefined(refElement, 'Missing refElement ' + (isRefId ? `for id ${id}` : ''));
  if (!vnode_isVNode(refElement)) {
    // We need to find the vnode.
    let parent = refElement;
    const elementPath: Element[] = [refElement];
    while (parent && parent !== containerElement && !(parent as QElement).vNode) {
      parent = parent.parentElement!;
      elementPath.push(parent);
    }
    // Content of a removed Slot is off the page, but its top elements have vnodes.
    isDev &&
      assertDefined(
        parent,
        `Couldn't find the element inside the container while locating the VNode.`
      );
    if ((parent as QElement).vNode) {
      vNode = (parent as QElement).vNode as ElementVNode;
    }
    // Start at rootVNode and follow the `elementPath` to find the vnode.
    for (let i = elementPath.length - 2; i >= 0; i--) {
      vNode = vnode_getVNodeForChildNode(vNode as ElementVNode, elementPath[i]);
    }

    // Materialization can replace a segment root with its Slot.
    if (
      __EXPERIMENTAL__.pendingBoundary &&
      (refElement as QElement)._qSegmentVNodeData !== undefined
    ) {
      ensureMaterialized(vNode as ElementVNode);
    }
    if (elementOffset != -1) {
      (refElement as QElement).vNode = vNode;
      if (!vnode_isVNode(qVNodeRefs!.get(elementOffset))) {
        qVNodeRefs!.set(elementOffset, vNode);
      }
    }
    if (isRefId) {
      const root = qVNodeRefs!.get(elementOffset);
      if (vnode_isVNode(root)) {
        vNode = root;
      }
    }
  } else {
    vNode = refElement;
  }
  if (__EXPERIMENTAL__.binaryState && Array.isArray(id)) {
    for (let i = 1; i < id.length; i++) {
      vNode = vnode_getChildWithIdx(vNode, id[i]);
    }
  } else if (typeof id === 'string') {
    // process virtual node search.
    const idLength = localId.length;
    let idx = indexOfAlphanumeric(localId, idLength);
    let childIdx = 0;
    while (idx < idLength) {
      const ch = localId.charCodeAt(idx);
      childIdx *= 26 /* a-z */;
      if (ch >= 97 /* a */) {
        // is lowercase
        childIdx += ch - 97 /* a */;
      } else {
        // is uppercase
        childIdx += ch - 65 /* A */;
        vNode = vnode_getChildWithIdx(vNode, childIdx);
        childIdx = 0;
      }
      idx++;
    }
  }
  return vNode;
};

const vnode_getChildWithIdx = (vNode: VNode, childIdx: number): VNode => {
  let child = vnode_getFirstChild(vNode);
  isDev && assertDefined(child, 'Missing child.');
  while (child!.flags >>> VNodeFlagsIndex.shift !== childIdx) {
    child = child!.nextSibling as VNode | null;
    isDev && assertDefined(child, 'Missing child.');
  }
  return child!;
};

const vNodeStack: VNode[] = [];
/** @internal */
export const vnode_getVNodeForChildNode = (
  vNode: ElementVNode,
  childElement: Element
): ElementVNode => {
  ensureElementVNode(vNode);
  let child = vnode_getFirstChild(vNode);
  isDev && assertDefined(child, 'Missing child.');
  while (child && (child instanceof ElementVNode ? child.node !== childElement : true)) {
    if (vnode_isVirtualVNode(child)) {
      const next = child.nextSibling as VNode | null;
      const firstChild = vnode_getFirstChild(child);
      if (firstChild) {
        next && vNodeStack.push(next);
        child = firstChild;
      } else {
        child = next || (vNodeStack.length ? vNodeStack.pop()! : null);
      }
    } else {
      const next = child.nextSibling as VNode | null;
      if (next) {
        child = next;
      } else {
        child = next || vNodeStack.pop()!;
      }
    }
    isDev && assertDefined(child, 'Missing child.');
  }
  while (vNodeStack.length) {
    vNodeStack.pop();
  }
  ensureElementVNode(child!);
  isDev && assertEqual((child as ElementVNode).node, childElement, 'Child not found.');
  // console.log('FOUND', child[VNodeProps.node]?.outerHTML);
  return child as ElementVNode;
};

const indexOfAlphanumeric = (id: string, length: number): number => {
  let idx = id.charCodeAt(0) === 45 /* - */ ? 1 : 0;
  while (idx < length) {
    const ch = id.charCodeAt(idx);
    if (ch >= 48 /* 0 */ && ch <= 57 /* 9 */) {
      idx++;
    } else {
      return idx;
    }
  }
  return length;
};

//////////////////////////////////////////////////////////////////////////////////////////////////////

export const vnode_journalToString = (journal: VNodeJournal): string => {
  const lines = ['JOURNAL:'];
  let idx = 0;
  const length = journal.length;

  function stringify(...args: any[]) {
    lines.push(
      args
        .map((arg) => {
          if (typeof arg === 'string') {
            return arg;
          } else if (arg && isHtmlElement(arg)) {
            const html = arg.outerHTML;
            const hasChildNodes = !!arg.firstElementChild;
            const idx = html.indexOf('>');
            const lastIdx = html.lastIndexOf('<');
            return idx > 0 && hasChildNodes
              ? html.substring(0, idx + 1) + '...' + html.substring(lastIdx)
              : html;
          } else if (arg && isText(arg)) {
            return JSON.stringify(arg.nodeValue);
          } else {
            return String(arg);
          }
        })
        .join(' ')
    );
  }

  while (idx < length) {
    const op = journal[idx++];

    if (op instanceof SetTextOperation) {
      stringify('SetText');
      stringify('  ', op.text);
      stringify('   -->', op.target);
    } else if (op instanceof SetAttributeOperation) {
      stringify('SetAttribute');
      stringify('  ', op.attrName);
      stringify('   key', op.attrName);
      stringify('   val', op.attrValue);
    } else if (op instanceof DeleteOperation) {
      stringify('Delete');
      stringify('   -->', op.target);
    } else if (op instanceof RemoveAllChildrenOperation) {
      stringify('RemoveAllChildren');
      stringify('   -->', op.target);
    } else if (op instanceof InsertOrMoveOperation) {
      stringify('InsertOrMove');
      const parent = op.parent;
      const insertBefore = op.beforeTarget;
      stringify('  ', parent);
      stringify('   -->', op.target);
      if (insertBefore) {
        stringify('      ', insertBefore);
      }
    }
  }
  lines.push('END JOURNAL');
  return lines.join('\n');
};
export const vnode_applyJournal = _flushJournal;

//////////////////////////////////////////////////////////////////////////////////////////////////////

export const vnode_insertElementBefore = (
  journal: VNodeJournal,
  parent: ElementVNode | VirtualVNode,
  newChild: ElementVNode | TextVNode,
  insertBefore: VNode | null
) => {
  ensureElementOrVirtualVNode(parent);
  const parentIsElement = vnode_isElementVNode(parent);
  if (parentIsElement) {
    ensureMaterialized(parent);
  }

  const newChildCurrentParent = newChild.parent as ElementVNode | null;
  if (newChild === insertBefore) {
    // invalid insertBefore. We can't insert before self reference
    // prevent infinity loop and putting self reference to next sibling
    if (newChildCurrentParent) {
      // early return, as the newChild is already in the tree and we are already in the correct position
      return;
    } else {
      // if the newChild is not in the tree, than we insert it at the end of the list
      insertBefore = null;
    }
  }

  vnode_unlinkFromOldParent(journal, newChildCurrentParent, parent, newChild);

  const childNode = newChild.node;
  const parentIsDeleted = parent.flags & VNodeFlags.Deleted;

  const parentNode = parentIsElement ? parent.node : vnode_getDomParent(parent, false);

  if (parentNode && !parentIsDeleted) {
    addVNodeOperation(
      journal,
      createInsertOrMoveOperation(
        childNode as Element | Text,
        parentNode,
        vnode_findInsertBefore(journal, parent, insertBefore)?.node ?? null
      )
    );
  }

  // link newChild into the previous/next list
  vnode_connectSiblings(parent, newChild, insertBefore);
  if (parentIsDeleted) {
    // if the parent is deleted, then the new child is also deleted
    newChild.flags |= VNodeFlags.Deleted;
  }
};

export const vnode_insertVirtualBefore = (
  journal: VNodeJournal,
  parent: ElementVNode | VirtualVNode,
  newChild: VirtualVNode,
  insertBefore: VNode | null
) => {
  ensureElementOrVirtualVNode(parent);
  const parentIsElement = vnode_isElementVNode(parent);
  if (parentIsElement) {
    ensureMaterialized(parent);
  }

  const newChildCurrentParent = newChild.parent as ElementVNode | null;
  if (newChild === insertBefore) {
    // invalid insertBefore. We can't insert before self reference
    // prevent infinity loop and putting self reference to next sibling
    if (newChildCurrentParent) {
      // early return, as the newChild is already in the tree and we are already in the correct position
      return;
    } else {
      // if the newChild is not in the tree, than we insert it at the end of the list
      insertBefore = null;
    }
  }

  if (newChildCurrentParent) {
    // Split SSR-shared text while the virtual is still linked to its siblings. Once unlinked, its last text vnode
    // looks like the end of the run and takes over the shared Text node, dropping the text of the others.
    vnode_walkDirectChildren(journal, newChild);
  }
  vnode_unlinkFromOldParent(journal, newChildCurrentParent, parent, newChild);

  const parentIsDeleted = parent.flags & VNodeFlags.Deleted;
  const targetEl =
    !parentIsElement && parent.flags & VNodeFlags.HasTargetElement
      ? (parent.props?.[QTargetElement] as Element)
      : null;
  const domParentVNode = targetEl
    ? null
    : parentIsElement
      ? parent
      : vnode_getDomParentVNode(parent, false);
  const parentNode = targetEl || domParentVNode?.node;
  const adjustedInsertBefore = vnode_findInsertBefore(journal, parent, insertBefore);
  const adjustedInsertBeforeNode = adjustedInsertBefore?.node ?? null;
  const isProjection = vnode_isProjection(newChild);
  if (isProjection && domParentVNode && (domParentVNode.flags & VNodeFlags.NAMESPACE_MASK) !== 0) {
    const domParentVNode = vnode_getDomParentVNode(parent, false);
    const adjustedInsertBeforeNode =
      vnode_findInsertBefore(journal, parent, insertBefore)?.node ?? null;
    /**
     * Find the parent node and the dom children with the correct namespaces before we unlink the
     * previous node. If we don't do this, we will end up with situations where we inflate text
     * nodes from shared text node not correctly.
     *
     * Example:
     *
     * ```
     * <Component>
     *   <Projection>a</Projection>
     *   <Projection>b</Projection>
     * </Component>
     * ```
     *
     * Projection nodes are virtual nodes, so they don't have a dom parent. They will be written to
     * the q:template element if not visible at the start. Inside the q:template element, the
     * projection nodes will be streamed as single text node "ab". We need to split it, but if we
     * unlink the previous or next sibling, we don't know that after "a" node is "b". So we need to
     * find children first (and inflate them).
     */
    const { elementNamespace, elementNamespaceFlag } = getNewElementNamespaceData(
      domParentVNode,
      newChild
    );
    vnode_walkDirectChildren(journal, newChild, (vNode) => {
      if (vnode_isTextVNode(vNode)) {
        addVNodeOperation(
          journal,
          createInsertOrMoveOperation(vNode.node!, parentNode!, adjustedInsertBeforeNode)
        );
      } else {
        if ((vNode.flags & VNodeFlags.NAMESPACE_MASK) !== elementNamespaceFlag) {
          const newChildElement = vnode_cloneElementWithNamespace(
            vNode,
            domParentVNode!,
            elementNamespace,
            elementNamespaceFlag
          );

          if (newChildElement) {
            vNode.node = newChildElement;
          }
        }
        addVNodeOperation(
          journal,
          createInsertOrMoveOperation(vNode.node!, parentNode!, adjustedInsertBeforeNode)
        );
      }
    });
  } else if (
    // for projection there can be no parent node
    parentNode &&
    !parentIsDeleted
  ) {
    vnode_walkDirectChildren(journal, newChild, (vNode) => {
      addVNodeOperation(
        journal,
        createInsertOrMoveOperation(vNode.node!, parentNode, adjustedInsertBeforeNode)
      );
    });
  }

  vnode_connectSiblings(parent, newChild, insertBefore);
  if (parentIsDeleted) {
    // if the parent is deleted, then the new child is also deleted
    newChild.flags |= VNodeFlags.Deleted;
  }
};

const vnode_findInsertBefore = (
  journal: VNodeJournal,
  parent: ElementVNode | VirtualVNode,
  insertBefore: VNode | null
) => {
  let adjustedInsertBefore: ElementVNode | TextVNode | null = null;
  if (insertBefore == null) {
    if (vnode_isVirtualVNode(parent)) {
      // If `insertBefore` is null, than we need to insert at the end of the list.
      // Well, not quite. If the parent is a virtual node, our "last node" is not the same
      // as the DOM "last node". So in that case we need to look for the "next node" from
      // our parent.
      adjustedInsertBefore = vnode_getDomSibling(parent, true, false);
    }
  } else if (vnode_isVirtualVNode(insertBefore)) {
    // If the `insertBefore` is virtual, than we need to descend into the virtual and find e actual
    adjustedInsertBefore = vnode_getDomSibling(insertBefore, true, true);
  } else {
    adjustedInsertBefore = insertBefore as ElementVNode | TextVNode;
  }
  adjustedInsertBefore &&
    vnode_isTextVNode(adjustedInsertBefore) &&
    vnode_ensureTextInflated(journal, adjustedInsertBefore);
  return adjustedInsertBefore;
};

export const vnode_connectSiblings = (
  parent: ElementVNode | VirtualVNode,
  vNode: VNode,
  vNext: VNode | null
) => {
  const vPrevious = vNext ? vNext.previousSibling : (parent.lastChild as VNode | null);
  if (vNext) {
    vNext.previousSibling = vNode;
  } else {
    parent.lastChild = vNode;
  }
  if (vPrevious) {
    vPrevious.nextSibling = vNode;
  } else {
    parent.firstChild = vNode;
  }
  vNode.previousSibling = vPrevious;
  vNode.nextSibling = vNext;
  vNode.parent = parent;
};

const vnode_unlinkFromOldParent = (
  journal: VNodeJournal,
  currentParent: ElementVNode | VirtualVNode | null,
  newParent: ElementVNode | VirtualVNode,
  newChild: VNode
) => {
  /**
   * Ensure that the previous node is unlinked.
   *
   * We need to do it before finding the adjustedInsertBefore. The problem is when you try to render
   * the same projection multiple times in the same node but under different conditions. We reuse
   * projection nodes, so when this happens, we can end up with a situation where the node is
   * inserted before node above it.
   *
   * Example:
   *
   * ```
   * <>
   *   {props.toggle && <Slot />}
   *   {!props.toggle && (
   *     <>
   *       <Slot />
   *     </>
   *   )}
   * </>
   * ```
   *
   * Projected content:
   *
   * ```
   * <h1>Test</h1>
   * <p>Test content</p>
   * ```
   *
   * If we don't unlink the previous node, we will end up at some point with the following:
   *
   * ```
   * <h1>Test</h1>
   * <p>Test content</p> // <-- inserted before the first h1
   * <h1>Test</h1> // <-- to remove, but still in the tree
   * <p>Test content</p> // <-- to remove
   * ```
   */
  if (
    currentParent &&
    (newChild.previousSibling || newChild.nextSibling || currentParent !== newParent)
  ) {
    vnode_remove(journal, currentParent, newChild, false);
  }
};

/**
 * When a projection vnode is about to be repositioned (moved in the vnode tree), its trailing text
 * node must be inflated before the projection is unlinked from its current sibling chain.
 * `vnode_ensureTextInflated` relies on `vnode_getDomSibling` to locate adjacent text nodes and
 * decide which one is "last" (i.e. the one that gets to reuse the shared SSR DOM `Text` node). Once
 * the projection is unlinked, its `nextSibling` becomes `null`, so `getDomSibling` can no longer
 * cross the boundary to find a trailing sibling such as an empty-string text node — causing
 * `isLastNode` to be `true` prematurely and corrupting the shared DOM text node. Inflating the
 * trailing text node while the siblings are still connected gives it its own fresh DOM node and
 * avoids the corruption.
 *
 * Example:
 *
 * ```
 * <Component>
 *   <button>
 *     <InlineComponent>
 *       <span>
 *         "*"
 *       </span>
 *     </InlineComponent>
 *     <Projection> // <-- this projection when unlinked from the siblings will cause the "test" text node to be considered the last node without inflating it
 *       "test" // <-- this text node is sharing the same DOM node with the ""
 *     </Projection>
 *     "" <-- this text node is sharing the same DOM node with the "test"
 *   </button>
 * </Component>
 * ```
 */
export const vnode_inflateProjectionTrailingText = (
  journal: VNodeJournal,
  projection: VirtualVNode
): void => {
  // Follow lastChild through any inner virtual wrappers to reach the actual trailing text node.
  let last: VNode | null = projection;
  while (last && vnode_isVirtualVNode(last)) {
    last = (last as VirtualVNode).lastChild as VNode | null;
  }
  if (last && vnode_isTextVNode(last) && (last.flags & VNodeFlags.Inflated) === 0) {
    vnode_ensureTextInflated(journal, last as TextVNode);
  }
};

/** @internal */
export const vnode_insertBefore = (
  journal: VNodeJournal,
  parent: ElementVNode | VirtualVNode,
  newChild: VNode,
  insertBefore: VNode | null
) => {
  if (vnode_isElementOrTextVNode(newChild)) {
    vnode_insertElementBefore(journal, parent, newChild, insertBefore);
  } else {
    vnode_insertVirtualBefore(journal, parent, newChild as VirtualVNode, insertBefore);
  }
};

export const vnode_getDomParent = (vnode: VNode, includeProjection: boolean): Element | null => {
  while (vnode && !vnode_isElementVNode(vnode)) {
    if (vnode.flags & VNodeFlags.HasTargetElement) {
      return vnode.props?.[QTargetElement] as Element;
    }
    vnode = (vnode.parent || (includeProjection ? vnode.slotParent : null))!;
  }
  return vnode ? (vnode as ElementVNode).node : null;
};

export const vnode_getDomParentVNode = (
  vnode: VNode,
  includeProjection: boolean
): ElementVNode | null => {
  while (vnode && !vnode_isElementVNode(vnode)) {
    vnode = vnode.parent || (includeProjection ? vnode.slotParent : null)!;
  }
  return vnode;
};

/** @internal */
export const vnode_remove = (
  journal: VNodeJournal,
  vParent: ElementVNode | VirtualVNode,
  vToRemove: VNode,
  removeDOM: boolean
) => {
  isDev &&
    assertTrue(
      vToRemove.parent === vParent ||
        // cleanup() already took a projection its host keeps out of the tree.
        (vToRemove.parent === null &&
          vToRemove.slotParent !== null &&
          vnode_isProjection(vToRemove)),
      'Parent mismatch.'
    );
  if (vnode_isTextVNode(vToRemove)) {
    vnode_ensureTextInflated(journal, vToRemove);
  }

  if (removeDOM) {
    const isInnerHTMLParent = vnode_getProp(vParent, dangerouslySetInnerHTML, null) !== null;
    if (isInnerHTMLParent) {
      // ignore children, as they are inserted via innerHTML
      return;
    }
    if (vnode_isElementOrTextVNode(vToRemove)) {
      addVNodeOperation(journal, createDeleteOperation(vToRemove.node!));
    } else {
      vnode_walkDirectChildren(journal, vToRemove, (vNode) => {
        addVNodeOperation(journal, createDeleteOperation(vNode.node!));
      });
    }
  }

  const vPrevious = vToRemove.previousSibling;
  const vNext = vToRemove.nextSibling;
  if (vPrevious) {
    vPrevious.nextSibling = vNext;
  } else {
    vParent.firstChild = vNext;
  }
  if (vNext) {
    vNext.previousSibling = vPrevious;
  } else {
    vParent.lastChild = vPrevious;
  }
  vToRemove.previousSibling = null;
  vToRemove.nextSibling = null;
};

export const vnode_queryDomNodes = (
  container: Container,
  journal: VNodeJournal,
  vNode: VNode,
  selector: string,
  cb: (element: Element) => void
) => {
  if (vnode_isElementVNode(vNode)) {
    const element = vnode_getNode(vNode) as HTMLElement;
    if (element.matches(selector)) {
      cb(element);
    } else {
      const found = element.querySelectorAll(selector);
      for (let i = 0; i < found.length; i++) {
        cb(found[i]);
      }
    }
  } else {
    let child = vnode_getFirstChild(vNode);
    while (child) {
      vnode_queryDomNodes(container, journal, child, selector, cb);
      child = child.nextSibling as VNode | null;
    }
  }
};

export const vnode_truncate = (
  journal: VNodeJournal,
  vParent: ElementVNode | VirtualVNode,
  vDelete: VNode,
  removeDOM = true
) => {
  isDev && assertDefined(vDelete, 'Missing vDelete.');
  const parent = vnode_getDomParent(vParent, true);
  if (parent && removeDOM) {
    if (vnode_isElementOrTextVNode(vParent)) {
      addVNodeOperation(journal, createRemoveAllChildrenOperation(vParent.node!));
    } else {
      const domParentVNode = vnode_getDomParentVNode(vParent, false);
      if (
        domParentVNode &&
        domParentVNode.firstChild === vParent &&
        domParentVNode.lastChild === vParent
      ) {
        addVNodeOperation(journal, createRemoveAllChildrenOperation(parent));
      } else {
        vnode_walkDirectChildren(journal, vParent, (vNode) => {
          addVNodeOperation(journal, createDeleteOperation(vNode.node!));
        });
      }
    }
  }
  const vPrevious = vDelete.previousSibling;
  if (vPrevious) {
    vPrevious.nextSibling = null;
  } else {
    vParent.firstChild = null;
  }
  vParent.lastChild = vPrevious;
};

//////////////////////////////////////////////////////////////////////////////////////////////////////

/** @internal */
export const vnode_getElementName = (vnode: ElementVNode): string => {
  const elementVNode = ensureElementVNode(vnode);
  let elementName = elementVNode.elementName;
  if (elementName === undefined) {
    const element = elementVNode.node;
    const nodeName = fastNodeName(element)!.toLowerCase();
    elementName = elementVNode.elementName = nodeName;
    elementVNode.flags |= vnode_getElementNamespaceFlags(element);
  }
  return elementName;
};

export const vnode_getText = (textVNode: TextVNode): string => {
  let text = textVNode.text;
  if (text === undefined) {
    text = textVNode.text = textVNode.node!.nodeValue!;
  }
  return text;
};

export const vnode_setText = (journal: VNodeJournal, textVNode: TextVNode, text: string) => {
  vnode_ensureTextInflated(journal, textVNode);
  textVNode.text = text;
  if (__EXPERIMENTAL__.pageTranslation && isTranslatorTextNode(textVNode.node!)) {
    textVNode.node = createTranslatedTextNode(getTranslatedStandIn(textVNode.node!)!);
  }
  addVNodeOperation(journal, createSetTextOperation(textVNode.node!, text));
};

/** @internal */
export const vnode_getFirstChild = (vnode: VNode): VNode | null => {
  if (vnode_isTextVNode(vnode)) {
    return null;
  }
  let vFirstChild = (vnode as ElementVNode | VirtualVNode).firstChild;
  if (
    __EXPERIMENTAL__.pendingBoundary &&
    vFirstChild === undefined &&
    vnode_isElementVNode(vnode) &&
    hasOnlyPendingPlaceholder(vnode.node) &&
    !hasVirtualChild(vnode.node)
  ) {
    return null;
  }
  if (vFirstChild === undefined) {
    vFirstChild = ensureMaterialized(vnode as ElementVNode);
  }
  return vFirstChild;
};

const vnode_materialize = (vNode: ElementVNode) => {
  const element = vNode.node;
  const firstChild = fastFirstChild(element);
  let vNodeData = (fastOwnerDocument(element) as QDocument)?.qVNodeData?.get(element);
  if (__EXPERIMENTAL__.pendingBoundary && !vNodeData) {
    vNodeData = (element as QElement)._qSegmentVNodeData;
    delete (element as QElement)._qSegmentVNodeData;
  }
  const vFirstChild = materialize(vNode, element, firstChild, vNodeData);
  return vFirstChild;
};

export const vnode_materializeSegment = (host: ElementVNode, slot: VirtualVNode): void => {
  const element = host.node as QElement;
  const data = element._qSegmentVNodeData;
  if (data === undefined) {
    return;
  }
  delete element._qSegmentVNodeData;
  const container = getDomContainer(element);
  const segmentId = element.getAttribute(QPendingResultParent)!;
  const refId = getSegmentVNodeRefId(segmentId, 0);
  container.element.qVNodeRefs!.set(refId, slot);
  if (slot.firstChild) {
    return;
  }
  const record = toVNodeRecord(element, data);
  if (record) {
    materializeFromVNodeData(slot, record, element, fastFirstChild(element), segmentId);
  }
};

export const splitVNodeData = (vNodeData: string) => {
  const elementVNodeDataStartIdx = 2;
  const elementVNodeDataEndIdx = vNodeData.indexOf('||', elementVNodeDataStartIdx);
  const elementVNodeData = vNodeData.substring(elementVNodeDataStartIdx, elementVNodeDataEndIdx);
  const virtualVNodeData = vNodeData.substring(elementVNodeDataEndIdx + 2);
  return { elementVNodeData, virtualVNodeData };
};

const materialize = (
  vNode: ElementVNode,
  element: Element,
  firstChild: Node | null,
  vNodeData?: string | number
): VNode | null => {
  vnode_ensureElementKeyInflated(vNode);
  const segmentId = __EXPERIMENTAL__.pendingBoundary
    ? (element as QElement)._qSegment || null
    : null;
  const record = vNodeData === undefined ? 0 : toVNodeRecord(element, vNodeData);
  if (hasRecordChildren(record)) {
    return materializeFromVNodeData(vNode, record as VNodeRecord, element, firstChild, segmentId);
  }
  // The children are as the HTML has them; the record only holds the element's attributes.
  const vFirstChild = materializeFromDOM(vNode, firstChild, segmentId);
  if (!record || !record.length) {
    return vFirstChild;
  }
  materializeFromVNodeData(vNode, record, element, firstChild, segmentId);
  const segmentData = (element as QElement)._qSegmentVNodeData;
  if (__EXPERIMENTAL__.pendingBoundary && segmentData !== undefined) {
    delete (element as QElement)._qSegmentVNodeData;
    const segmentRecord = toVNodeRecord(element, segmentData);
    return segmentRecord
      ? materializeFromVNodeData(vNode, segmentRecord, element, firstChild, segmentId)
      : vFirstChild;
  }
  return vFirstChild;
};

export const ensureMaterialized = (vnode: ElementVNode): VNode | null => {
  const vParent = ensureElementVNode(vnode);
  let vFirstChild = vParent.firstChild;
  if (vFirstChild === undefined) {
    // need to materialize the vNode.
    const element = vParent.node;

    if (vParent.parent && shouldIgnoreChildren(element)) {
      // We have a container with html value, must ignore the content.
      vFirstChild = vParent.firstChild = vParent.lastChild = null;
    } else {
      vFirstChild = vnode_materialize(vParent);
    }
  }
  if (__EXPERIMENTAL__.pendingBoundary && vFirstChild && vnode_isProjection(vFirstChild)) {
    vnode_materializeSegment(vParent, vFirstChild);
  }
  isDev && assertTrue(vParent.firstChild !== undefined, 'Did not materialize.');
  isDev && assertTrue(vParent.lastChild !== undefined, 'Did not materialize.');
  return vFirstChild;
};

let _fastHasAttribute: ((this: Element, key: string) => boolean) | null = null;
export const shouldIgnoreChildren = (node: Element): boolean => {
  if (!_fastHasAttribute) {
    _fastHasAttribute = node.hasAttribute;
  }
  return _fastHasAttribute.call(node, QContainerAttr);
};

let _fastGetAttribute: ((this: Element, key: string) => string | null) | null = null;
export const fastGetAttribute = (element: Element, key: string): string | null => {
  if (!_fastGetAttribute) {
    _fastGetAttribute = element.getAttribute;
  }
  return _fastGetAttribute.call(element, key);
};

const fastNodeType = createFastGetter<Node, number>('nodeType');
const fastIsTextOrElement = (node: Node): boolean => {
  const type = fastNodeType(node);
  return type === /* Node.TEXT_NODE */ 3 || type === /* Node.ELEMENT_NODE */ 1;
};

let _fastNextSibling: ((this: Node) => Node | null) | null = null;
export const fastNextSibling = (node: Node | null): Node | null => {
  if (!_fastNextSibling) {
    _fastNextSibling = fastGetter<typeof _fastNextSibling>(node, 'nextSibling')!;
  }
  if (!_fastFirstChild) {
    _fastFirstChild = fastGetter<typeof _fastFirstChild>(node, 'firstChild')!;
  }
  while (node) {
    node = _fastNextSibling.call(node);
    if (node !== null) {
      const type = fastNodeType(node);
      if (type === /* Node.TEXT_NODE */ 3 || type === /* Node.ELEMENT_NODE */ 1) {
        break;
      } else if (type === /* Node.COMMENT_NODE */ 8) {
        const nodeValue = node.nodeValue;
        if (nodeValue?.startsWith(QIgnore)) {
          return getNodeAfterCommentNode(node, QContainerIsland, _fastNextSibling, _fastFirstChild);
        } else if (node.nodeValue?.startsWith(QContainerIslandEnd)) {
          // Search for either the next container-island or the end of the q:ignore block,
          // whichever comes first. This handles multiple islands within a single q:ignore.
          return getNodeAfterCommentNode(
            node,
            [QContainerIsland, QIgnoreEnd],
            _fastNextSibling,
            _fastFirstChild
          );
        } else if (nodeValue?.startsWith(QContainerAttr)) {
          while (node && (node = _fastNextSibling.call(node))) {
            if (
              fastNodeType(node) === /* Node.COMMENT_NODE */ 8 &&
              node.nodeValue?.startsWith(QContainerAttrEnd)
            ) {
              break;
            }
          }
        }
      }
    }
  }
  return node;
};

function getNodeAfterCommentNode(
  node: Node | null,
  commentValue: string | string[],
  nextSibling: NonNullable<typeof _fastNextSibling>,
  firstChild: NonNullable<typeof _fastFirstChild>
): Node | null {
  const isSingleValue = typeof commentValue === 'string';
  const length = commentValue.length;
  while (node) {
    const nodeValue = node.nodeValue;
    let isMatch;
    if (isSingleValue) {
      isMatch = nodeValue?.startsWith(commentValue as string);
    } else {
      for (let i = 0; i < length; i++) {
        if (nodeValue?.startsWith((commentValue as string[])[i])) {
          isMatch = true;
          break;
        }
      }
    }
    if (isMatch) {
      node = nextSibling.call(node) || null;
      return node;
    }

    let nextNode: Node | null = firstChild.call(node);
    if (!nextNode) {
      nextNode = nextSibling.call(node);
    }
    // Go up through parents until we find one with a next sibling
    while (!nextNode) {
      nextNode = fastParentNode(node);
      if (!nextNode) {
        break;
      }
      node = nextNode;
      nextNode = nextSibling.call(nextNode);
    }
    node = nextNode;
  }
  return null;
}

const fastParentNode = createFastGetter<Node, Node | null>('parentNode');

let _fastFirstChild: ((this: Node) => Node | null) | null = null;
const fastFirstChild = (node: Node | null): Node | null => {
  if (!_fastFirstChild) {
    _fastFirstChild = fastGetter<typeof _fastFirstChild>(node, 'firstChild')!;
  }
  node = node && _fastFirstChild.call(node);
  // Handle q:ignore as first child (e.g. qwikify$ Host with reactify$ projections).
  // Navigate depth-first to the first q:container-island and return its first element.
  if (node && fastNodeType(node) === /* Node.COMMENT_NODE */ 8) {
    if (!_fastNextSibling) {
      _fastNextSibling = fastGetter<typeof _fastNextSibling>(node, 'nextSibling')!;
    }
    if (node.nodeValue?.startsWith(QIgnore)) {
      return getNodeAfterCommentNode(node, QContainerIsland, _fastNextSibling, _fastFirstChild);
    }
  }
  while (node && !fastIsTextOrElement(node)) {
    node = fastNextSibling(node);
  }
  return node;
};

export const fastNamespaceURI = createFastGetter<Element, string | null>('namespaceURI');

export const fastNodeName = createFastGetter<Element, string | null>('nodeName');

const fastOwnerDocument = createFastGetter<Node, Document>('ownerDocument');

const materializeFromDOM = (
  vParent: ElementVNode,
  firstChild: Node | null,
  segmentId?: string | null
) => {
  let vFirstChild: VNode | null = null;
  let idx = 0;

  const skipElements = () => {
    while (isElement(child) && shouldSkipElementBeforeText(child)) {
      child = fastNextSibling(child);
    }
  };
  // materialize from DOM
  let child = firstChild;
  skipElements();
  let vChild: VNode | null = null;
  while (child) {
    const nodeType = fastNodeType(child);
    let vNextChild: VNode | null = null;
    if (nodeType === /* Node.TEXT_NODE */ 3) {
      vNextChild = vnode_newText(child as Text, child.textContent ?? undefined);
    } else if (__EXPERIMENTAL__.pageTranslation && isTranslatedText(child)) {
      vNextChild = vnode_newText(getTranslatedTextNode(child), getOriginalText(child));
    } else if (nodeType === /* Node.ELEMENT_NODE */ 1) {
      vNextChild = vnode_newUnMaterializedElement(child as Element);
      vnode_ensureElementKeyInflated(vNextChild as ElementVNode);
    }
    if (vNextChild) {
      vNextChild.flags = (vNextChild.flags & VNodeFlagsIndex.mask) | (idx << VNodeFlagsIndex.shift);
      idx++;
      vNextChild.parent = vParent;
      vChild && (vChild.nextSibling = vNextChild);
      vNextChild.previousSibling = vChild;
      vChild = vNextChild;
    }
    if (!vFirstChild) {
      vParent.firstChild = vFirstChild = vChild;
    }
    child = fastNextSibling(child);
    skipElements();
  }
  vParent.lastChild = vChild || null;
  vParent.firstChild = vFirstChild;

  return vFirstChild;
};

function setEffectBackRefFromVNodeData(
  vParent: VNode,
  value: string | number,
  container: ClientContainer
) {
  if (!(vParent as any)[_EFFECT_BACK_REF]) {
    // get data lazily
    // this is because effects back refs can point to vnodes which are not yet materialized
    // (are after the current vnode)
    Object.defineProperty(vParent, _EFFECT_BACK_REF, {
      get() {
        const subMap = container.$getObjectById$(value);
        (vParent as any)[_EFFECT_BACK_REF] = subMap;
        return subMap;
      },
      set(value: unknown) {
        Object.defineProperty(vParent, _EFFECT_BACK_REF, {
          value,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      },
      enumerable: true,
      configurable: true,
    });
  } else {
    const subMap = (vParent as any)[_EFFECT_BACK_REF];
    mergeMaps(subMap, container.$getObjectById$(value));
  }
}

const processVNodeData = (
  vData: string,
  callback: (
    peek: () => number,
    consumeValue: () => string,
    consume: () => number,
    getChar: (idx: number) => number,
    nextToConsumeIdx: number,
    consumeEncodedValue: () => string
  ) => void
) => {
  let nextToConsumeIdx = 0;
  let ch = 0;
  let peekCh = 0;
  const getChar = (idx: number) => {
    return idx < vData.length ? vData.charCodeAt(idx) : 0;
  };
  const peek = () => {
    if (peekCh !== 0) {
      return peekCh;
    } else {
      return (peekCh = getChar(nextToConsumeIdx));
    }
  };
  const consume = () => {
    ch = peek();
    peekCh = 0;
    nextToConsumeIdx++;
    return ch;
  };

  const consumeValue = () => {
    consume();
    const start = nextToConsumeIdx;
    while (
      (peek() <= 58 /* `:` */ && peekCh !== 0) ||
      peekCh === 92 /* `\` backslash escape */ ||
      peekCh === 95 /* `_` */ ||
      (peekCh >= 65 /* `A` */ && peekCh <= 90) /* `Z` */ ||
      (peekCh >= 97 /* `a` */ && peekCh <= 122) /* `z` */
    ) {
      consume();
    }
    return vData.substring(start, nextToConsumeIdx);
  };

  const consumeEncodedValue = () => {
    if (getChar(nextToConsumeIdx + 1) !== VNodeDataChar.SEPARATOR) {
      return consumeValue();
    }
    consume();
    const value = decodeURIComponent(decodeVNodeDataString(consumeValue()));
    consume();
    return value;
  };

  while (peek() !== 0) {
    callback(peek, consumeValue, consume, getChar, nextToConsumeIdx, consumeEncodedValue);
  }
};

/** @internal */
export const vnode_getAttrKeys = (
  container: Container,
  vnode: ElementVNode | VirtualVNode
): string[] => {
  const type = vnode.flags;
  if ((type & VNodeFlags.ELEMENT_OR_VIRTUAL_MASK) !== 0) {
    vnode_ensureElementInflated(container, vnode);
    const keys: string[] = [];
    const props = vnode.props;
    if (props) {
      for (const key in props) {
        if (!key.startsWith(Q_PROPS_SEPARATOR)) {
          keys.push(key);
        }
      }
    }
    return keys;
  }
  return [];
};

export const vnode_isDescendantOf = (vnode: VNode, ancestor: VNode): boolean => {
  let parent: VNode | null = vnode_getProjectionParentOrParent(vnode);
  while (parent) {
    if (parent === ancestor) {
      return true;
    }
    parent = vnode_getProjectionParentOrParent(parent);
  }
  return false;
};

export const vnode_getProjectionParentOrParent = (vnode: VNode): VNode | null => {
  return vnode.parent || vnode.slotParent;
};

export const vnode_getNode = (vnode: VNode | null): Element | Text | null => {
  if (vnode === null || vnode_isVirtualVNode(vnode)) {
    return null;
  }
  return (vnode as ElementVNode | TextVNode).node;
};

/** @internal */
export function vnode_toString(
  this: VNode | null,
  depth: number = 20,
  offset: string = '',
  materialize: boolean = false,
  siblings = false,
  colorize: boolean = true,
  container: Container | null = null
): string {
  if (this && !container) {
    try {
      container = vnode_getDOMContainer(this);
    } catch {
      // ignore, as this is only for debugging
    }
  }

  let vnode = this;
  if (depth === 0) {
    return '...';
  }
  if (vnode === null) {
    return 'null';
  }
  if (vnode === undefined) {
    return 'undefined';
  }
  const strings: string[] = [];
  const NAME_COL_PREFIX = '\x1b[34m';
  const NAME_COL_SUFFIX = '\x1b[0m';
  do {
    if (vnode_isTextVNode(vnode)) {
      strings.push(qwikDebugToString(vnode_getText(vnode)));
    } else if (vnode_isVirtualVNode(vnode)) {
      const idx = vnode.flags >>> VNodeFlagsIndex.shift;
      const attrs: string[] = ['[' + String(idx) + ']'];
      if (vnode.dirty) {
        attrs.push(` dirty:${vnode.dirty}`);
      }
      if (container) {
        const attrKeys = vnode_getAttrKeys(container, vnode);
        for (let i = 0; i < attrKeys.length; i++) {
          const key = attrKeys[i];
          if (key !== DEBUG_TYPE && key !== debugStyleScopeIdPrefixAttr) {
            const value = vnode_getProp(vnode!, key, null);
            attrs.push(' ' + key + '=' + qwikDebugToString(value));
          }
        }
        if (vnode.slotParent) {
          attrs.push(' slotParent=(C)');
        }
      }
      const name =
        (colorize ? NAME_COL_PREFIX : '') +
        (VirtualTypeName[vnode_getProp<string>(vnode, DEBUG_TYPE, null) || VirtualType.Virtual] ||
          VirtualTypeName[VirtualType.Virtual]) +
        (colorize ? NAME_COL_SUFFIX : '');
      strings.push('<' + name + attrs.join('') + '>');
      const child = vnode_getFirstChild(vnode);
      child &&
        strings.push(
          '  ' + vnode_toString.call(child, depth - 1, offset + '  ', true, true, colorize)
        );
      strings.push('</' + name + '>');
    } else if (vnode_isElementVNode(vnode)) {
      const tag = vnode_getElementName(vnode);
      const attrs: string[] = [];
      if (isCursor(vnode)) {
        attrs.push(' cursor');
      }
      if (vnode.dirty) {
        attrs.push(` dirty:${vnode.dirty}`);
      }
      if (vnode.dirtyChildren) {
        attrs.push(` dirtyChildren[${vnode.dirtyChildren.length}]`);
      }
      const keys = container ? vnode_getAttrKeys(container, vnode) : [];
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const value = vnode_getProp(vnode!, key, null);
        attrs.push(' ' + key + '=' + qwikDebugToString(value));
      }
      const node = vnode_getNode(vnode) as HTMLElement;
      if (node) {
        const vnodeData = (fastOwnerDocument(node) as QDocument).qVNodeData?.get(node);
        if (vnodeData) {
          attrs.push(' q:vnodeData=' + qwikDebugToString(vnodeData));
        }
      }
      const domAttrs = node.attributes;
      for (let i = 0; i < domAttrs.length; i++) {
        const attr = domAttrs[i];
        if (keys.indexOf(attr.name) === -1) {
          attrs.push(' ' + attr.name + (attr.value ? '=' + qwikDebugToString(attr.value) : ''));
        }
      }
      strings.push('<' + tag + attrs.join('') + '>');
      if (vnode_isMaterialized(vnode) || materialize) {
        const child = vnode_getFirstChild(vnode);
        child &&
          strings.push(
            '  ' + vnode_toString.call(child, depth - 1, offset + '  ', true, true, colorize)
          );
      } else {
        strings.push('  <!-- not materialized --!>');
      }
      strings.push('</' + tag + '>');
    }
    vnode = (siblings && vnode.nextSibling) || null;
  } while (vnode);
  return strings.join('\n' + offset);
}

const isNumber = (ch: number) => /* `0` */ 48 <= ch && ch <= 57; /* `9` */
const isLowercase = (ch: number) => /* `a` */ 97 <= ch && ch <= 122; /* `z` */

function shouldSkipElement(element: Element) {
  return (
    // Skip over elements that don't have a props separator. They are not rendered by Qwik.
    !element.hasAttribute(Q_PROPS_SEPARATOR) ||
    // We pretend that style element's don't exist as they can get moved out.
    // skip over style elements, as those need to be moved to the head
    // and are not included in the counts.
    (element.nodeName === 'STYLE' &&
      (element.hasAttribute(QScopedStyle) || element.hasAttribute(QStyle)))
  );
}

/** A translated text stands in for a text node, so a search for text must stop at it. */
function shouldSkipElementBeforeText(element: Element) {
  if (!shouldSkipElement(element)) {
    return false;
  }
  if (__EXPERIMENTAL__.pageTranslation) {
    return !isTranslatedText(element);
  }
  // Among elements Qwik did not render, only a page translator adds `<font>`.
  if (fastNodeName(element) === 'FONT') {
    // Without page translation support the text behind the translation can't be updated.
    reportTranslatedTextLost();
  }
  return true;
}

function hasOnlyPendingPlaceholder(element: Element) {
  const segmentId = element.getAttribute(QPendingResultParent);
  if (segmentId === null) {
    return false;
  }
  const firstChild = fastFirstChild(element);
  return (
    isElement(firstChild) &&
    firstChild.localName === 'template' &&
    firstChild.getAttribute(QPendingResolved) === segmentId &&
    fastNextSibling(firstChild) === null
  );
}

/** @returns 0 when the element has no record. */
const toVNodeRecord = (element: Element, vNodeData: string | number): VNodeRecord | 0 => {
  if (__EXPERIMENTAL__.binaryState && typeof vNodeData === 'number') {
    // Found through the document: the element can be detached while it materializes.
    const tables = (fastOwnerDocument(element) as QDocument).qVNodeTables!;
    const table = tables[Math.floor(vNodeData / VNODE_TABLE_INDEX_SCALE)];
    const start = vNodeData % VNODE_TABLE_INDEX_SCALE;
    return table.slice(start, table.indexOf(null, start));
  }
  // Only tests hand binary builds text vnode data.
  if (__EXPERIMENTAL__.binaryState && !qTest) {
    return 0;
  }
  return parseVNodeData(vNodeData as string);
};

const hasRecordChildren = (record: VNodeRecord | 0): boolean => {
  for (let i = 0; record && i < record.length; i++) {
    const item = record[i];
    if (typeof item !== 'string' || item === VNodeDataChar.OPEN_CHAR) {
      return true;
    }
    i++; // the attribute value
  }
  return false;
};

const hasVirtualChild = (element: Element): boolean => {
  const vNodeData = (fastOwnerDocument(element) as QDocument).qVNodeData?.get(element);
  const record = vNodeData === undefined ? 0 : toVNodeRecord(element, vNodeData);
  for (let i = 0; record && i < record.length; i++) {
    const item = record[i];
    if (item === VNodeDataChar.OPEN_CHAR) {
      return true;
    }
    if (typeof item === 'string') {
      i++; // the attribute value
    }
  }
  return false;
};

/** Turns text vnode data into a record. */
const parseVNodeData = (vData: string): VNodeRecord => {
  if (
    vData.charCodeAt(0) === VNodeDataChar.SEPARATOR &&
    vData.charCodeAt(1) === VNodeDataChar.SEPARATOR
  ) {
    // `||=6`4||2{J=7`3|q:type|S}` holds the element's own attributes between the `||`.
    const split = splitVNodeData(vData);
    return parseVNodeData(split.elementVNodeData).concat(parseVNodeData(split.virtualVNodeData));
  }
  const record: VNodeRecord = [];
  processVNodeData(vData, (peek, consumeValue, consume, getChar, dataIdx, consumeEncodedValue) => {
    const ch = peek();
    const code = String.fromCharCode(ch);
    if (isNumber(ch)) {
      let count = 0;
      while (isNumber(peek())) {
        count = count * 10 + consume() - 48; /* `0` */
      }
      record.push(-count);
    } else if (ch === VNodeDataChar.OPEN || ch === VNodeDataChar.CLOSE) {
      consume();
      record.push(code);
    } else if (ch === VNodeDataChar.SEPARATOR) {
      // Custom attribute: |key|value
      const keyValue = consumeValue();
      const key = decodeURIComponent(decodeVNodeDataString(keyValue));
      const valueSeparatorIdx = dataIdx + keyValue.length + 1;
      const isEscapedValue = getChar(valueSeparatorIdx + 1) === VNodeDataChar.SEPARATOR;
      let value;
      if (isEscapedValue) {
        consume();
        value = decodeURI(decodeVNodeDataString(consumeValue()));
        consume();
      } else {
        value = decodeVNodeDataString(consumeValue());
      }
      record.push(code + key, value);
    } else if (isLowercase(ch) || (ch >= 65 /* `A` */ && ch <= 90) /* `Z` */) {
      // Text nodes get encoded as alphanumeric characters.
      let length = 0;
      while (isLowercase(peek())) {
        length += consume() - 97; /* `a` */
        length *= 26;
      }
      length += consume() - 65; /* `A` */
      record.push(length);
    } else if (ch === VNodeDataChar.KEY || ch === VNodeDataChar.SLOT) {
      record.push(code, consumeEncodedValue());
    } else {
      const value = consumeValue();
      record.push(
        code,
        ch === VNodeDataChar.RENDER_FN && value.charCodeAt(0) === VNodeDataChar.RENDER_HASH_PREFIX
          ? value[0] + decodeURIComponent(decodeVNodeDataString(value.slice(1)))
          : value
      );
    }
  });
  return record;
};

function materializeFromVNodeData(
  vParent: ElementVNode | VirtualVNode,
  record: VNodeRecord,
  element: Element,
  child: Node | null,
  segmentId: string | null
): VNode {
  let textIdx = 0;
  let combinedText: string | null = null;
  let container: ClientContainer | null = null;
  let components: VirtualVNode[] | null = null;
  const getContainer = () => {
    if (!container) {
      let qContainerElement = _getQContainerElement(element);
      // Content of a removed Slot is off the page; its host is not.
      for (
        let vNode: VNode | null = vParent;
        vNode && !qContainerElement;
        vNode = vNode.parent || vNode.slotParent
      ) {
        if (vnode_isElementVNode(vNode)) {
          qContainerElement = _getQContainerElement(vNode.node);
        }
      }
      container = qContainerElement
        ? getDomContainerFromQContainerElement(qContainerElement)
        : getDomContainer(element);
    }
    return container;
  };

  const shouldSkipNode = (node: Node | null) => {
    const nodeIsElement = isElement(node);
    return !nodeIsElement || (nodeIsElement && shouldSkipElement(node));
  };

  // A stack, not recursion: virtual nodes can nest deeper than the call stack allows.
  const stack: unknown[] = [];
  let vCurrent: ElementVNode | VirtualVNode = vParent;
  let previousTextNode: TextVNode | null = null;
  let idx = 0;
  let vFirst: VNode | null = null;
  let vLast: VNode | null = null;
  const addVNode = (node: VNode) => {
    node.flags = (node.flags & VNodeFlagsIndex.mask) | (idx << VNodeFlagsIndex.shift);
    idx++;
    vLast && (vLast.nextSibling = node);
    node.previousSibling = vLast;
    node.parent = vCurrent;
    if (!vFirst) {
      vCurrent.firstChild = vFirst = node;
    }
    vLast = node;
  };
  /** Ends the current virtual node; false when it is `vParent`. */
  const closeVNode = (): boolean => {
    // A record with only attributes leaves the children materialized from the DOM.
    vLast && (vCurrent.lastChild = vLast);
    if (!stack.length) {
      return false;
    }
    idx = stack.pop() as number;
    previousTextNode = stack.pop() as TextVNode | null;
    vLast = stack.pop() as VNode | null;
    vFirst = stack.pop() as VNode | null;
    vCurrent = stack.pop() as ElementVNode | VirtualVNode;
    return true;
  };
  for (let i = 0; i < record.length; i++) {
    const item = record[i];
    if (item === VNodeDataChar.CLOSE_CHAR) {
      if (!closeVNode()) {
        break;
      }
    } else if (item === VNodeDataChar.OPEN_CHAR) {
      const virtual = vnode_newVirtual();
      addVNode(virtual);
      stack.push(vCurrent, vFirst, vLast, previousTextNode, idx);
      vCurrent = virtual;
      idx = 0;
      vFirst = vLast = null;
    } else if (typeof item === 'string') {
      components = setVNodeAttr(vCurrent, item, record[++i], getContainer, components);
    } else if ((item as number) < 0) {
      // Element counts are negative.
      while (shouldSkipNode(child)) {
        child = fastNextSibling(child);
        if (!child) {
          throw qError(QError.materializeVNodeDataError, [record, item, i]);
        }
      }
      combinedText = null;
      previousTextNode = null;
      let count = -(item as number);
      while (count--) {
        const elementVNode = vnode_newUnMaterializedElement(child as Element);
        vnode_ensureElementKeyInflated(elementVNode);
        addVNode(elementVNode);
        child = fastNextSibling(child);
        while (
          // skip only elements, not text nodes
          isElement(child) &&
          (count > 0 ? shouldSkipElement(child) : shouldSkipElementBeforeText(child))
        ) {
          child = fastNextSibling(child);
          if (!child && count > 0) {
            throw qError(QError.materializeVNodeDataError, [record, item, i]);
          }
        }
      }
    } else {
      // skip over style or non-qwik elements in front of text nodes, where text node is the first child (except the style node)
      while (isElement(child) && shouldSkipElementBeforeText(child)) {
        child = fastNextSibling(child);
      }
      const isTranslated = __EXPERIMENTAL__.pageTranslation && isTranslatedText(child);
      const textNode = isTranslated
        ? getTranslatedTextNode(child as Element)
        : child && fastNodeType(child) === /* Node.TEXT_NODE */ 3
          ? (child as Text)
          : null;
      const originalText = isTranslated ? getOriginalText(child as Element) : undefined;
      if (combinedText === null) {
        combinedText = originalText ?? (textNode ? textNode.nodeValue : null);
        textIdx = 0;
      }
      const length = item as number;
      // Without the original text, a vnode reads its text lazily as the whole translation.
      const text =
        isTranslated && originalText === undefined
          ? undefined
          : combinedText === null
            ? ''
            : combinedText.substring(textIdx, textIdx + length);
      addVNode(
        (previousTextNode = vnode_newSharedText(previousTextNode, textNode as Text | null, text))
      );
      textIdx += length;
    }
  }
  while (closeVNode()) {
    // Close the virtual nodes the record leaves open.
  }
  const vFirstChild = vParent.firstChild!;
  for (let i = 0; components && i < (components as VirtualVNode[]).length; i++) {
    getContainer().ensureProjectionResolved(components[i]);
  }
  return vFirstChild;
}

/** @returns The components found so far, which need their projections resolved. */
const setVNodeAttr = (
  vnode: ElementVNode | VirtualVNode,
  code: string,
  value: unknown,
  getContainer: () => ClientContainer,
  components: VirtualVNode[] | null
): VirtualVNode[] | null => {
  // Binary vnode data has numbers where the text format has digits.
  const text = String(value);
  switch (code.charCodeAt(0)) {
    case VNodeDataChar.SCOPED_STYLE:
      vnode_setProp(vnode, QScopedStyle, text);
      break;
    case VNodeDataChar.RENDER_FN:
      if (text.charCodeAt(0) === VNodeDataChar.RENDER_HASH_PREFIX) {
        vnode_setProp(vnode, QComponentHash, text.slice(1));
      } else {
        (components ||= []).push(vnode as VirtualVNode);
        vnode_setProp(vnode, OnRenderProp, text);
      }
      break;
    case VNodeDataChar.ID:
      getContainer().$setRawState$(parseInt(text, 10), vnode);
      isDev && vnode_setProp(vnode, ELEMENT_ID, text);
      break;
    case VNodeDataChar.PROPS:
      // An empty value is a `q:props` the client cannot diff.
      vnode_setProp(vnode, ELEMENT_PROPS, text || false);
      break;
    case VNodeDataChar.KEY:
      vnode.key = text;
      break;
    case VNodeDataChar.SEQ:
      vnode_setProp(vnode, ELEMENT_SEQ, text);
      break;
    case VNodeDataChar.SEQ_IDX:
      vnode_setProp(vnode, ELEMENT_SEQ_IDX, text);
      break;
    case VNodeDataChar.BACK_REFS:
      setEffectBackRefFromVNodeData(vnode, text, getContainer());
      break;
    case VNodeDataChar.SLOT_PARENT:
      vnode.slotParent = vnode_locate(getContainer().rootVNode, text);
      break;
    case VNodeDataChar.CONTEXT:
      vnode_setProp(vnode, QCtxAttr, text);
      break;
    case VNodeDataChar.SLOT:
      vnode_setProp(vnode, QSlot, text);
      break;
    default:
      // `|` and the name of a custom attribute
      vnode_setProp(vnode, code.slice(1), text);
  }
  return components;
};

export const vnode_getType = (vnode: VNode): 1 | 3 | 11 => {
  const type = vnode.flags;
  if (type & VNodeFlags.Element) {
    return 1 /* Element */;
  } else if (type & VNodeFlags.Virtual) {
    return 11 /* Virtual */;
  } else if (type & VNodeFlags.Text) {
    return 3 /* Text */;
  }
  throw qError(QError.invalidVNodeType, [type]);
};

const isElement = (node: any): node is Element =>
  node && typeof node == 'object' && fastNodeType(node) === /** Node.ELEMENT_NODE* */ 1;

/**
 * Use this method to find the parent component for projection.
 *
 * Normally the parent component is just the first component which we encounter while traversing the
 * parents.
 *
 * However, if during traversal we encounter a projection, than we have to follow the projection,
 * and node with the projection component is further away (it is the parent's parent of the
 * projection's)
 *
 * So in general we have to go up as many parent components as there are projections nestings.
 *
 * - No projection nesting first parent component.
 * - One projection nesting, second parent component (parent's parent).
 * - Three projection nesting, third parent component (parent's parent's parent).
 * - And so on.
 *
 * @param vHost
 * @param rootVNode
 * @returns
 */
export const vnode_getProjectionParentComponent = (vHost: VNode): VirtualVNode | null => {
  let projectionDepth = 1;
  while (projectionDepth--) {
    while (
      vHost &&
      (vnode_isVirtualVNode(vHost) ? vnode_getProp(vHost, OnRenderProp, null) === null : true)
    ) {
      const qSlotParent = vHost.slotParent;
      const vProjectionParent = vnode_isVirtualVNode(vHost) && qSlotParent;
      if (vProjectionParent) {
        // We found a projection, so we need to go up one more level.
        projectionDepth++;
      }
      vHost = vProjectionParent || vHost.parent!;
    }
    if (projectionDepth > 0) {
      vHost = vHost.parent!;
    }
  }
  return vHost as VirtualVNode | null;
};
