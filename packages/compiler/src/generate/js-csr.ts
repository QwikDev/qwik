/** `generateJsCsr(browserLinkedPlan, options)` — browser modules from the browser LinkedPlan. */
import {
  ArgPass,
  BoundaryKind,
  Environment,
  HandlerKind,
  OpKind,
  PropKind,
  ProgramBodyKind,
  QrlBodyKind,
  ResumeKind,
  RowKind,
  ValueKind,
  type LinkedModule,
  type LinkedPlan,
  type LinkedQrl,
  type LinkedOp,
  type Prop,
  type HookDecl,
  type LocalId,
  type QrlUse,
  type Value,
} from '../schema';
import { QwikDirective, QwikWord, QwikGenWord } from '../words';
import { UnsupportedError, assertNever } from '../errors';
import { generatePlanModules, type QwikModuleEmitter } from './assemble-module';
import {
  captureNames,
  boundReference,
  capturePrelude,
  functionPrelude,
  usedParamPrefix,
} from './captures';
import {
  emptyFunctionEmission,
  programKind,
  ProgramKind,
  rowShapeCode,
  sharedQrlFunction,
  type FunctionEmission,
} from './emit-function';
import {
  extractPayloadJs,
  bindHandlerJs,
  boundHandlersJs,
  capturedQrlJs,
  computedEventQrl,
  inlineValueJs,
  functionText,
  revealArgsJs,
} from './print-js';
import {
  chunkImportSpecifier,
  createQrlResolver,
  type QrlResolver,
  syncQrlHoists,
} from './qrl-chunks';
import { isValueContentHole } from './entry-strategy';
import { requestBindingImport } from './emit-import';
import {
  deferRenderAfterTasks,
  emitJsSetup,
  emitHookBody,
  mayBe,
  parameterDefaults,
  readSource,
  withMarkerEmitter,
} from './emit-setup';
import { emitCollectionSource } from './emit-collection';
import { foldStaticOp } from './fold-static';
import { inlineStringValue, isFullyStaticSubtree } from '../static-subtree';
import {
  allocateGeneratedNames,
  emitComponentCall,
  type ComponentEmission,
  type GeneratedNames,
  payloadQrlJs,
  inlineRowFunctionJs,
  inlineRowNames,
  programNames,
  slotNameJs,
  useOnRootOps,
} from './emit-component';
import { authoredNames, createNameAllocator } from '../names';
import { type GenerateOutput, type PresentationOptions } from './output';

const WORKER_CTX_NAME = 'worker$';
/** Rewritten by the qwik-vite worker plugin to the chunk's served path. */
const WORKER_CHUNK_PREFIX = '__QWIK_WORKER_QRL__:';

type TextOp = Extract<LinkedOp, { op: OpKind.Static | OpKind.Hole }>;
type RangeOp = Extract<
  LinkedOp,
  { op: OpKind.Branch | OpKind.Each | OpKind.Content | OpKind.Pending | OpKind.Catch }
>;

export function generateJsCsr(
  plan: LinkedPlan,
  options: PresentationOptions
): Promise<GenerateOutput> {
  return generatePlanModules(plan, options, {
    name: 'generateJsCsr',
    environment: Environment.Browser,
    createEmitter: (module) => new CsrModuleEmitter(module, options),
    placement: 'module-top',
  });
}

interface SharedBatch {
  source: string;
  effect: string;
  eligible: boolean;
  patches: string[];
  hoists: string[];
  declarations: string[];
  targets: { argument: string; parameter: string }[];
}

/** Everything one render pass carries — created in renderProgram, threaded explicitly. */
interface RenderPass {
  row?: {
    outer: Set<number>;
    collection: string;
    handlers: { name: string; value: string }[];
    root?: string;
    paths: Map<string, string>;
  };
  batches: Map<number, { remaining: number; patches: string[]; shared?: SharedBatch }>;
  names: GeneratedNames;
  next: (prefix: string) => string;
  propSources: Map<string, string>;
  /** `<Reveal>` groups declared in this pass, by group ordinal. */
  revealGroups: Map<number, string>;
}

class CsrModuleEmitter implements QwikModuleEmitter {
  readonly imports = new Set<string>();
  readonly chunkImports: string[] = [];
  readonly hoists: string[] = [];
  private readonly declaredSymbols = new Set<string>();
  private readonly lazyQrls = new Set<string>();
  /** Module bindings the inline value copies read, for a chunk that hosts them to import. */
  private readonly mirroredBindings = new Set<LocalId>();

  constructor(
    private readonly module: LinkedModule,
    private readonly options: PresentationOptions,
    private readonly useOnRoots = useOnRootOps(module),
    private readonly resolveQrlUse: QrlResolver = createQrlResolver(module),
    private readonly authored = authoredNames(module),
    private readonly generatedNames = allocateGeneratedNames(module)
  ) {}

  emitPayload(payload: number, names: GeneratedNames): string {
    return extractPayloadJs(
      this.module,
      payload,
      undefined,
      undefined,
      [],
      withMarkerEmitter(
        this.module,
        this.imports,
        (use) => this.payloadQrl(use, names),
        this.chunkImports,
        (use) => this.capturedChunkReference(use, names.props)
      )
    );
  }

  /** A QRL in authored code: a nested component prints in place, a lifted one bound. */
  private payloadQrl(use: QrlUse, names: GeneratedNames): string {
    return payloadQrlJs(
      this.module,
      this.resolveQrlUse(use, names.props).qrl,
      (qrl, names) => this.emitProgram(qrl, names),
      () => this.lazyRenderReference(use, names.props)
    );
  }

  emitHook(hook: HookDecl, names: GeneratedNames): string {
    return emitHookBody(
      this.module,
      hook,
      this.imports,
      withMarkerEmitter(
        this.module,
        this.imports,
        (use) => this.lazyRenderReference(use, names.props),
        this.chunkImports,
        (use) => this.capturedChunkReference(use, names.props)
      ),
      names,
      { chunkImports: this.chunkImports }
    );
  }

  emitProgram(qrl: LinkedQrl, names: GeneratedNames): ComponentEmission {
    if (qrl.body.b !== QrlBodyKind.Program) {
      throw new Error(`pipeline.generateJsCsr: splicing the non-program qrl "${qrl.id}"`);
    }
    return this.renderProgram(qrl.body.program, qrl.declaration?.name ?? qrl.name, names);
  }

  /** The shared render core — component bodies and branch arm programs emit identically. */
  private renderProgram(
    programId: number,
    ownerName: string,
    names: GeneratedNames
  ): ComponentEmission {
    const program = this.module.programs[programId];
    if (program.body.kind !== ProgramBodyKind.Ops) {
      throw new Error('pipeline.generateJsCsr: js-bodied programs not implemented yet');
    }
    const pass: RenderPass = {
      batches: new Map(
        (program.effectSizes ?? []).map((remaining, id) => [id, { remaining, patches: [] }])
      ),
      names,
      next: createNameAllocator(this.authored),
      propSources: new Map(),
      revealGroups: new Map(),
    };
    const emitQrl = withMarkerEmitter(
      this.module,
      this.imports,
      (use) => this.payloadQrl(use, names),
      this.chunkImports,
      (use) => this.capturedChunkReference(use, names.props)
    );
    const statements = emitJsSetup(
      this.module,
      program,
      this.imports,
      emitQrl,
      (nested, localNames = names) =>
        this.renderProgram(nested, `${ownerName}_${nested}`, localNames),
      names,
      { chunkImports: this.chunkImports }
    );
    const setupCount = statements.length;
    const params = parameterDefaults(this.module, program, this.imports, emitQrl);
    const finish = (value: string): ComponentEmission => ({
      ...(mayBe(program.facts.waitForTasks)
        ? deferRenderAfterTasks(
            this.imports,
            pass.next,
            (invokeContext) => `${invokeContext}.pendingSetup`,
            statements,
            setupCount,
            value
          )
        : { statements, value }),
      params,
      async: program.async,
    });
    const ops = program.body.ops;
    if (ops.length === 0) {
      return finish('[]');
    }
    if (ops.length === 1) {
      return finish(this.op(ops[0], ownerName, statements, pass));
    }
    if (ops.every((op): op is TextOp => op.op === OpKind.Static || op.op === OpKind.Hole)) {
      return finish(`[${this.textRoots(ops, ownerName, statements, pass).join(', ')}]`);
    }
    return finish(this.fragmentRoot(ops, ownerName, statements, pass));
  }

