/** Children and render expressions: flattening, text merging, branches. */
import type { ArrayExpression, Expression, JSXChild, Node } from 'oxc-parser';
import {
  BoundaryRole,
  Shape,
  LifetimeCommit,
  LifetimeOwner,
  OpKind,
  PropKind,
  QrlPayloadKind,
  SeedKind,
  type Op,
  type Prop,
  type Range,
} from '../schema';
import { normalizeJsxText } from './ast/jsx-text';
import { RAW_TEXT_CLOSER_GUARD, RAW_TEXT_ELEMENTS, RCDATA_ELEMENTS, rawTextCloser } from '../html';
import { assertNever, InvalidModuleError, UnsupportedError } from '../errors';
import { lowerText } from './lower-text';
import { lowerBranch, type BranchArm } from './lower-branch';
import { unwrapExpression } from './ast/utils';
import { JsxValueKind, type JsxValue } from './ast/jsx-analysis';
import { checkDomNesting } from './dom-nesting';
import {
  lowerComputedExpressionValue,
  lowerExpressionValue,
  lowerTemplateValue,
} from './lower-expr';
import type { LowerContext } from './lower-context';
import { lowerArray } from './lower-array';
import { QwikDirective, SegmentContext } from '../words';
import { lowerJsx } from './lower-jsx';
import { findDirective } from './lower-projection';
/**
 * Content the parser reads as one text node. Literal parts fold into the markup; a live one becomes
 * element content, because the parser would read a hole's markers as text.
 */
export function lowerContentChildren(
  tag: string,
  children: readonly JSXChild[],
  ctx: LowerContext
): { ops: Op[]; innerHtml?: Extract<Prop, { k: PropKind.InnerHtml }> } {
  const isRawText = RAW_TEXT_ELEMENTS.has(tag);
  if (!isRawText && !RCDATA_ELEMENTS.has(tag)) {
    return { ops: lowerJsxChildren(children, ctx) };
  }
  const parts: (string | Expression)[] = [];
  for (const child of flattenJsxChildren(children, ctx)) {
    if (child.type === 'JSXText') {
      const text = normalizeJsxText(child.value);
      if (text !== '') {
        parts.push(text);
      }
    } else if (child.type !== 'JSXExpressionContainer') {
      throw new InvalidModuleError(
        'dom-nesting',
        `<${tag}> takes text only: the HTML parser would not build an element there.`,
        [child.start, child.end]
      );
    } else if (child.expression.type !== 'JSXEmptyExpression') {
      parts.push(child.expression);
    }
  }
  const folded = parts.map((part) =>
    typeof part === 'string' ? part : (textLiteral(part) ?? part)
  );
  if (folded.some((part) => typeof part !== 'string')) {
    const range: [number, number] = [children[0].start, children[children.length - 1].end];
    const single = folded.length === 1 && typeof folded[0] !== 'string' ? folded[0] : null;
    const value =
      single === null
        ? lowerTemplateValue(folded, ctx, range)
        : lowerExpressionValue(
            single,
            ctx,
            isRawText ? QwikDirective.InnerHtml : SegmentContext.Text
          );
    // Raw text is never decoded, so it is element content; RCDATA is text and stays escaped.
    return isRawText
      ? { ops: [], innerHtml: { k: PropKind.InnerHtml, value, effect: null } }
      : {
          ops: [
            {
              op: OpKind.Hole,
              value,
              shape: Shape.Text,
              effect: null,
              stringify: false,
              isAlwaysText: true,
            },
          ],
        };
  }
  const text = folded as string[];
  if (isRawText) {
    // Only the element's own end tag could end it early; nothing else is decoded here.
    return {
      ops:
        text.length === 0
          ? []
          : [
              {
                op: OpKind.Static,
                html: text.join('').replace(rawTextCloser(tag), RAW_TEXT_CLOSER_GUARD),
              },
            ],
    };
  }
  if (parts.length < 2) {
    return { ops: lowerJsxChildren(children, ctx) };
  }
  const range: [number, number] = [children[0].start, children[children.length - 1].end];
  return {
    ops: [
      {
        op: OpKind.Hole,
        value: lowerTemplateValue(parts, ctx, range),
        shape: Shape.Text,
        effect: null,
        stringify: false,
        isAlwaysText: true,
      },
    ],
  };
}

function textLiteral(expression: Expression): string | null {
  const node = unwrapExpression(expression);
  return node?.type === 'Literal' && typeof node.value === 'string' ? node.value : null;
}

/** Lowers a JSX child list — the shared path for fragment-rooted trees. */
export function lowerJsxChildren(children: readonly JSXChild[], ctx: LowerContext): Op[] {
  return mergeStaticText(
    flattenJsxChildren(children, ctx).flatMap((child) => lowerChild(child, ctx))
  );
}

export function mergeStaticText(ops: Op[]): Op[] {
  const merged: Op[] = [];
  for (const op of ops) {
    const previous = merged[merged.length - 1];
    if (previous?.op === OpKind.Static && op.op === OpKind.Static) {
      previous.html += op.html;
    } else {
      merged.push(op);
    }
  }
  return merged;
}

export function flattenJsxChildren(
  children: readonly JSXChild[],
  ctx: LowerContext,
  /** A `q:type` fragment stays one child: it projects, and is described, as a unit. */
  keepTyped = false
): JSXChild[] {
  return children.flatMap((child) => {
    const value = ctx.jsx.read(child);
    return value.kind === JsxValueKind.Fragment &&
      !(keepTyped && findDirective(child, QwikDirective.Type) !== undefined)
      ? flattenJsxChildren(value.node.children, ctx, keepTyped)
      : [child];
  });
}

