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

function parseUnwrapped(code: string, helper: string) {
  const program = parseProgram(code);
  if (!code.includes(helper)) {
    return program;
  }
  let used = false;
  traverseProgram(program, {
    Identifier(path) {
      if (path.node.name === helper) {
        used = true;
        path.stop();
      }
    },
  });
  return used ? undefined : program;
}

export function wrapQrlSegment(
  code: string,
  file: string,
  symbol: string,
  context: string,
  version: number
): string {
  const edits: SourceEdit[] = [];
  try {
    traverseProgram(parseUnwrapped(code, '__qwik_wrap__'), {
      ExportNamedDeclaration(path) {
        const declaration = (path.node as ExportNamedDeclarationNode).declaration;
        if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') {
          return;
        }
        for (const { id, init } of declaration.declarations ?? []) {
          if (!init || getIdentifierName(id) !== symbol || init.type === 'Literal') {
            continue;
          }
          const args = [symbol, file, context, version].map((value) => JSON.stringify(value));
          if (version) {
            args.push('import.meta.url');
          }
          edits.push(
            { kind: 'insert', pos: init.start, text: '__qwik_wrap__(' },
            { kind: 'insert', pos: init.end, text: ', ' + args.join(', ') + ')' }
          );
          path.stop();
          return;
        }
      },
    });
  } catch {
    return code;
  }
  if (!edits.length) {
    return code;
  }
  const helper = `import { __qwik_wrap__ } from ${JSON.stringify(PERF_VIRTUAL_ID)};`;
  return helper + applySourceEdits(code, edits);
}

/** Wraps render functions that SSR builds hoist into the module, as `q_X.s(X_component_hash)`. */
export function wrapHoistedComponentSegments(
  code: string,
  id: string,
  version = 0
): { code: string; changed: boolean } {
  if (!code.includes('_component_') || !code.includes('.s(')) {
    return { code, changed: false };
  }

  const edits: SourceEdit[] = [];
  try {
    traverseProgram(parseUnwrapped(code, '__qwik_wrap_render__'), {
      CallExpression(path) {
        const node = path.node as CallExpressionNode;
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
        if (!segmentName || !qrlName || !isQwikLazyComponentExportName(segmentName)) {
          return;
        }

        edits.push({
          kind: 'replace',
          start: segment.start,
          end: segment.end,
          text: `__qwik_wrap_render__(${segmentName}, ${JSON.stringify(segmentName)}, ${qrlName}, ${JSON.stringify(id)}, ${version})`,
        });
      },
    });
  } catch (_) {
    return { code, changed: false };
  }

  if (edits.length === 0) {
    return { code, changed: false };
  }

  log('wrap hoisted _component_ segments %O', { id, count: edits.length });
  // Kept on line 1 so user line numbers stay put.
  const importWrapper = `import { __qwik_wrap_render__ } from ${JSON.stringify(PERF_VIRTUAL_ID)};`;
  return { code: importWrapper + applySourceEdits(code, edits), changed: true };
}

function isQwikLazyComponentExportName(name: string): boolean {
  return /^\w+_component_\w+$/.test(name);
}

function getIdentifierName(node: unknown): string | undefined {
  if (!node || typeof node !== 'object') {
    return undefined;
  }
  const record = node as { type?: string; name?: string };
  return record.type === 'Identifier' ? record.name : undefined;
}

interface CallExpressionNode {
  type: 'CallExpression';
  callee?: { type?: string; object?: unknown; property?: unknown };
  arguments?: { start: number; end: number }[];
}

interface ExportNamedDeclarationNode {
  type: 'ExportNamedDeclaration';
  start: number;
  declaration?: VariableDeclarationNode;
}

interface VariableDeclarationNode {
  type: 'VariableDeclaration';
  kind?: string;
  declarations?: VariableDeclaratorNode[];
}

interface VariableDeclaratorNode {
  id?: unknown;
  init?: {
    type?: string;
    start: number;
    end: number;
  };
}