  private fragmentRoot(
    ops: LinkedOp[],
    ownerName: string,
    statements: string[],
    pass: RenderPass
  ): string {
    // A foreign fragment parses inside its namespace element, which then stands in for the fragment.
    const namespace = ops.find(
      (op): op is Extract<LinkedOp, { op: OpKind.Element }> => op.op === OpKind.Element
    )?.namespace;
    const { el: fragment, template } = this.mountElementTemplate(
      ownerName,
      statements,
      pass,
      namespace,
      QwikGenWord.Fragment
    );
    this.walkChildren(ops, fragment, statements, pass);
    const html = templateChildren(ops)
      .map((child) => foldStaticOp(child))
      .join('');
    this.hoistTemplate(template, html, QwikWord.CreateTemplate, namespace);
    const singleNode =
      ops.length === 1 && (ops[0].op === OpKind.Static || ops[0].op === OpKind.Hole);
    return singleNode
      ? childPathExpression(fragment, 0, 1, this.imports)
      : `[...${fragment}.childNodes]`;
  }

  private textRoots(
    ops: TextOp[],
    ownerName: string,
    statements: string[],
    pass: RenderPass
  ): string[] {
    const fragment = pass.next(QwikGenWord.Fragment);
    const template = `${ownerName}_${pass.next(QwikGenWord.Template)}`;
    statements.push(`const ${fragment} = ${template}(${pass.names.ctx}.document);`);

    this.imports.add(QwikWord.FirstChild);
    this.imports.add(QwikWord.NextSibling);
    const roots: string[] = [];
    let path = `${QwikWord.FirstChild}(${fragment})`;
    for (const op of ops) {
      let text: string;
      if (op.op === OpKind.Static) {
        text = pass.next(QwikGenWord.Text);
        statements.push(`const ${text} = ${path};`);
      } else {
        const marker = pass.next(QwikGenWord.Marker);
        statements.push(`const ${marker} = ${path};`);
        text = pass.next(QwikGenWord.Text);
        statements.push(`const ${text} = ${pass.names.ctx}.document.createTextNode('');`);
        statements.push(`${marker}.replaceWith(${text});`);
        this.bindTextHole(op, text, statements, pass);
      }
      roots.push(text);
      path = `${QwikWord.NextSibling}(${text})`;
    }

    this.hoistTemplate(
      template,
      ops.map((op) => (op.op === OpKind.Static ? op.html : '<!>')).join('')
    );
    return roots;
  }

  /** Returns the local holding the op's root node. */
  private op(op: LinkedOp, ownerName: string, statements: string[], pass: RenderPass): string {
    switch (op.op) {
      case OpKind.Static:
        return this.staticRoot(op, ownerName, statements, pass);
      case OpKind.Element:
        return this.elementRoot(op, ownerName, statements, pass);
      case OpKind.Hole:
        return this.holeRoot(op, statements, pass);
      case OpKind.Component:
        return this.createComponent(op, statements, pass);
      case OpKind.Slot:
        // A slot resolves asynchronously; the marker keeps the program output synchronous.
        return this.fragmentRoot([op], ownerName, statements, pass);
      case OpKind.Branch:
      case OpKind.Each:
      case OpKind.Content:
      case OpKind.Catch:
      case OpKind.Pending:
        return this.rangeRoot(op, statements, pass);
      default:
        return assertNever(op, 'op');
    }
  }

  private createComponent(
    op: Extract<LinkedOp, { op: OpKind.Component }>,
    statements: string[],
    pass: RenderPass
  ): string {
    const component = pass.next(QwikGenWord.Component);
    const call = emitComponentCall(
      this.module,
      op,
      pass,
      this.imports,
      (use) => {
        const { qrl, args } = this.resolveQrlUse(use, pass.names.props);
        return { qrl, reference: this.lazyQrlReference(qrl), args };
      },
      QwikWord.CreateDynamicTag,
      (use) => this.valueChunkReference(use, pass.names.props)
    );
    statements.push(
      ...call.rootDeclarations,
      ...call.statements,
      `const ${component} = ${call.expression};`
    );
    return component;
  }

  private holeRoot(
    op: Extract<LinkedOp, { op: OpKind.Hole }>,
    statements: string[],
    pass: RenderPass
  ): string {
    const text = pass.next(QwikGenWord.Text);
    statements.push(`const ${text} = ${pass.names.ctx}.document.createTextNode('');`);
    this.bindTextHole(op, text, statements, pass);
    return text;
  }

  private staticRoot(
    op: Extract<LinkedOp, { op: OpKind.Static }>,
    ownerName: string,
    statements: string[],
    pass: RenderPass
  ): string {
    const mounted = this.mountFragmentTemplate(ownerName, statements, pass);
    this.hoistTemplate(mounted.template, foldStaticOp(op));
    return mounted.el;
  }

  private elementRoot(
    op: Extract<LinkedOp, { op: OpKind.Element }>,
    ownerName: string,
    statements: string[],
    pass: RenderPass
  ): string {
    const mounted = this.mountElementTemplate(ownerName, statements, pass, op.namespace);
    if (pass.row !== undefined) {
      pass.row.root ??= mounted.el;
    }
    this.wireElement(op, mounted.el, statements, pass);
    const lazyTextEffects = new Set(
      [...pass.batches]
        .filter(
          ([, batch]) =>
            batch.remaining === 0 && batch.shared?.eligible && batch.shared.targets.length > 0
        )
        .map(([id]) => id)
    );
    this.hoistTemplate(
      mounted.template,
      foldStaticOp(templateOp(op, lazyTextEffects)),
      QwikWord.CreateElementTemplate,
      op.namespace
    );
    return mounted.el;
  }

  /**
   * Wires an element's props, then its children, then the props effect, so an innerHTML that effect
   * carries replaces the children instead of being walked.
   */
  private wireElement(
    op: Extract<LinkedOp, { op: OpKind.Element }>,
    el: string,
    statements: string[],
    pass: RenderPass
  ): void {
    const propsEffect: string[] = [];
    if (op.propsEffect !== null) {
      // One effect applies the whole props object, so spreads keep their authored override order.
      const { qrl, args } = this.resolveQrlUse(op.propsEffect, pass.names.props);
      const effect = pass.next(QwikGenWord.Effect);
      const scope = op.styleScopedId === null ? '' : `, ${JSON.stringify(op.styleScopedId)}`;
      this.imports.add(QwikWord.CreatePropsEffect);
      propsEffect.push(
        `const ${effect} = ${QwikWord.CreatePropsEffect}(${el}, [${args.join(', ')}], ${this.inlineSymbol(qrl)}, ${pass.names.ctx}.scheduler${scope});`,
        `${pass.names.ctx}.scheduler.run(${effect});`
      );
    }
    if (op.eventParams !== undefined) {
      const params = op.eventParams.map((binding) => this.module.bindings[binding].name);
      statements.push(`${el}._qEventParam = ${params[0]};`);
    }
    for (const prop of op.props) {
      switch (prop.k) {
        case PropKind.Static: {
          break;
        }
        case PropKind.Event: {
          this.event(prop.name, prop.handlers, el, statements, pass);
          break;
        }
        case PropKind.Dynamic: {
          this.dynamicProp(
            prop,
            el,
            statements,
            pass,
            prop.name === 'class' ? op.styleScopedId : null
          );
          break;
        }
        case PropKind.Ref: {
          this.imports.add(QwikWord.SetRef);
          statements.push(`${QwikWord.SetRef}(${inlineValueJs(this.module, prop.value)}, ${el});`);
          break;
        }
        case PropKind.InnerHtml: {
          // A literal is already in the template; anything else patches innerHTML like an attribute.
          if (inlineStringValue(prop.value) === null) {
            const { value, effect } = prop;
            this.dynamicProp(
              { k: PropKind.Dynamic, name: QwikDirective.InnerHtml, value, effect },
              el,
              statements,
              pass,
              null
            );
          }
          break;
        }
        case PropKind.Spread: {
          throw new UnsupportedError(`the prop "${prop.k}" in a csr element`);
        }
        default: {
          assertNever(prop, 'prop');
        }
      }
    }
    this.walkChildren(op.children, el, statements, pass);
    statements.push(...propsEffect);
  }

