import type { VNodeFlags } from '../../client/types';
import type { Props } from '../jsx/jsx-runtime';
import type { ElementVNode } from './element-vnode';
import { VNode } from './vnode';
import { Brand, brandClass } from '../utils/brand';

/** @internal */
export class VirtualVNode extends VNode {
  declare key: string | null;
  declare firstChild: VNode | null | undefined;
  declare lastChild: VNode | null | undefined;

  constructor(
    key: string | null,
    flags: VNodeFlags,
    parent: ElementVNode | VirtualVNode | null,
    previousSibling: VNode | null | undefined,
    nextSibling: VNode | null | undefined,
    props: Props | null,
    firstChild: VNode | null | undefined,
    lastChild: VNode | null | undefined
  ) {
    super(flags, parent, previousSibling, nextSibling, props);
    this.key = key;
    this.firstChild = firstChild;
    this.lastChild = lastChild;
  }
}
brandClass(VirtualVNode, Brand.VirtualVNode);
