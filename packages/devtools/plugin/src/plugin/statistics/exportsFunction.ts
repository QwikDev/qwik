import { readFile } from 'node:fs/promises';
import { parseSync, type Program } from 'oxc-parser';
import { traverseProgram } from '../../parse/traverse';

/**
 * QRLs can export values too. Only forward functions proved by a local declaration. Never execute
 * the target module or chase a chain of re-exports to classify it.
 */
export async function exportsFunction(id: string, name: string): Promise<boolean> {
  if (!/\.[cm]?[jt]sx?$/.test(id)) {
    return false;
  }
  const { program, errors, module } = parseSync(id, await readFile(id, 'utf8'));
  if (errors.length) {
    return false;
  }
  const entry = module.staticExports
    .flatMap((item) => item.entries)
    .find(
      (item) =>
        !item.moduleRequest &&
        !item.isType &&
        (item.exportName.kind === 'Default' ? 'default' : item.exportName.name) === name
    );
  if (!entry) {
    return false;
  }
  const local = entry.localName.name;
  return program.body.some((node) => {
    if (node.type === 'ExportDefaultDeclaration' && name === 'default') {
      const declaration = node.declaration;
      if (declaration.type === 'FunctionDeclaration') {
        const name = declaration.id?.name;
        return !!declaration.body && (!name || !hasPossibleWrite(program, name));
      }
      return (
        declaration.type === 'ArrowFunctionExpression' || declaration.type === 'FunctionExpression'
      );
    }
    const declaration = node.type === 'ExportNamedDeclaration' ? node.declaration : node;
    if (declaration?.type === 'FunctionDeclaration') {
      return (
        !!local &&
        declaration.id?.name === local &&
        !!declaration.body &&
        !hasPossibleWrite(program, local)
      );
    }
    return (
      declaration?.type === 'VariableDeclaration' &&
      declaration.kind === 'const' &&
      declaration.declarations.some(
        ({ id, init }) =>
          id.type === 'Identifier' &&
          id.name === local &&
          (init?.type === 'FunctionExpression' || init?.type === 'ArrowFunctionExpression')
      )
    );
  });
}

// Named function exports are live bindings, not necessarily callable throughout their lifetime.
function hasPossibleWrite(program: Program, name: string): boolean {
  let mutable = false;
  const checkTarget = (target: unknown, stop: () => void) => {
    traverseProgram(target, {
      Identifier({ node, stop: stopTarget }) {
        if (node.name === name) {
          mutable = true;
          stopTarget();
          stop();
        }
      },
    });
  };
  traverseProgram(program, {
    AssignmentExpression({ node, stop }) {
      checkTarget(node.left, stop);
    },
    UpdateExpression({ node, stop }) {
      checkTarget(node.argument, stop);
    },
    ForInStatement({ node, stop }) {
      if (node.left.type !== 'VariableDeclaration') {
        checkTarget(node.left, stop);
      }
    },
    ForOfStatement({ node, stop }) {
      if (node.left.type !== 'VariableDeclaration') {
        checkTarget(node.left, stop);
      }
    },
    CallExpression({ node, stop }) {
      if (node.callee.type === 'Identifier' && node.callee.name === 'eval') {
        mutable = true;
        stop();
      }
    },
  });
  return mutable;
}