  /** Dispatches a node's children; nested elements compose the locator path. */
  private walkChildren(
    children: readonly LinkedOp[],
    elementExpr: string,
    statements: string[],
    pass: RenderPass
  ): void {
    const nodeCount = children.reduce((count, child) => count + templateNodeCount(child), 0);
    const dynamicChildren: { child: LinkedOp; path: string }[] = [];
    let nodeIndex = 0;
    for (const child of children) {
      const isStatic =
        child.op === OpKind.Static || (child.op === OpKind.Element && isFullyStaticSubtree(child));
      if (!isStatic) {
        dynamicChildren.push({
          child,
          path: childPathExpression(elementExpr, nodeIndex, nodeCount, this.imports),
        });
      }
      nodeIndex += templateNodeCount(child);
    }
    // A mount that inserts nodes right away shifts every later sibling path.
    const firstReplacingMount = dynamicChildren.findIndex(
      ({ child }) =>
        child.op === OpKind.Component || child.op === OpKind.Slot || fillsRangeOnMount(child)
    );
    if (firstReplacingMount !== -1) {
      for (const located of dynamicChildren.slice(firstReplacingMount + 1)) {
        const word = located.child.op === OpKind.Element ? QwikGenWord.Element : QwikGenWord.Marker;
        located.path = this.bindNode(located.path, word, statements, pass);
      }
    }
    for (const { child, path } of dynamicChildren) {
      switch (child.op) {
        case OpKind.Hole: {
          this.textHole(child, path, statements, pass, nodeCount, elementExpr);
          break;
        }
        case OpKind.Element: {
          if (
            child.propsEffect !== null ||
            child.props.some((prop) => prop.k !== PropKind.Static)
          ) {
            const el = this.bindNode(path, QwikGenWord.Element, statements, pass);
            this.wireElement(child, el, statements, pass);
          } else {
            this.walkChildren(child.children, path, statements, pass);
          }
          break;
        }
        case OpKind.Branch:
        case OpKind.Each:
        case OpKind.Content:
        case OpKind.Catch:
        case OpKind.Pending: {
          const { start, end } = this.locateRange(path, statements, pass);
          this.mountRange(child, start, end, statements, pass);
          break;
        }
        case OpKind.Slot: {
          this.mountSlot(child, path, statements, pass);
          break;
        }
        case OpKind.Component: {
          this.mountComponent(child, path, statements, pass);
          break;
        }
        case OpKind.Static: {
          throw new UnsupportedError(`the child op "${child.op}" in a csr element`);
        }
        default: {
          assertNever(child, 'op');
        }
      }
    }
  }

  /** Names a located node once; a hoisted locator is already a name. */
  private bindNode(
    path: string,
    word: QwikGenWord,
    statements: string[],
    pass: RenderPass
  ): string {
    if (/^\w+$/.test(path)) {
      return path;
    }
    const name = pass.next(word);
    statements.push(`const ${name} = ${path};`);
    pass.row?.paths.set(name, path);
    return name;
  }

  private mountComponent(
    op: Extract<LinkedOp, { op: OpKind.Component }>,
    path: string,
    statements: string[],
    pass: RenderPass
  ): void {
    const component = this.createComponent(op, statements, pass);
    // A component body may be async, so the placeholder waits the way a slot's does.
    const marker = this.bindNode(path, QwikGenWord.Marker, statements, pass);
    this.imports.add(QwikWord.ReplaceMarker);
    statements.push(`${QwikWord.ReplaceMarker}(${marker}, ${component});`);
  }

  private mountSlot(
    op: Extract<LinkedOp, { op: OpKind.Slot }>,
    path: string,
    statements: string[],
    pass: RenderPass
  ): void {
    const marker = this.bindNode(path, QwikGenWord.Marker, statements, pass);
    this.imports.add(QwikWord.ReplaceMarker);
    statements.push(
      `${pass.names.ctx}.scheduler.waitFor(${QwikWord.ReplaceMarker}(${marker}, ${this.createSlot(op, statements, pass)}));`
    );
  }

  private createSlot(
    op: Extract<LinkedOp, { op: OpKind.Slot }>,
    statements: string[],
    pass: RenderPass
  ): string {
    const name = slotNameJs(this.module, op, pass.next, statements);
    this.imports.add(QwikWord.CreateSlot);
    return `${QwikWord.CreateSlot}(${this.slotArguments(op, pass.names.props, name)})`;
  }

  private slotArguments(
    op: Extract<LinkedOp, { op: OpKind.Slot }>,
    propsName: string,
    name: string
  ): string {
    if (op.fallback === null) {
      return name;
    }
    const { qrl, args } = this.resolveQrlUse(op.fallback, propsName);
    return `${name === '' ? "''" : name}, ${capturedQrlJs(this.lazyQrlReference(qrl), args)}`;
  }

  private rangeRoot(op: RangeOp, statements: string[], pass: RenderPass): string {
    const range = pass.next(QwikGenWord.Range);
    this.imports.add(QwikWord.CreateRangeMarkers);
    statements.push(`const ${range} = ${QwikWord.CreateRangeMarkers}(${pass.names.ctx}.document);`);
    const start = `${range}[0]`;
    this.mountRange(op, start, `${range}[1]`, statements, pass);
    // Rows filled on mount sit between the markers in the pair's fragment.
    return fillsRangeOnMount(op) ? `[...${start}.parentNode.childNodes]` : range;
  }

  private mountRange(
    op: RangeOp,
    start: string,
    end: string,
    statements: string[],
    pass: RenderPass
  ): void {
    switch (op.op) {
      case OpKind.Branch:
        return this.createBranchBlock(op, start, end, statements, pass);
      case OpKind.Each:
        return this.createCollectionBlock(op, start, end, statements, pass);
      case OpKind.Content:
        return this.createContentBlock(op, start, end, statements, pass);
      case OpKind.Catch:
        return this.createCatchBlock(op, start, end, statements, pass);
      case OpKind.Pending:
        return this.createPendingBlock(op, start, end, statements, pass);
      default:
        return assertNever(op, 'range op');
    }
  }

  private createCatchBlock(
    op: Extract<RangeOp, { op: OpKind.Catch }>,
    start: string,
    end: string,
    statements: string[],
    pass: RenderPass
  ): void {
    this.imports.add(QwikWord.CreateCatch);
    const content = this.capturedChunkReference(op.content, pass.names.props);
    const fallback = this.capturedChunkReference(op.fallback, pass.names.props);
    const onError = op.onError === undefined ? '' : `, ${this.catchOnError(op.onError, pass)}`;
    statements.push(
      `${QwikWord.CreateCatch}(${pass.names.ctx}, ${start}, ${end}, ${content}, ${fallback}${onError});`
    );
  }

