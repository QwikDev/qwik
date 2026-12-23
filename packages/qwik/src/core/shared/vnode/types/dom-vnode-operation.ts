import { Brand, brandClass } from '../../utils/brand';
import type { ElementVNode } from '../element-vnode';
export type VNodeOperation =
  | DeleteOperation
  | RemoveAllChildrenOperation
  | SetTextOperation
  | InsertOrMoveOperation
  | SetAttributeOperation
  | CallRefOperation;

export class DeleteOperation {
  constructor(public target: Element | Text) {}
}
brandClass(DeleteOperation, Brand.DeleteOperation);

export class RemoveAllChildrenOperation {
  constructor(public target: Element) {}
}
brandClass(RemoveAllChildrenOperation, Brand.RemoveAllChildrenOperation);

export class SetTextOperation {
  constructor(
    public target: Text,
    public text: string
  ) {}
}
brandClass(SetTextOperation, Brand.SetTextOperation);

export class InsertOrMoveOperation {
  constructor(
    public target: Element | Text,
    public parent: Element,
    public beforeTarget: Element | Text | null
  ) {}
}
brandClass(InsertOrMoveOperation, Brand.InsertOrMoveOperation);

export class SetAttributeOperation {
  constructor(
    public target: Element,
    public attrName: string,
    public attrValue: any,
    public scopedStyleIdPrefix: string | null,
    public isSvg: boolean
  ) {}
}
brandClass(SetAttributeOperation, Brand.SetAttributeOperation);

export class CallRefOperation {
  constructor(
    public target: ElementVNode,
    public ref: (element: Element) => void
  ) {}
}
brandClass(CallRefOperation, Brand.CallRefOperation);

/** Factory functions to create operations with consistent hidden classes. */
export const createDeleteOperation = (target: Element | Text): DeleteOperation =>
  new DeleteOperation(target);

export const createRemoveAllChildrenOperation = (target: Element): RemoveAllChildrenOperation =>
  new RemoveAllChildrenOperation(target);

export const createSetTextOperation = (target: Text, text: string): SetTextOperation =>
  new SetTextOperation(target, text);

export const createInsertOrMoveOperation = (
  target: Element | Text,
  parent: Element,
  beforeTarget: Element | Text | null
): InsertOrMoveOperation => new InsertOrMoveOperation(target, parent, beforeTarget);

export const createSetAttributeOperation = (
  target: Element,
  attrName: string,
  attrValue: any,
  scopedStyleIdPrefix: string | null = null,
  isSvg: boolean = false
): SetAttributeOperation =>
  new SetAttributeOperation(target, attrName, attrValue, scopedStyleIdPrefix, isSvg);

export const createCallRefOperation = (
  target: ElementVNode,
  ref: (element: Element) => void
): CallRefOperation => new CallRefOperation(target, ref);
