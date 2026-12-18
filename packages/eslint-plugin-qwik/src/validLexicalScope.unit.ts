import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { getElementTypeOfArrayType } from './validLexicalScope';

function typesOf(source: string) {
  const fileName = '/test.ts';
  const host = ts.createCompilerHost({ strict: true });
  const getSourceFile = host.getSourceFile;
  host.getSourceFile = (name, lang, ...rest) =>
    name === fileName
      ? ts.createSourceFile(name, source, lang)
      : getSourceFile.call(host, name, lang, ...rest);
  const program = ts.createProgram([fileName], { strict: true }, host);
  const checker = program.getTypeChecker();
  const types: Record<string, ts.Type> = {};
  program.getSourceFile(fileName)!.forEachChild((node) => {
    if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations) {
        types[decl.name.getText()] = checker.getTypeAtLocation(decl.name);
      }
    }
  });
  return { checker, types };
}

describe('getElementTypeOfArrayType', () => {
  it('only uses public TypeChecker APIs (native typescript-eslint backends)', () => {
    const { checker, types } = typesOf(`
      declare const arr: string[];
      declare const ro: readonly number[];
      declare const obj: { a: string };
    `);
    // The native backends (e.g. tsgo) don't implement internal checker methods.
    const publicChecker = Object.create(checker, {
      getElementTypeOfArrayType: { value: undefined },
    }) as ts.TypeChecker;

    expect(checker.typeToString(getElementTypeOfArrayType(types.arr, publicChecker)!)).toBe(
      'string'
    );
    expect(checker.typeToString(getElementTypeOfArrayType(types.ro, publicChecker)!)).toBe(
      'number'
    );
    expect(getElementTypeOfArrayType(types.obj, publicChecker)).toBeUndefined();
  });
});