  /** `onError$` loads only when the boundary catches, as an event handler does. */
  private catchOnError(onError: Value, pass: RenderPass): string {
    if (onError.v !== ValueKind.Qrl) {
      return inlineValueJs(this.module, onError);
    }
    const { qrl, args } = this.resolveQrlUse(onError.use, pass.names.props);
    return capturedQrlJs(this.lazyQrlReference(qrl), args);
  }

  /** Content and fallback are lazy render chunks; the runtime races them inside the range. */
  private createPendingBlock(
    op: Extract<RangeOp, { op: OpKind.Pending }>,
    start: string,
    end: string,
    statements: string[],
    pass: RenderPass
  ): void {
    this.imports.add(QwikWord.CreatePending);
    // Both sides import statically: the fallback must show synchronously while content is pending.
    const content = this.capturedChunkReference(op.content, pass.names.props);
    const fallback =
      op.fallback === null
        ? 'undefined'
        : this.capturedChunkReference(op.fallback, pass.names.props);
    const delay = op.delay === null ? '0' : inlineValueJs(this.module, op.delay);
    const reveal = revealArgsJs(this.module, op.reveal, { ...pass, statements }, this.imports);
    statements.push(
      `${QwikWord.CreatePending}(${pass.names.ctx}, ${start}, ${end}, ${content}, ${fallback}, ${delay}${reveal});`
    );
  }

  private createContentBlock(
    op: Extract<LinkedOp, { op: OpKind.Content }>,
    start: string,
    end: string,
    statements: string[],
    pass: RenderPass
  ): void {
    const { qrl } = this.resolveQrlUse(op.render, pass.names.props);
    const render = isValueContentHole(this.module, qrl)
      ? this.capturedValueReference(op.render, pass.names.props)
      : this.lazyRenderReference(op.render, pass.names.props);
    const content = pass.next(QwikGenWord.Content);
    this.imports.add(QwikWord.CreateContentBlock);
    statements.push(
      `const ${content} = ${QwikWord.CreateContentBlock}(${pass.names.ctx}, ${start}, ${end}, [], ${render}, ${this.useOnRoots.has(op)}, true);`,
      `${pass.names.ctx}.scheduler.notify(${content});`
    );
  }

  /** The branch swaps DOM between its start/end comment pair via a range effect. */
  private createBranchBlock(
    op: Extract<LinkedOp, { op: OpKind.Branch }>,
    start: string,
    end: string,
    statements: string[],
    pass: RenderPass
  ): void {
    if (op.condition.v !== ValueKind.Qrl) {
      throw new UnsupportedError('a non-QRL branch condition');
    }
    this.imports.add(QwikWord.CreateBranch);
    const condition = this.capturedValueReference(op.condition.use, pass.names.props);
    const thenRef = this.lazyRenderReference(op.then, pass.names.props);
    const elseRef =
      op.else === null ? 'undefined' : this.lazyRenderReference(op.else, pass.names.props);
    const branch = pass.next(QwikGenWord.Branch);
    const useOnRoot = this.useOnRoots.has(op) ? ', true' : '';
    statements.push(
      `const ${branch} = ${QwikWord.CreateBranch}(${pass.names.ctx}, ${start}, ${end}, ${condition}, ${thenRef}, ${elseRef}${useOnRoot});`
    );
    statements.push(`${pass.names.ctx}.scheduler.notify(${branch});`);
  }

  /** Rows reconcile between the start/end pair; the render chunk imports statically. */
  private createCollectionBlock(
    op: Extract<RangeOp, { op: OpKind.Each }>,
    start: string,
    end: string,
    statements: string[],
    pass: RenderPass
  ): void {
    const source = emitCollectionSource(
      this.module,
      op,
      { statements, next: pass.next, propSources: pass.propSources },
      this.imports,
      (use) => this.lazyRenderReference(use, pass.names.props),
      null
    );
    this.imports.add(QwikWord.CreateCollection);
    switch (op.row.r) {
      case RowKind.Chunk: {
        const render = this.capturedChunkReference(op.row.use, pass.names.props);
        if (op.key !== null && op.key.v !== ValueKind.Qrl) {
          throw new UnsupportedError('a non-QRL collection key');
        }
        const key =
          op.key === null ? 'null' : this.capturedValueReference(op.key.use, pass.names.props);
        statements.push(
          `${pass.names.ctx}.scheduler.waitFor(${QwikWord.CreateCollection}(${pass.names.ctx}, ${start}, ${end}, ${source}, ${key}, ${render}, ${op.index}, ${rowShapeCode(op.shape)}));`
        );
        break;
      }
      case RowKind.Inline: {
        if (op.key !== null) {
          throw new UnsupportedError('a keyed inline collection row');
        }
        // One-shot render: local row function, transient collection, nothing awaited.
        const rowFn = this.inlineRowFunction(op.row, statements);
        statements.push(
          `${QwikWord.CreateCollection}(${pass.names.ctx}, ${start}, ${end}, ${source}, null, ${rowFn}, ${op.index}, ${rowShapeCode(op.shape)}, true);`
        );
        break;
      }
      default:
        assertNever(op.row, 'collection row');
    }
  }

  private locateRange(
    path: string,
    statements: string[],
    pass: RenderPass
  ): { start: string; end: string } {
    const start = this.bindNode(path, QwikGenWord.Start, statements, pass);
    const end = pass.next(QwikGenWord.End);
    this.imports.add(QwikWord.NextSibling);
    statements.push(`const ${end} = ${QwikWord.NextSibling}(${start});`);
    return { start, end };
  }

  /** Inline rows reuse program emission without creating a QRL. */
  private inlineRowFunction(
    row: { program: number; renderId: string },
    statements: string[]
  ): string {
    const names = inlineRowNames(this.generatedNames);
    const emission = this.renderProgram(row.program, row.renderId, names);
    statements.push(inlineRowFunctionJs(this.module, row, names.ctx, emission));
    return row.renderId;
  }

  /**
   * A lazy arm ref wears its captures via `.w([...])` — restored from `_capturesObj._` in the
   * chunk.
   */
  private lazyRenderReference(use: QrlUse, propsName: string): string {
    const resolved = this.resolveQrlUse(use, propsName);
    const ref = this.lazyQrlReference(resolved.qrl);
    return capturedQrlJs(ref, resolved.args);
  }

  /** A value segment takes its captures positionally, so its static form is a thunk. */
  private valueChunkReference(use: QrlUse, propsName: string): string {
    const resolved = this.resolveQrlUse(use, propsName);
    const ref = this.inlineSymbol(resolved.qrl);
    return resolved.args.length === 0 ? ref : `() => ${ref}(${resolved.args.join(', ')})`;
  }

  capturedChunkReference(use: QrlUse, propsName: string): string {
    const resolved = this.resolveQrlUse(use, propsName);
    return boundReference(this.chunkSymbol(resolved.qrl), resolved.args, this.imports);
  }

  private capturedValueReference(use: QrlUse, propsName: string): string {
    const resolved = this.resolveQrlUse(use, propsName);
    return boundReference(this.inlineSymbol(resolved.qrl), resolved.args, this.imports);
  }

