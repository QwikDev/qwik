import {
  ArgKind,
  BindTargetKind,
  CallTargetKind,
  ComponentPropsKind,
  ComponentTargetKind,
  ExprKind,
  HandlerKind,
  OpKind,
  ProgramBodyKind,
  ProjectionKind,
  PropKind,
  PropsPartKind,
  QrlBodyKind,
  ResumeKind,
  RowKind,
  SetupKind,
  ValueKind,
  type Arg,
  type BindTarget,
  type Expr,
  type ExpressionIR,
  type LinkedQrl,
  type LinkedModule,
  type LinkedOp,
  type LocalId,
  type ModulePlan,
  type Op,
  type Prop,
  type HookDecl,
  HookBodyKind,
  type Qrl,
  type QrlId,
  type QrlUse,
  type Setup,
  type Value,
} from '../schema';
import { ValueIrKind, collectIrBindingIds, type ValueIR } from '../schema/value-ir';
import { assertNever } from '../errors';
import { childOps } from '../op-tree';

/** Dependencies follow executable edges, never enclosing authored source ranges. */
function createDependencyCollector(module: ModulePlan | LinkedModule) {
  const bindings = new Set<LocalId>();
  const qrls = new Set<QrlId>();
  const functions = new Set<QrlId>();
  const programs = new Set<number>();
  const payloads = new Set<number>();

  function visitQrlUse(value: QrlUse | null) {
    if (value !== null) {
      qrls.add(value.qrl);
    }
  }

  function visitPayload(index: number) {
    if (payloads.has(index)) {
      return;
    }
    payloads.add(index);
    const source = module.payloads[index];
    for (const read of source.reads) {
      bindings.add(read.binding);
      if (read.value !== undefined) {
        visitExpressionIr(read.value);
      }
    }
    source.qrls.forEach((entry) => visitQrlUse(entry.use));
    source.renders.forEach((entry) => visitProgram(entry.program));
    source.setups?.forEach((entry) => entry.setup.forEach(visitSetup));
  }

  function visitExpressionIr(value: ExpressionIR) {
    if (value.kind === ExprKind.Js) {
      visitPayload(value.payload);
      return;
    }
    collectIrBindingIds(value as ValueIR, bindings);
    switch (value.kind) {
      case ValueIrKind.Cond:
        visitExpressionIr(value.test);
        visitExpressionIr(value.then);
        visitExpressionIr(value.else);
        break;
      case ValueIrKind.Member:
        visitExpressionIr(value.obj);
        break;
      case ValueIrKind.PropRead:
        visitExpressionIr(value.fallback);
        break;
      case ValueIrKind.Template:
        for (const part of value.parts) {
          if (typeof part !== 'string') {
            visitExpressionIr(part);
          }
        }
        break;
      case ValueIrKind.Lit:
      case ValueIrKind.Undef:
      case ValueIrKind.SignalRead:
      case ValueIrKind.StoreRead:
      case ValueIrKind.BindingRead:
      case ValueIrKind.Index:
      case ValueIrKind.Unary:
      case ValueIrKind.Bin:
      case ValueIrKind.Logic:
      case ValueIrKind.Array:
      case ValueIrKind.Object:
        break;
      default:
        assertNever(value, 'expression');
    }
  }

  function visitExpression(value: Expr) {
    if (value.kind === ExprKind.Js) {
      visitPayload(value.payload);
    } else {
      visitExpressionIr(value.ir);
    }
  }

  function visitValue(entry: Value) {
    switch (entry.v) {
      case ValueKind.Read:
        visitExpression(entry.expr);
        break;
      case ValueKind.Computed:
        if (entry.resume.r === ResumeKind.Qrl) {
          visitQrlUse(entry.resume.qrl);
        } else {
          visitExpression(entry.expr);
        }
        break;
      case ValueKind.Qrl:
        visitQrlUse(entry.use);
        break;
      case ValueKind.Render:
        visitProgram(entry.program);
        break;
      case ValueKind.Static:
        break;
      default:
        assertNever(entry, 'value');
    }
  }

  function visitArgument(entry: Arg) {
    switch (entry.a) {
      case ArgKind.Expr:
      case ArgKind.Spread:
        visitExpression(entry.expr);
        break;
      case ArgKind.Value:
        visitValue(entry.value);
        break;
      case ArgKind.Qrl:
        visitQrlUse(entry.use);
        break;
      case ArgKind.QrlBinding:
        break;
      default:
        assertNever(entry, 'argument');
    }
  }

  function visitPattern(target: BindTarget | null) {
    if (target?.bind === BindTargetKind.Pattern) {
      visitPayload(target.pattern);
    }
  }

  function visitSetup(entry: Setup) {
    switch (entry.s) {
      case SetupKind.Call:
        // A hook's twins come from its own source, so that edge stays a runtime dependency.
        if (
          entry.target.kind === CallTargetKind.Binding ||
          entry.target.kind === CallTargetKind.Marker
        ) {
          bindings.add(entry.target.binding);
        } else if (entry.target.kind === CallTargetKind.Value) {
          visitExpressionIr(entry.target.value);
        } else if (entry.target.subpathBinding !== undefined) {
          bindings.add(entry.target.subpathBinding);
        }
        entry.args.forEach(visitArgument);
        visitPattern(entry.result);
        break;
      case SetupKind.Const:
        if (entry.value !== undefined) {
          visitValue(entry.value);
        }
        if (entry.defaultValue !== undefined) {
          visitValue(entry.defaultValue);
        }
        visitPattern(entry.result);
        break;
      case SetupKind.PropDefault:
        visitExpression(entry.initializer);
        break;
      case SetupKind.Js:
        visitPayload(entry.payload);
        break;
      case SetupKind.RenderValue:
        visitProgram(entry.program);
        visitPattern(entry.result);
        break;
      case SetupKind.LocalComponent:
        visitProgram(entry.program);
        if (entry.parameter !== null) {
          visitPayload(entry.parameter.pattern);
        }
        break;
      case SetupKind.Style:
        if (typeof entry.css !== 'string') {
          visitPayload(entry.css.dynamic);
        }
        visitPattern(entry.result);
        break;
      case SetupKind.LocalFunction:
        functions.add(entry.use.qrl);
        break;
      case SetupKind.PropRest:
        break;
      default:
        assertNever(entry, 'setup');
    }
  }

  function visitProp(entry: Prop) {
    switch (entry.k) {
      case PropKind.Dynamic:
      case PropKind.Spread:
      case PropKind.Ref:
      case PropKind.InnerHtml:
        visitValue(entry.value);
        break;
      case PropKind.Event:
        entry.handlers.forEach((handler) => {
          if (handler.h === HandlerKind.Value) {
            visitValue(handler.value);
          } else {
            bindings.add(handler.signal);
          }
        });
        break;
      case PropKind.Static:
        break;
      default:
        assertNever(entry, 'prop');
    }
  }

  function visitOp(entry: Op | LinkedOp) {
    switch (entry.op) {
      case OpKind.Element:
        entry.props.forEach(visitProp);
        visitQrlUse(entry.propsEffect);
        break;
      case OpKind.Hole:
        visitValue(entry.value);
        break;
      case OpKind.Component:
        if (entry.target.t === ComponentTargetKind.Dynamic) {
          visitExpressionIr(entry.target.value);
        } else {
          bindings.add(entry.target.binding);
        }
        if (entry.props.c === ComponentPropsKind.Entries) {
          entry.props.props.forEach(visitProp);
        } else {
          visitQrlUse(entry.props.compute);
        }
        entry.projections.forEach((projection) => {
          if (projection.kind === ProjectionKind.Render) {
            visitQrlUse(projection.use);
            visitQrlUse(projection.nameUse ?? null);
          } else {
            visitQrlUse(projection.fallback);
          }
        });
        visitQrlUse(entry.dynamicSlot ?? null);
        break;
      case OpKind.Branch:
        visitValue(entry.condition);
        visitQrlUse(entry.then);
        visitQrlUse(entry.else);
        break;
      case OpKind.Each:
        visitValue(entry.source.value);
        if (entry.key !== null) {
          visitValue(entry.key);
        }
        if (entry.row.r === RowKind.Chunk) {
          visitQrlUse(entry.row.use);
        } else {
          visitProgram(entry.row.program);
        }
        break;
      case OpKind.Slot:
        visitQrlUse(entry.fallback);
        if (entry.nameValue !== undefined) {
          visitValue(entry.nameValue);
        }
        break;
      case OpKind.Content:
        visitQrlUse(entry.render);
        break;
      case OpKind.Catch:
        visitQrlUse(entry.content);
        visitQrlUse(entry.fallback);
        if (entry.onError !== undefined) {
          visitValue(entry.onError);
        }
        break;
      case OpKind.Pending:
        visitQrlUse(entry.content);
        if (entry.fallback !== null) {
          visitQrlUse(entry.fallback);
        }
        if (entry.delay !== null) {
          visitValue(entry.delay);
        }
        break;
      case OpKind.Static:
        break;
      default:
        assertNever(entry, 'op');
    }
    childOps(entry).forEach(visitOp);
  }

  function visitProgram(index: number) {
    if (programs.has(index)) {
      return;
    }
    programs.add(index);
    const entry = module.programs[index];
    entry.setup.forEach(visitSetup);
    if (entry.body.kind === ProgramBodyKind.Ops) {
      entry.body.ops.forEach(visitOp);
    } else {
      visitExpression(entry.body.expr);
    }
  }

  return {
    visitSetup,
    visitValue,
    visitProgram,
    visitPayload,
    visitExpression,
    visitQrlUse,
    visitBinding: (binding: number) => bindings.add(binding),
    visitFunction: (use: QrlUse) => functions.add(use.qrl),
    dependencies: (): LinkedQrl['dependencies'] => ({
      bindings: [...bindings],
      qrls: [...qrls],
      functions: [...functions],
    }),
  };
}