export function lowerChild(child: JSXChild, ctx: LowerContext): Op[] {
  switch (child.type) {
    case 'JSXText': {
      const text = normalizeJsxText(child.value);
      return text === '' ? [] : [{ op: OpKind.Static, html: text }];
    }
    case 'JSXElement':
      return lowerJsx(child, ctx);
    case 'JSXExpressionContainer': {
      if (child.expression.type === 'JSXEmptyExpression') {
        return [];
      }
      // Every tag the expression can produce answers to the same nesting rules as an authored one.
      const range: Range = [child.start, child.end];
      const tags = rootTags(ctx.jsx.read(child.expression));
      if (tags === null) {
        // The parser would wrap dynamic rows in a `tbody` past the range markers.
        if (ctx.elementStack.at(-1) === 'table') {
          throw new InvalidModuleError(
            'dom-nesting',
            'Dynamic rows must sit inside <tbody>, <thead> or <tfoot>: the HTML parser would insert a body around them.',
            range
          );
        }
      } else {
        for (const tag of tags) {
          checkDomNesting(tag, ctx.elementStack, range);
        }
      }
      return lowerRenderExpression(child.expression, ctx);
    }
    default:
      throw new UnsupportedError(`JSX child ${child.type}`);
  }
}

/** The element tags an expression can render, or null when any branch is opaque. */
function rootTags(value: JsxValue): string[] | null {
  const union = (parts: readonly (JsxValue | null)[]): string[] | null => {
    const tags: string[] = [];
    for (const part of parts) {
      const found = part === null ? null : rootTags(part);
      if (found === null) {
        return null;
      }
      tags.push(...found);
    }
    return tags;
  };
  switch (value.kind) {
    case JsxValueKind.Empty:
      return [];
    case JsxValueKind.Element: {
      const name = value.node.openingElement.name;
      // Only a native tag is known here; a component's output is its own business.
      return name.type === 'JSXIdentifier' && /^[a-z]/.test(name.name) ? [name.name] : null;
    }
    case JsxValueKind.Fragment:
      return union(value.children);
    case JsxValueKind.Conditional:
      return union([value.then, value.else]);
    case JsxValueKind.Logical:
      // `a && b` renders only `b`; its left side is the test, not content.
      return value.node.operator === '&&'
        ? rootTags(value.right)
        : union([value.left, value.right]);
    case JsxValueKind.Collection:
      return value.row === null ? null : rootTags(value.row);
    case JsxValueKind.Text:
    case JsxValueKind.Value:
      return null;
    default:
      return assertNever(value, 'JSX value');
  }
}

export function lowerRenderExpression(expression: Expression, ctx: LowerContext): Op[] {
  expression = unwrapExpression(expression);
  const value = ctx.jsx.read(expression);
  const branch = readRenderBranch(value);
  if (branch !== null) {
    return [
      lowerBranch(branch.test, branch.then, branch.else, ctx, (arm) =>
        lowerRenderExpression(arm, ctx)
      ),
    ];
  }
  switch (value.kind) {
    case JsxValueKind.Empty:
      if (expression.type !== 'Identifier' || ctx.bindings.reference(expression) === null) {
        return [];
      }
      break;
    case JsxValueKind.Element:
      return lowerJsx(value.node, ctx);
    case JsxValueKind.Fragment:
      return lowerJsxChildren(value.node.children, ctx);
    case JsxValueKind.Collection:
      return [lowerArray(value.node, ctx)];
    case JsxValueKind.Conditional:
    case JsxValueKind.Logical:
    case JsxValueKind.Text:
    case JsxValueKind.Value:
      break;
    default:
      assertNever(value, 'JSX value');
  }
  if (isFragmentArray(expression)) {
    return expression.elements.flatMap((element) =>
      lowerRenderExpression(element as Expression, ctx)
    );
  }
  if (value.hasJsxValue) {
    const computed = lowerComputedExpressionValue(
      expression,
      ctx,
      SegmentContext.Content,
      QrlPayloadKind.Function,
      BoundaryRole.Content
    );
    const lifetime = ctx.plan.lifetimes.length;
    ctx.plan.lifetimes.push({
      id: lifetime,
      parent: 0,
      owner: LifetimeOwner.DynamicValue,
      commit: LifetimeCommit.AtomicRange,
    });
    return [
      {
        op: OpKind.Content,
        render: computed.resume.qrl,
        id: { kind: SeedKind.Content, ordinal: ctx.contentCounter.next++ },
        lifetime,
      },
    ];
  }
  return lowerText(expression, ctx);
}

/** A literal array in render position is a fragment spelled differently. */
export function isFragmentArray(node: Node): node is ArrayExpression {
  return (
    node.type === 'ArrayExpression' &&
    node.elements.every((element) => element !== null && element.type !== 'SpreadElement')
  );
}

export function readRenderBranch(value: JsxValue) {
  if (value.kind === JsxValueKind.Conditional && value.hasJsxValue) {
    return {
      test: value.node.test,
      then: createBranchArm(value.node.consequent, value.then),
      else: createBranchArm(value.node.alternate, value.else),
    };
  }
  if (value.kind === JsxValueKind.Logical && value.node.operator === '&&') {
    return {
      test: value.node.left,
      then: createBranchArm(value.node.right, value.right),
      else: null,
    };
  }
  return null;
}

function createBranchArm(expression: Expression, value: JsxValue): BranchArm {
  return {
    expression: value.kind === JsxValueKind.Empty ? null : expression,
    range: [expression.start, expression.end],
  };
}