  /** An arm's function is a normal render program; source-bodied QRLs replay authored code. */
  qrlFunction(qrl: LinkedQrl): FunctionEmission {
    const shared = sharedQrlFunction(
      this.module,
      qrl,
      this.resolveQrlUse,
      this.options,
      {
        slotContent: QwikWord.RenderSlotContent,
        content: QwikWord.CreateDynamicContent,
      },
      this.authored
    );
    if (shared !== null) {
      return shared;
    }
    if (programKind(qrl) === ProgramKind.CollectionRow) {
      return this.rowFunction(qrl);
    }
    if (qrl.body.b !== QrlBodyKind.Program) {
      throw new UnsupportedError('a render function without a program');
    }
    // A fresh emitter keeps the render's imports/hoists out of the main module.
    const emitter = new CsrModuleEmitter(
      this.module,
      this.options,
      this.useOnRoots,
      this.resolveQrlUse,
      this.authored,
      this.generatedNames
    );
    const isComponent = programKind(qrl) === ProgramKind.Component;
    const names = programNames(this.module, qrl, this.generatedNames);
    const emission = emitter.renderProgram(qrl.body.program, qrl.name, names);
    // Captures restore from `_capturesObj._` ahead of the render statements.
    const captures = captureNames(this.module, qrl);
    const statements = [
      ...capturePrelude(this.module, qrl),
      ...functionPrelude(this.module, qrl, (use) =>
        emitter.capturedChunkReference(use, names.props)
      ),
      ...emission.statements,
    ];
    return {
      imports: new Set([...(captures.length > 0 ? [QwikWord.Captures] : []), ...emitter.imports]),
      chunkImports: emitter.chunkImports,
      hoists: emitter.hoists,
      mirroredBindings: [...emitter.mirroredBindings],
      // Declare what the caller passes, used or not: a missing parameter shifts every later one.
      params: isComponent ? [names.props, names.ctx, ...(emission.params ?? [])] : [names.ctx],
      statements,
      value: emission.value,
      async: emission.async === true,
      generator: false,
      uses: [],
    };
  }

  /** A row mounts through an element template — the root element IS the return value. */
  private rowFunction(qrl: LinkedQrl): FunctionEmission {
    if (qrl.body.b !== QrlBodyKind.Program) {
      throw new UnsupportedError('a non-program collection row');
    }
    const program = this.module.programs[qrl.body.program];
    const body = program.body;
    if (body.kind !== ProgramBodyKind.Ops) {
      throw new UnsupportedError('a js-bodied collection row');
    }
    const root = body.ops[0];
    const elementRoot = body.ops.length === 1 && root.op === OpKind.Element;
    // A fresh emitter keeps the row's imports/chunk references out of the main module.
    const emitter = new CsrModuleEmitter(
      this.module,
      this.options,
      this.useOnRoots,
      this.resolveQrlUse,
      this.authored,
      this.generatedNames
    );
    const next = createNameAllocator(this.authored);
    const pass: RenderPass = {
      batches: new Map(
        (program.effectSizes ?? []).map((remaining, id) => [
          id,
          {
            remaining,
            patches: [],
            ...(elementRoot && program.params.length > 0 && hasFixedRowLayout(root)
              ? {
                  shared: {
                    source: this.module.bindings[program.params[0]].name,
                    effect: next(QwikGenWord.Effect),
                    eligible: true,
                    patches: [],
                    hoists: [],
                    declarations: [],
                    targets: [],
                  },
                }
              : {}),
          },
        ])
      ),
      ...(elementRoot && program.params.length > 0
        ? {
            row: {
              outer: new Set<number>(),
              collection: next(QwikGenWord.Collection),
              handlers: [],
              paths: new Map<string, string>(),
            },
          }
        : {}),
      names: programNames(this.module, qrl, this.generatedNames),
      next,
      propSources: new Map(),
      revealGroups: new Map(),
    };
    const emission = emptyFunctionEmission();
    const statements: string[] = [];
    let value: string;
    if (elementRoot && root.op === OpKind.Element) {
      // Row roots mount through an element template — the root element IS the return value.
      value = emitter.elementRoot(root, qrl.name, statements, pass);
    } else {
      // Rootless rows mount a fragment template; the runtime brackets the nodes in `<!r>`.
      value = emitter.fragmentRoot(body.ops, qrl.name, statements, pass);
    }
    const loopParams = usedParamPrefix(this.module, qrl);
    emission.params = statements.length === 0 ? [] : [pass.names.ctx, ...loopParams];
    const captures = captureNames(this.module, qrl);
    if (captures.length > 0) {
      emitter.imports.add(QwikWord.Captures);
    }
    const row = pass.row;
    const eventSetup: string[] = [];
    if (row !== undefined && row.handlers.length > 0) {
      const factory = next('createRowEvents');
      const outer = [...row.outer].map((binding) => this.module.bindings[binding].name);
      const names = row.handlers.map((handler) => handler.name).join(', ');
      const values = row.handlers.map((handler) => handler.value).join(', ');
      const single = row.handlers.length === 1;
      emitter.hoists.push(
        `function ${factory}(${outer.join(', ')}) { return ${single ? values : `[${values}]`}; }`
      );
      eventSetup.push(
        `const ${single ? names : `[${names}]`} = ${row.collection}.rowEvents ??= ${factory}(${outer.join(', ')});`
      );
      while (loopParams.length < 2) {
        loopParams.push(next('rowIndex'));
      }
      emission.params = [pass.names.ctx, ...loopParams, row.collection];
    }
    emission.statements = [
      ...capturePrelude(this.module, qrl),
      ...functionPrelude(this.module, qrl, (use) =>
        emitter.capturedChunkReference(use, pass.names.props)
      ),
      ...emitJsSetup(
        this.module,
        program,
        emitter.imports,
        withMarkerEmitter(
          this.module,
          emitter.imports,
          (use) => emitter.lazyRenderReference(use, pass.names.props),
          emitter.chunkImports,
          (use) => emitter.capturedChunkReference(use, pass.names.props)
        )
      ),
      ...eventSetup,
      ...statements,
    ];
    emission.value = value;
    emission.imports = emitter.imports;
    emission.chunkImports = emitter.chunkImports;
    emission.hoists = emitter.hoists;
    emission.mirroredBindings = [...emitter.mirroredBindings];
    return emission;
  }

  /** Source-bodied chunks keep nested QRL values lazy. */
  resolveChunkUses(emission: FunctionEmission): FunctionEmission {
    if (emission.uses.length === 0) {
      return emission;
    }
    for (const { qrl } of emission.uses) {
      this.addLazyQrlReference(qrl, emission);
    }
    return emission;
  }

  /** Lazy QRLs: a hoisted `qrl(() => import(chunk))` reference per chunk. */
  private lazyQrlReference(qrl: LinkedQrl): string {
    if (!this.lazyQrls.has(qrl.id)) {
      this.lazyQrls.add(qrl.id);
      this.addLazyQrlReference(qrl, this);
    }
    return `q_${qrl.name}`;
  }

  private addLazyQrlReference(
    qrl: LinkedQrl,
    target: Pick<FunctionEmission, 'imports' | 'hoists'>
  ): void {
    if (qrl.boundary.kind === BoundaryKind.Sync) {
      target.imports.add(QwikWord.QrlSync);
      const [fn, reference] = syncQrlHoists(qrl, functionText(this.qrlFunction(qrl)));
      // The module hoists the function once, shared with static event registration.
      if (target === this) {
        this.chunkSymbol(qrl);
      } else {
        target.hoists.push(fn);
      }
      target.hoists.push(reference);
      return;
    }
    const specifier = chunkImportSpecifier(this.module, qrl, this.options);
    const path = JSON.stringify(specifier);
    const name = JSON.stringify(qrl.name);
    if (qrl.ctxName === WORKER_CTX_NAME) {
      // A worker imports the chunk by path; the bundler swaps the marker for the real one.
      const chunk = JSON.stringify(`${WORKER_CHUNK_PREFIX}${specifier}`);
      target.imports.add(QwikWord.QrlWithChunk);
      target.hoists.push(
        `const q_${qrl.name} = /*#__PURE__*/ ${QwikWord.QrlWithChunk}(${chunk}, () => import(${path}), ${name});`
      );
      return;
    }
    // No chunk name: the preloader knows bundles only, never segment paths.
    target.imports.add(QwikWord.Qrl);
    target.hoists.push(
      `const q_${qrl.name} = /*#__PURE__*/ ${QwikWord.Qrl}(() => import(${path}), ${name});`
    );
  }

