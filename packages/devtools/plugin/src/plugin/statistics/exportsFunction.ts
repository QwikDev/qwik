import { readFile } from 'node:fs/promises';
import { parseSync } from 'oxc-parser';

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
      const type = node.declaration.type;
      return (
        type === 'FunctionDeclaration' ||
        type === 'ArrowFunctionExpression' ||
        type === 'FunctionExpression'
      );
    }
    const declaration = node.type === 'ExportNamedDeclaration' ? node.declaration : node;
    if (declaration?.type === 'FunctionDeclaration') {
      return declaration.id?.name === local && !!declaration.body;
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
