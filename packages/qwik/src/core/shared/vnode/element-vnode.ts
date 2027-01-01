import type { VNodeFlags } from '../../client/types';
import type { Props } from '../jsx/jsx-runtime';
import { VirtualVNode } from './virtual-vnode';
import { VNode } from './vnode';
import { Brand, brandClass } from '../utils/brand';

/** @internal */
export class ElementVNode extends VirtualVNode {
  declare node: Element;
  declare elementName: string | undefined;

  constructor(
    key: string | null,
    flags: VNodeFlags,
    parent: ElementVNode | VirtualVNode | null,
    previousSibling: VNode | null | undefined,
    nextSibling: VNode | null | undefined,
    props: Props | null,
    firstChild: VNode | null | undefined,
    lastChild: VNode | null | undefined,
    node: Element,
    elementName: string | undefined
  ) {
    super(key, flags, parent, previousSibling, nextSibling, props, firstChild, lastChild);
    this.node = node;
    this.elementName = elementName;
  }
}
brandClass(ElementVNode, Brand.ElementVNode);