  /** Dynamic attrs bind an effect against the element itself — no lookup, no marker. */
  private dynamicProp(
    prop: Extract<Prop, { k: PropKind.Dynamic }>,
    el: string,
    statements: string[],
    pass: RenderPass,
    styleScope: string | null
  ): void {
    if (prop.effect !== null) {
      const value = this.batchValue(prop.value, statements, pass, prop.effect);
      this.imports.add(QwikWord.PatchCachedAttr);
      const scope = styleScope === null ? '' : `, ${JSON.stringify(styleScope)}`;
      // What was written lives beside the batch: in the closure, or on a shared row's effect.
      const patch = (element: string, written: string) =>
        `${written} = ${QwikWord.PatchCachedAttr}(${element}, ${JSON.stringify(prop.name)}, ${value}, ${written}${scope});`;
      const written = pass.next('written');
      const declaration = `let ${written};`;
      statements.push(declaration);
      const shared = pass.batches.get(prop.effect)!.shared;
      shared?.declarations.push(declaration);
      this.batchPatch(
        prop.effect,
        patch(el, written),
        statements,
        pass,
        shared === undefined || pass.row?.root === undefined
          ? undefined
          : patch(rowPath(el, pass, prop.effect), `${shared.effect}.attr${shared.patches.length}`)
      );
      return;
    }
    const effect = pass.next(QwikGenWord.Effect);
    const scope = styleScope === null ? '' : `, ${JSON.stringify(styleScope)}`;
    switch (prop.value.v) {
      case ValueKind.Read: {
        // Signal and prop reads bind directly — no chunk involved.
        const signal = readSource(
          this.module,
          prop.value.expr,
          pass,
          statements,
          this.imports,
          null
        );
        this.imports.add(QwikWord.CreateAttrEffect);
        statements.push(
          `const ${effect} = ${QwikWord.CreateAttrEffect}(${el}, ${JSON.stringify(prop.name)}, ${signal}, ${pass.names.ctx}.scheduler${scope});`
        );
        break;
      }
      case ValueKind.Computed: {
        if (prop.value.resume.r === ResumeKind.Inline) {
          // A row constant never changes: apply it once, no effect.
          this.imports.add(QwikWord.PatchAttrValue);
          statements.push(
            `${QwikWord.PatchAttrValue}(${el}, ${JSON.stringify(prop.name)}, ${inlineValueJs(this.module, prop.value)}${scope});`
          );
          return;
        }
        if (prop.value.resume.r !== ResumeKind.Qrl) {
          throw new UnsupportedError('a non-QRL computed prop');
        }
        const use = prop.value.resume.qrl;
        const resolved = this.resolveQrlUse(use, pass.names.props);
        this.imports.add(QwikWord.CreateAttrExpressionEffect);
        statements.push(
          `const ${effect} = ${QwikWord.CreateAttrExpressionEffect}(${el}, ${JSON.stringify(prop.name)}, [${resolved.args.join(', ')}], ${this.inlineSymbol(resolved.qrl)}, ${pass.names.ctx}.scheduler${scope});`
        );
        break;
      }
      case ValueKind.Static:
      case ValueKind.Qrl:
      case ValueKind.Render:
        throw new UnsupportedError(`the dynamic prop value "${prop.value.v}"`);
      default:
        assertNever(prop.value, 'value');
    }
    statements.push(`${pass.names.ctx}.scheduler.notify(${effect});`);
  }

  /** The effect re-runs the expression chunk against the resolved target text node. */
  private textHole(
    op: Extract<LinkedOp, { op: OpKind.Hole }>,
    path: string,
    statements: string[],
    pass: RenderPass,
    nodeCount: number,
    parentPath?: string
  ): void {
    if (op.value.v === ValueKind.Computed && op.value.resume.r === ResumeKind.Inline) {
      // Lexical inline value: the text is fixed for the row's lifetime — no effect.
      this.imports.add(QwikWord.TextValue);
      const value = `${QwikWord.TextValue}(${inlineValueJs(this.module, op.value)})`;
      if (nodeCount === 1) {
        statements.push(`${path}.data = ${value};`);
      } else {
        const marker = this.bindNode(path, QwikGenWord.Marker, statements, pass);
        statements.push(
          `${marker}.replaceWith(${pass.names.ctx}.document.createTextNode(${value}));`
        );
      }
      return;
    }
    let target: string;
    if (nodeCount === 1) {
      target = this.bindNode(path, QwikGenWord.Text, statements, pass);
    } else {
      // The comment placeholder cannot carry text — swap in an empty text node.
      const marker = this.bindNode(path, QwikGenWord.Marker, statements, pass);
      target = pass.next(QwikGenWord.Text);
      statements.push(`const ${target} = ${pass.names.ctx}.document.createTextNode('');`);
      statements.push(`${marker}.replaceWith(${target});`);
    }

    this.bindTextHole(
      op,
      target,
      statements,
      pass,
      nodeCount === 1 ? path : undefined,
      nodeCount === 1 ? parentPath : undefined
    );
  }

  private bindTextHole(
    op: Extract<LinkedOp, { op: OpKind.Hole }>,
    target: string,
    statements: string[],
    pass: RenderPass,
    path?: string,
    parentPath?: string
  ): void {
    if (op.effect !== null) {
      const value = this.batchValue(op.value, statements, pass, op.effect);
      const shared = pass.batches.get(op.effect)!.shared;
      let sharedPatch: string | undefined;
      if (shared !== undefined && path !== undefined) {
        const locate = pass.next('locateTextParent');
        const index = shared.targets.length;
        const initialParent = pass.next('initialParent');
        shared.targets.push({ argument: parentPath!, parameter: initialParent });
        shared.hoists.push(
          `function ${locate}(root) { return ${rowPath(parentPath!, pass, op.effect).replaceAll(`${shared.effect}.root`, 'root')}; }`
        );
        shared.declarations.push(`const ${target} = ${path};`);
        const nextValue = pass.next('nextValue');
        const cachedValue = pass.next('cachedValue');
        const normalized = op.stringify
          ? `String(${nextValue})`
          : `typeof ${nextValue} === "number" || typeof ${nextValue} === "bigint" ? ${nextValue} : ${QwikWord.TextValue}(${nextValue})`;
        sharedPatch = `const ${nextValue} = ${value};
if (${initialParent} !== undefined && (${nextValue} === null || typeof ${nextValue} !== "object")) {
  const ${cachedValue} = ${normalized};
  ${initialParent}.textContent = ${cachedValue};
  ${shared.effect}.value${index} = ${cachedValue};
} else if (${nextValue} !== ${shared.effect}.value${index}) {
  if (${shared.effect}.text${index} !== undefined && typeof ${nextValue} === "string" && typeof ${shared.effect}.value${index} === "string") {
    ${shared.effect}.text${index}.data = ${nextValue};
    ${shared.effect}.value${index} = ${nextValue};
  } else {
    ${shared.effect}.patchText("text${index}", "value${index}", ${locate}, ${nextValue}, ${!!op.stringify}, ${initialParent});
  }
}`;
      }
      this.imports.add(QwikWord.PatchTextValue);
      this.batchPatch(
        op.effect,
        `${QwikWord.PatchTextValue}(${target}, ${value}${op.stringify ? ', true' : ''});`,
        statements,
        pass,
        sharedPatch
      );
      return;
    }
    switch (op.value.v) {
      case ValueKind.Read: {
        // Signal and prop reads bind the placeholder text node directly — no chunk involved.
        const signal = readSource(this.module, op.value.expr, pass, statements, this.imports, null);
        const effect = pass.next(QwikGenWord.Effect);
        this.imports.add(QwikWord.CreateTextNodeEffect);
        statements.push(
          `const ${effect} = ${QwikWord.CreateTextNodeEffect}(${target}, ${signal}, ${pass.names.ctx}.scheduler${op.stringify ? ', true' : ''});`
        );
        statements.push(`${pass.names.ctx}.scheduler.notify(${effect});`);
        break;
      }
      case ValueKind.Computed: {
        if (op.value.resume.r === ResumeKind.Inline) {
          // Lexical inline value: the text is fixed for the row's lifetime — no effect.
          this.imports.add(QwikWord.TextValue);
          statements.push(
            `${target}.data = ${QwikWord.TextValue}(${inlineValueJs(this.module, op.value)});`
          );
          break;
        }
        if (op.value.resume.r !== ResumeKind.Qrl) {
          throw new UnsupportedError('a non-QRL computed text hole');
        }
        const use = op.value.resume.qrl;
        const resolved = this.resolveQrlUse(use, pass.names.props);
        const effect = pass.next(QwikGenWord.Effect);
        this.imports.add(QwikWord.CreateTextExpressionEffect);
        statements.push(
          `const ${effect} = ${QwikWord.CreateTextExpressionEffect}(${target}, [${resolved.args.join(
            ', '
          )}], ${this.inlineSymbol(resolved.qrl)}, ${pass.names.ctx}.scheduler);`
        );
        statements.push(`${pass.names.ctx}.scheduler.notify(${effect});`);
        break;
      }
      case ValueKind.Static:
      case ValueKind.Qrl:
      case ValueKind.Render:
        throw new UnsupportedError('a non-computed text hole');
      default:
        assertNever(op.value, 'value');
    }
  }

