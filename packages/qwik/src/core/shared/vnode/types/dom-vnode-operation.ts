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
  constructor(public target: Element | Text) {}
}
DeleteOperation.prototype.$op$ = DomOp.Delete;

export class RemoveAllChildrenOperation {
  declare $op$: DomOp.RemoveAllChildren;
  constructor(public target: Element) {}
}
RemoveAllChildrenOperation.prototype.$op$ = DomOp.RemoveAllChildren;

export class SetTextOperation {
  declare $op$: DomOp.SetText;
  constructor(
    public target: Text,
    public text: string
  ) {}
}
SetTextOperation.prototype.$op$ = DomOp.SetText;

export class InsertOrMoveOperation {
  declare $op$: DomOp.InsertOrMove;
  constructor(
    public target: Element | Text,
    public parent: Element,
    public $beforeTarget$: Element | Text | null
  ) {}
}
InsertOrMoveOperation.prototype.$op$ = DomOp.InsertOrMove;

export class SetAttributeOperation {
  declare $op$: DomOp.SetAttribute;
  constructor(
    public target: Element,
    public $attrName$: string,
    public $attrValue$: any,
    public $scopedStyleIdPrefix$: string | null,
    public $isSvg$: boolean
  ) {}
}
SetAttributeOperation.prototype.$op$ = DomOp.SetAttribute;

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
  $beforeTarget$: Element | Text | null
): InsertOrMoveOperation => new InsertOrMoveOperation(target, parent, $beforeTarget$);

export const createSetAttributeOperation = (
  target: Element,
  $attrName$: string,
  $attrValue$: any,
  $scopedStyleIdPrefix$: string | null = null,
  $isSvg$: boolean = false
): SetAttributeOperation =>
  new SetAttributeOperation(target, $attrName$, $attrValue$, $scopedStyleIdPrefix$, $isSvg$);
