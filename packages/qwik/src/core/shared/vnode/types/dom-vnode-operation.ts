import type { VNode } from '../vnode';

export const enum DomOp {
  Delete,
  RemoveAllChildren,
  SetText,
  InsertOrMove,
  SetAttribute,
}

export type VNodeOperation =
  | DeleteOperation
  | RemoveAllChildrenOperation
  | SetTextOperation
  | InsertOrMoveOperation
  | SetAttributeOperation;

export class DeleteOperation {
  declare $op$: DomOp.Delete;
  declare target: Element | Text;
  declare $vParent$: VNode | null;

  constructor(target: Element | Text, $vParent$: VNode | null = null) {
    this.target = target;
    this.$vParent$ = $vParent$;
  }
}
DeleteOperation.prototype.$op$ = DomOp.Delete;

export class RemoveAllChildrenOperation {
  declare $op$: DomOp.RemoveAllChildren;
  declare target: Element;

  constructor(target: Element) {
    this.target = target;
  }
}
RemoveAllChildrenOperation.prototype.$op$ = DomOp.RemoveAllChildren;

export class SetTextOperation {
  declare $op$: DomOp.SetText;
  declare target: Text;
  declare text: string;

  constructor(target: Text, text: string) {
    this.target = target;
    this.text = text;
  }
}
SetTextOperation.prototype.$op$ = DomOp.SetText;

export class InsertOrMoveOperation {
  declare $op$: DomOp.InsertOrMove;
  declare target: Element | Text;
  declare parent: Element;
  declare $beforeTarget$: Element | Text | null;
  declare $vNode$: VNode | null;

  constructor(
    target: Element | Text,
    parent: Element,
    $beforeTarget$: Element | Text | null,
    $vNode$: VNode | null = null
  ) {
    this.target = target;
    this.parent = parent;
    this.$beforeTarget$ = $beforeTarget$;
    this.$vNode$ = $vNode$;
  }
}
InsertOrMoveOperation.prototype.$op$ = DomOp.InsertOrMove;

export class SetAttributeOperation {
  declare $op$: DomOp.SetAttribute;
  declare target: Element;
  declare $attrName$: string;
  declare $attrValue$: any;
  declare $scopedStyleIdPrefix$: string | null;
  declare $isSvg$: boolean;

  constructor(
    target: Element,
    $attrName$: string,
    $attrValue$: any,
    $scopedStyleIdPrefix$: string | null = null,
    $isSvg$: boolean = false
  ) {
    this.target = target;
    this.$attrName$ = $attrName$;
    this.$attrValue$ = $attrValue$;
    this.$scopedStyleIdPrefix$ = $scopedStyleIdPrefix$;
    this.$isSvg$ = $isSvg$;
  }
}
SetAttributeOperation.prototype.$op$ = DomOp.SetAttribute;