  private batchValue(
    value: import('../schema').Value,
    statements: string[],
    pass: RenderPass,
    id?: number
  ): string {
    const shared = id === undefined ? undefined : pass.batches.get(id)!.shared;
    if (value.v === ValueKind.Read) {
      if (shared !== undefined) {
        shared.eligible = false;
      }
      const source = readSource(this.module, value.expr, pass, statements, this.imports, null);
      this.imports.add(QwikWord.ReadTrackedValue);
      return `${QwikWord.ReadTrackedValue}(${source})`;
    }
    if (value.v === ValueKind.Computed && value.resume.r === ResumeKind.Qrl) {
      const resolved = this.resolveQrlUse(value.resume.qrl, pass.names.props);
      if (shared !== undefined && resolved.args.some((arg) => arg !== shared.source)) {
        shared.eligible = false;
      }
      return `${this.inlineSymbol(resolved.qrl)}(${resolved.args.join(', ')})`;
    }
    throw new UnsupportedError('a non-reactive batch value');
  }

  private batchPatch(
    id: number,
    patch: string,
    statements: string[],
    pass: RenderPass,
    sharedPatch?: string
  ): void {
    const batch = pass.batches.get(id)!;
    batch.patches.push(patch);
    const shared = batch.shared;
    if (shared !== undefined) {
      if (sharedPatch === undefined) {
        shared.eligible = false;
      } else {
        shared.patches.push(sharedPatch);
      }
    }
    if (--batch.remaining !== 0) {
      return;
    }
    if (shared?.eligible && shared.targets.length > 0) {
      this.imports.add(QwikWord.TextValue);
      for (const declaration of shared.declarations) {
        const index = statements.indexOf(declaration);
        if (index !== -1) {
          statements.splice(index, 1);
        }
      }
      const updater = pass.next('updateRow');
      this.hoists.push(
        ...shared.hoists,
        `function ${updater}(${shared.effect}, ${shared.targets.map((target) => target.parameter).join(', ')}) {\nconst ${shared.source} = ${shared.effect}.source;\n${shared.patches.join('\n')}\n}`
      );
      this.imports.add(QwikWord.CreateLazyDomBatchEffect);
      statements.push(
        `${QwikWord.CreateLazyDomBatchEffect}(${pass.row!.root}, ${shared.source}, ${updater}, ${pass.names.ctx}.scheduler, ${shared.targets.map((target) => target.argument).join(', ')});`
      );
      return;
    }
    this.imports.add(QwikWord.CreateDomBatchEffect);
    statements.push(
      `${QwikWord.CreateDomBatchEffect}(() => {\n${batch.patches.join('\n')}\n}, ${pass.names.ctx}.scheduler);`
    );
  }

  private mountElementTemplate(
    ownerName: string,
    statements: string[],
    pass: RenderPass,
    namespace?: 'svg' | 'math',
    word: QwikGenWord = QwikGenWord.Element
  ): { el: string; template: string } {
    const el = pass.next(word);
    const template = `${ownerName}_${pass.next(QwikGenWord.Template)}`;
    const clone = `${template}(${pass.names.ctx}.document)`;
    if (namespace !== undefined) {
      this.imports.add(QwikWord.FirstChild);
    }
    statements.push(
      `const ${el} = ${namespace === undefined ? clone : `${QwikWord.FirstChild}(${clone})`};`
    );
    return { el, template };
  }

  private mountFragmentTemplate(
    ownerName: string,
    statements: string[],
    pass: RenderPass
  ): { el: string; template: string } {
    const fragment = pass.next(QwikGenWord.Fragment);
    const el = pass.next(QwikGenWord.Element);
    const template = `${ownerName}_${pass.next(QwikGenWord.Template)}`;
    statements.push(`const ${fragment} = ${template}(${pass.names.ctx}.document);`);
    this.imports.add(QwikWord.FirstChild);
    statements.push(`const ${el} = ${QwikWord.FirstChild}(${fragment});`);
    return { el, template };
  }

  /** After the dynamic wiring, so the template import keeps the request order. */
  /** A foreign root parses inside its namespace element and is unwrapped after cloning. */
  private hoistTemplate(
    template: string,
    html: string,
    factory: QwikWord.CreateTemplate | QwikWord.CreateElementTemplate = QwikWord.CreateTemplate,
    namespace?: 'svg' | 'math'
  ): void {
    this.imports.add(factory);
    const wrapped = namespace === undefined ? html : `<${namespace}>${html}</${namespace}>`;
    this.hoists.push(`const ${template} = ${factory}(${JSON.stringify(wrapped)});`);
  }

