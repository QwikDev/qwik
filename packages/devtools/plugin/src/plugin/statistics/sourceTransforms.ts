import { QRL_COMPONENT_MARKER } from '@qwik.dev/devtools/kit';
import type { Program, CallExpression } from 'oxc-parser';
import { getVariableIdentifierName as getIdentifierName } from '../../parse/helpers';
import { applySourceEdits } from '../../parse/sourceEdits';
import type { SourceEdit } from '../../parse/types';
import { parseProgram, traverseProgram } from '../../parse/traverse';
import { isVirtualModuleRequest, normalizeVirtualModuleId } from '../../virtualmodules/ids';
import { PERF_VIRTUAL_ID, log } from './constants';

const EXCLUDED_STATISTICS_SOURCE_PATHS = [
  '/node_modules/',
  '/packages/devtools/ui/src/',
  '/packages/devtools/ui/lib/',
  '/packages/qwik/dist/',
  '/packages/qwik-router/lib/',
];

export function shouldTransformStatisticsSource(id: string): boolean {
  const normalizedId = normalizeVirtualModuleId(id).replace(/\\/g, '/');
  return !EXCLUDED_STATISTICS_SOURCE_PATHS.some((excludedPath) =>
    normalizedId.includes(excludedPath)
  );
}

export function isPerfVirtualModuleId(id: string): boolean {
  return isVirtualModuleRequest(id, PERF_VIRTUAL_ID);
}

// A generated alias can coexist with application bindings, including those in nested scopes.
// Only an import of the virtual runtime itself identifies an already instrumented module.
function parseSegment(code: string) {
  const program = parseProgram(code) as Program;
  if (
    program.body.some(
      (node) => node.type === 'ImportDeclaration' && node.source.value === PERF_VIRTUAL_ID
    )
  ) {
    return;
  }
  const names = new Set<string>();
  if (code.includes('__qwik_') || code.includes('\\u')) {
    traverseProgram(program, {
      Identifier({ node }) {
        names.add(node.name);
      },
    });
  }
  const unique = (base: string) => {
    let name = base;
    while (names.has(name)) {
      name += '_';
    }
    return name;
  };
  const helper = (name: string) => {
    const local = unique(name);
    const specifier = name === local ? name : name + ' as ' + local;
    return { local, prefix: `import { ${specifier} } from ${JSON.stringify(PERF_VIRTUAL_ID)};` };
  };
  return { program, unique, helper };
}

type SegmentOutput = string | { unavailable: string };

export function wrapQrlSegment(
  code: string,
  file: string,
  symbol: string,
  context: string,
  version: number,
  isCallable?: (source: string, imported: string) => Promise<boolean>
): SegmentOutput | Promise<SegmentOutput> {
  try {
    const parsed = parseSegment(code);
    if (!parsed) {
      return code;
    }
    const args = [symbol, file, context, version].map((value) => JSON.stringify(value));
    if (version) {
      args.push('import.meta.url');
    }
    const metadata = args.join(', ');
    const unavailable = () => {
      if (!version) {
        return code;
      }
      // Record the module version without reading a live export.
      const { prefix, local } = parsed.helper('__qwik_wrap__');
      return { unavailable: prefix + `${local}(void 0, ${metadata});` + code };
    };
    for (const node of parsed.program.body) {
      if (node.type !== 'ExportNamedDeclaration') {
        continue;
      }
      const declaration = node.declaration;
      if (declaration?.type === 'VariableDeclaration' && declaration.kind === 'const') {
        for (const { id, init } of declaration.declarations) {
          if (!init || getIdentifierName(id) !== symbol) {
            continue;
          }
          if (
            [
              'ObjectExpression',
              'ArrayExpression',
              'Literal',
              'TemplateLiteral',
              'NewExpression',
            ].includes(init.type)
          ) {
            return unavailable();
          }
          const { prefix, local } = parsed.helper('__qwik_wrap__');
          return (
            prefix +
            applySourceEdits(code, [
              { kind: 'insert', pos: init.start, text: local + '(' },
              { kind: 'insert', pos: init.end, text: ', ' + metadata + ')' },
            ])
          );
        }
      }
      // The optimizer emits one direct named or default re-export for an imported QRL.
      if (!isCallable || !node.source || node.attributes.length || node.specifiers.length !== 1) {
        continue;
      }
      const [specifier] = node.specifiers;
      const original = getIdentifierName(specifier.local);
      if (!original || getIdentifierName(specifier.exported) !== symbol) {
        continue;
      }
      const source = node.source.value;
      return isCallable(source, original).then((callable) => {
        if (!callable) {
          return unavailable();
        }
        const { prefix, local } = parsed.helper('__qwik_wrap_import__');
        const binding = parsed.unique('__qwik_binding__');
        const timed = parsed.unique('__qwik_timed__');
        // Defer access until invocation: reading the import here can break a module cycle.
        const text =
          `import { ${original} as ${binding} } from ${JSON.stringify(source)};` +
          `const ${timed} = ${local}(() => ${binding}, ${metadata});` +
          `export { ${timed} as ${symbol} };`;
        return (
          prefix +
          applySourceEdits(code, [{ kind: 'replace', start: node.start, end: node.end, text }])
        );
      });
    }
  } catch {
    // Malformed or unsupported syntax must never prevent Vite from serving a module.
  }
  return code;
}

/** Wraps render functions that SSR builds hoist into the module, as `q_X.s(X_component_hash)`. */
export function wrapHoistedComponentSegments(
  code: string,
  id: string,
  version = 0
): { code: string; changed: boolean } {
  if (!code.includes(QRL_COMPONENT_MARKER) || !code.includes('.s(')) {
    return { code, changed: false };
  }

  const edits: SourceEdit[] = [];
  let helper;
  try {
    const parsed = parseSegment(code);
    if (!parsed) {
      return { code, changed: false };
    }
    helper = parsed.helper('__qwik_wrap_render__');
    const { local } = helper;
    traverseProgram(parsed.program, {
      CallExpression(path) {
        const node = path.node as CallExpression;
        if (
          node.callee?.type !== 'MemberExpression' ||
          getIdentifierName(node.callee.property) !== 's' ||
          node.arguments?.length !== 1
        ) {
          return;
        }
        const [segment] = node.arguments;
        const segmentName = getIdentifierName(segment);
        const qrlName = getIdentifierName(node.callee.object);
        if (!segmentName || !qrlName || !componentSymbol.test(segmentName)) {
          return;
        }

        edits.push({
          kind: 'replace',
          start: segment.start,
          end: segment.end,
          text: `${local}(${segmentName}, ${JSON.stringify(segmentName)}, ${qrlName}, ${JSON.stringify(id)}, ${version})`,
        });
      },
    });
  } catch (_) {
    return { code, changed: false };
  }

  if (edits.length === 0) {
    return { code, changed: false };
  }

  log('wrap hoisted render segments %O', { id, count: edits.length });
  // Kept on line 1 so user line numbers stay put.
  return { code: helper.prefix + applySourceEdits(code, edits), changed: true };
}

const componentSymbol = new RegExp(String.raw`^\w+${QRL_COMPONENT_MARKER}\w+$`);