export function collectQrlDependencies(
  module: ModulePlan | LinkedModule,
  qrl: Qrl
): LinkedQrl['dependencies'] {
  const {
    visitPayload,
    visitExpression,
    visitProgram,
    visitQrlUse,
    visitBinding,
    visitFunction,
    dependencies,
  } = createDependencyCollector(module);
  switch (qrl.body.b) {
    case QrlBodyKind.Js:
      visitPayload(qrl.body.payload);
      break;
    case QrlBodyKind.Expr:
      visitExpression(qrl.body.expr);
      break;
    case QrlBodyKind.Program:
      visitProgram(qrl.body.program);
      break;
    case QrlBodyKind.Alias:
      visitBinding(qrl.body.binding);
      break;
    case QrlBodyKind.Task:
      break;
    default:
      assertNever(qrl.body, 'QRL body');
  }
  qrl.functions?.forEach(({ use }) => visitFunction(use));
  qrl.params.sources.forEach(visitPayload);
  if (qrl.declaration !== undefined && qrl.parameter !== undefined) {
    visitPayload(qrl.parameter.pattern);
  }
  for (const part of qrl.propsParts) {
    switch (part.kind) {
      case PropsPartKind.Event:
        visitQrlUse(part.use);
        break;
      case PropsPartKind.Expression:
      case PropsPartKind.Spread:
        visitPayload(part.value);
        break;
      case PropsPartKind.Static:
        break;
      default:
        assertNever(part, 'props part');
    }
  }
  return dependencies();
}

/** A compiled hook body's imports: its setup calls, payload reads and returned value. */
export function collectHookDependencies(
  module: ModulePlan | LinkedModule,
  hook: HookDecl
): LinkedQrl['dependencies'] {
  const { visitSetup, visitValue, visitPayload, dependencies } = createDependencyCollector(module);
  if (hook.body.kind === HookBodyKind.Setup) {
    hook.body.setup.forEach(visitSetup);
    if (hook.body.returns !== null) {
      visitValue(hook.body.returns);
    }
  } else {
    visitPayload(hook.body.payload);
  }
  return dependencies();
}