  /** Events wire the imported chunk fn onto the live element — they never enter the template. */
  private event(
    scopeName: string,
    handlers: Extract<Prop, { k: PropKind.Event }>['handlers'],
    el: string,
    statements: string[],
    pass: RenderPass
  ): void {
    const computed = computedEventQrl(handlers);
    if (computed !== null) {
      const { qrl, args } = this.resolveQrlUse(computed, pass.names.props);
      const after = boundHandlersJs(this.module, handlers, this.imports);
      const effect = pass.next(QwikGenWord.Effect);
      this.imports.add(QwikWord.CreateEventEffect);
      statements.push(
        `const ${effect} = ${QwikWord.CreateEventEffect}(${el}, ${JSON.stringify(scopeName)}, [${args.join(', ')}], ${this.inlineSymbol(qrl)}, ${pass.names.ctx}.scheduler${after});`,
        `${pass.names.ctx}.scheduler.run(${effect});`
      );
      return;
    }
    const uses = handlers.map((handler) => {
      if (handler.h === HandlerKind.Bind) {
        return { symbol: bindHandlerJs(this.module, handler, this.imports), args: [] };
      }
      return handler.value.v === ValueKind.Qrl
        ? this.resolveQrlUse(handler.value.use, pass.names.props)
        : { symbol: inlineValueJs(this.module, handler.value), args: [] };
    });
    // A handler loads when the event fires, as on main; only an inline `sync$` ships in place.
    const handlerOf = (use: (typeof uses)[number]) => {
      if ('symbol' in use) {
        return use.symbol;
      }
      if (use.qrl.boundary.kind === BoundaryKind.Sync) {
        return this.chunkSymbol(use.qrl);
      }
      return capturedQrlJs(this.lazyQrlReference(use.qrl), use.args);
    };
    if (uses.length === 1) {
      const row = pass.row;
      const use = handlers[0].h === HandlerKind.Value ? handlers[0].value : undefined;
      if (row !== undefined && use?.v === ValueKind.Qrl) {
        const { qrl } = this.resolveQrlUse(use.use, pass.names.props);
        if (qrl.params.event !== undefined) {
          for (const arg of use.use.args) {
            if (arg.pass === ArgPass.Binding) {
              row.outer.add(arg.binding);
            }
          }
          this.imports.add(QwikWord.CreateCapturedEvent);
          this.imports.add(QwikWord.SetEvent);
          const name = pass.next('rowEvent');
          // The row value rides as the handler's event parameter; the QRL carries the captures.
          row.handlers.push({
            name,
            value: `${QwikWord.CreateCapturedEvent}(${handlerOf(uses[0])}, null, 1)`,
          });
          statements.push(`${QwikWord.SetEvent}(${el}, ${JSON.stringify(scopeName)}, ${name});`);
          return;
        }
      }
      this.imports.add(QwikWord.SetEvent);
      statements.push(
        `${QwikWord.SetEvent}(${el}, ${JSON.stringify(scopeName)}, ${handlerOf(uses[0])});`
      );
      return;
    }
    // Each handler carries its own captures; the runtime dispatches the list in order.
    this.imports.add(QwikWord.SetEvent);
    statements.push(
      `${QwikWord.SetEvent}(${el}, ${JSON.stringify(scopeName)}, [${uses.map(handlerOf).join(', ')}]);`
    );
  }

  private chunkSymbol(qrl: LinkedQrl): string {
    if (qrl.boundary.kind === BoundaryKind.Sync) {
      return this.inlineSymbol(qrl);
    }
    if (!this.declaredSymbols.has(qrl.id)) {
      this.declaredSymbols.add(qrl.id);
      this.chunkImports.push(
        `import { ${qrl.name} } from ${JSON.stringify(chunkImportSpecifier(this.module, qrl, this.options))};`
      );
    }
    return qrl.name;
  }

  /** A pure value prints its own copy, so the render never imports its segment. */
  private inlineSymbol(qrl: LinkedQrl): string {
    if (this.declaredSymbols.has(qrl.id)) {
      return qrl.name;
    }
    this.declaredSymbols.add(qrl.id);
    const copy = this.qrlFunction(qrl);
    for (const name of copy.imports) {
      this.imports.add(name);
    }
    for (const line of copy.chunkImports) {
      if (!this.chunkImports.includes(line)) {
        this.chunkImports.push(line);
      }
    }
    for (const use of copy.uses) {
      this.lazyQrlReference(use.qrl);
    }
    for (const binding of qrl.dependencies.bindings) {
      requestBindingImport(this.module, binding, this.imports);
      this.mirroredBindings.add(binding);
    }
    this.hoists.push(...copy.hoists, `const ${qrl.name} = ${functionText(copy)};`);
    return qrl.name;
  }
}

/**
 * Template shape: events stripped; a sole hole becomes a single-space text node, a hole among
 * siblings an empty comment (adjacent text would merge with a text placeholder). Text is
 * pre-escaped HERE so the raw comment placeholder survives the fold.
 */
function templateOp(
  op: Extract<LinkedOp, { op: OpKind.Element }>,
  lazyTextEffects?: ReadonlySet<number>
): LinkedOp {
  return {
    ...op,
    // Literal innerHTML stays: the static fold prints it as the template's raw content.
    props: op.props.filter(
      (prop) =>
        prop.k === PropKind.Static ||
        (prop.k === PropKind.InnerHtml && inlineStringValue(prop.value) !== null)
    ),
    propsEffect: null,
    children: templateChildren(op.children, lazyTextEffects),
  };
}

/** Template form of a child list — holes and boundaries become locator placeholders. */
function templateChildren(
  children: readonly LinkedOp[],
  lazyTextEffects?: ReadonlySet<number>
): LinkedOp[] {
  const placeholder = children.length > 1 ? '<!>' : ' ';
  return children.map((child) => {
    switch (child.op) {
      case OpKind.Hole:
        return {
          op: OpKind.Static as const,
          html:
            children.length === 1 && child.effect !== null && lazyTextEffects?.has(child.effect)
              ? ''
              : placeholder,
        };
      case OpKind.Element:
        return templateOp(child, lazyTextEffects);
      case OpKind.Static:
        return child;
      case OpKind.Branch:
      case OpKind.Each:
      case OpKind.Content:
      case OpKind.Catch:
      case OpKind.Pending:
        // A dynamic range's start/end comment pair.
        return { op: OpKind.Static as const, html: '<!><!>' };
      case OpKind.Slot:
      case OpKind.Component:
        return { op: OpKind.Static as const, html: '<!>' };
      default:
        return assertNever(child, 'op');
    }
  });
}

function templateNodeCount(op: LinkedOp): number {
  switch (op.op) {
    case OpKind.Branch:
    case OpKind.Each:
    case OpKind.Content:
    case OpKind.Catch:
    case OpKind.Pending:
      return 2;
    case OpKind.Static:
    case OpKind.Element:
    case OpKind.Hole:
    case OpKind.Component:
    case OpKind.Slot:
      return 1;
    default:
      return assertNever(op, 'op');
  }
}

/**
 * Shortest navigation to the template child at `index` of `nodeCount` nodes; ties prefer the front
 * walk — the only shape the legacy oracle emits.
 */
export function childPathExpression(
  el: string,
  index: number,
  nodeCount: number,
  imports: Set<string>
): string {
  const stepsFromBack = nodeCount - 1 - index;
  if (stepsFromBack < index) {
    imports.add(QwikWord.LastChild);
    return siblingWalk(
      `${QwikWord.LastChild}(${el})`,
      QwikWord.PreviousSibling,
      stepsFromBack,
      imports
    );
  }
  imports.add(QwikWord.FirstChild);
  return siblingWalk(`${QwikWord.FirstChild}(${el})`, QwikWord.NextSibling, index, imports);
}

/** Built with `repeat` so the long walk is a shallow string, not one nested concat per step. */
function siblingWalk(start: string, step: QwikWord, steps: number, imports: Set<string>): string {
  if (steps === 0) {
    return start;
  }
  imports.add(step);
  return `${step}(`.repeat(steps) + start + ')'.repeat(steps);
}

function hasFixedRowLayout(op: LinkedOp): boolean {
  if (op.op === OpKind.Element) {
    return (
      op.propsEffect === null &&
      !op.props.some((prop) => prop.k === PropKind.Spread || prop.k === PropKind.InnerHtml) &&
      op.children.every(hasFixedRowLayout)
    );
  }
  return op.op === OpKind.Hole || op.op === OpKind.Static;
}

function rowPath(path: string, pass: RenderPass, id: number): string {
  const row = pass.row!;
  for (const [name, expression] of [...row.paths].reverse()) {
    path = path.replaceAll(new RegExp(`\\b${name}\\b`, 'g'), expression);
  }
  const effect = pass.batches.get(id)!.shared?.effect;
  return path.replaceAll(new RegExp(`\\b${row.root}\\b`, 'g'), `${effect}.root`);
}

/** Rows, pending content and a catch fallback land between the comments as the range mounts. */
function fillsRangeOnMount(op: LinkedOp): boolean {
  return op.op === OpKind.Each || op.op === OpKind.Pending || op.op === OpKind.Catch;
}
