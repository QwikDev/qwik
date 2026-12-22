import { describe, it, expect } from 'vitest';
import { parseSync } from 'oxc-parser';
import { applySegmentDCE } from '../../../src/optimizer/transform/dead-code.js';

function braceCounts(code: string): [number, number] {
  return [(code.match(/\{/g) || []).length, (code.match(/\}/g) || []).length];
}

describe('applySegmentDCE', () => {
  it('folds a constant-true branch, dropping the dead path', () => {
    const out = applySegmentDCE('if (true) {\n  live();\n} else {\n  dead();\n}');
    expect(out).toContain('live()');
    expect(out).not.toContain('dead()');
  });

  it('keeps the else clause when its body has a comment with an apostrophe', () => {
    const code = [
      'if (false) {',
      '  dead();',
      '} else {',
      "  // Don't await — goto re-runs this",
      '  live();',
      '}',
      'after();',
    ].join('\n');

    const out = applySegmentDCE(code);

    const [open, close] = braceCounts(out);
    expect(open, `unbalanced braces in:\n${out}`).toBe(close);
    expect(parseSync('s.js', out).errors, `parse errors in:\n${out}`).toEqual([]);
    expect(out).toContain('live()');
    expect(out).not.toContain('dead()');
    expect(out).toContain('after()');
  });

  it('never drops an if while leaving its else dangling, even when unparseable', () => {
    const code = ['if (false) {', '  dead();', '} else {', '  broken( // {', '}'].join('\n');

    const out = applySegmentDCE(code);

    expect(out.replace(/\}\s*else/g, 'X')).not.toMatch(/(^|[^}])\s*else\b/m);
  });

  it('folds a constant ternary whose kept branch contains further folds', () => {
    const code = [
      'const a = true ? make((x) => {',
      '  const late = true && x.streaming;',
      '  return late ? 1 : 2;',
      '}) : null;',
      'const b = false ? null : { late: !false && flag };',
    ].join('\n');

    const out = applySegmentDCE(code);

    expect(parseSync('s.js', out).errors, `parse errors in:\n${out}`).toEqual([]);
    expect(out).toContain('const a = make((x) => {');
    expect(out).toContain('const late = x.streaming;');
    expect(out).not.toContain(': null');
    expect(out).toContain('const b = ({ late: flag });');
  });

  it('parenthesizes a kept branch that only starts with a brace after nested folds', () => {
    const code = ['true ? true && { m: 1 } : 2;', 'false ? 1 : false || function f() {};'].join(
      '\n'
    );

    const out = applySegmentDCE(code);

    expect(parseSync('s.js', out).errors, `parse errors in:\n${out}`).toEqual([]);
    expect(out).toContain('({ m: 1 });');
    expect(out).toContain('(function f() {});');
  });

  it('does not fold boolean literals used as comparison operands', () => {
    const code = [
      'const a = x !== false && y;',
      'const b = x === false || y;',
      'const c = x !== true && y;',
      'const s = "p0.fallback!==false&&(p2.value)?1:2";',
    ].join('\n');

    const out = applySegmentDCE(code);

    expect(out).toContain('x !== false && y');
    expect(out).toContain('x === false || y');
    expect(out).toContain('x !== true && y');
    expect(out).toContain('"p0.fallback!==false&&(p2.value)?1:2"');
  });

  it('folds a nested fold inside a folded branch without corrupting braces', () => {
    const code = [
      'export const s_x = () => {',
      '  if (false) {',
      '    dead();',
      '  } else {',
      '    if (true) {',
      '      live1();',
      '    }',
      '    live2();',
      '  }',
      '};',
    ].join('\n');

    const out = applySegmentDCE(code);

    const [open, close] = braceCounts(out);
    expect(open, `unbalanced braces in:\n${out}`).toBe(close);
    expect(parseSync('s.js', out).errors, `parse errors in:\n${out}`).toEqual([]);
    expect(out).toContain('live1()');
    expect(out).toContain('live2()');
    expect(out).not.toContain('dead()');
  });

  it('keeps `return` apart from what a fold leaves behind', () => {
    const returned = (code: string) => {
      const out = applySegmentDCE(`function f(a, b) {${code}}`);
      const fn = parseSync('a.js', out).program.body[0] as any;
      const arg = fn.body.body[0].argument;
      return out.slice(arg.start, arg.end);
    };
    expect(returned('return!true')).toBe('false');
    expect(returned('return!true&&a')).toBe('false');
    expect(returned('return!false&&a')).toBe('a');
    expect(returned('return(false)||a')).toBe('a');
    expect(returned('return(true)?a:b')).toBe('a');
  });
});

describe('else-if chains with folded conditions', () => {
  const parses = (code: string) => parseSync('t.js', code, { lang: 'js' }).errors.length === 0;

  it('removes a dead `else if (false)` clause entirely', () => {
    const code = 'if (a) {\n  one();\n} else if (false) {\n  dead();\n}\nafter();';
    const out = applySegmentDCE(code);
    expect(parses(out), out).toBe(true);
    expect(out).not.toContain('dead()');
    expect(out).toContain('one()');
    expect(out).toContain('after()');
    // No dangling `else` left to swallow the next statement.
    expect(out, out).not.toMatch(/\belse\b(?!\s+if\b|\s*\{)/);
  });

  it('removes a dead `else if (false)` clause at the end of a block', () => {
    const code =
      'function f() {\n  if (a) {\n    one();\n  } else if (false) {\n    dead();\n  }\n}';
    const out = applySegmentDCE(code);
    expect(parses(out), out).toBe(true);
    expect(out).not.toContain('dead()');
    expect(out, out).not.toMatch(/\belse\b(?!\s+if\b|\s*\{)/);
  });

  it('converts `else if (true)` into a plain else', () => {
    const code = 'if (a) {\n  one();\n} else if (true) {\n  live();\n}\nafter();';
    const out = applySegmentDCE(code);
    expect(parses(out), out).toBe(true);
    expect(out).toContain('live()');
    expect(out, out).not.toMatch(/\belse\b(?!\s+if\b|\s*\{)/);
  });

  it('reattaches a trailing else when removing `else if (false)`', () => {
    const code =
      'if (a) {\n  one();\n} else if (false) {\n  dead();\n} else {\n  live();\n}\nafter();';
    const out = applySegmentDCE(code);
    expect(parses(out), out).toBe(true);
    expect(out).not.toContain('dead()');
    expect(out).toContain('live()');
    expect(out, out).not.toMatch(/\belse\b(?!\s+if\b|\s*\{)/);
  });

  it('does not break an `if (bool)` followed by `else if`', () => {
    const code = 'if (false) {\n  dead();\n} else if (b) {\n  live();\n}\nafter();';
    const out = applySegmentDCE(code);
    expect(parses(out), out).toBe(true);
    expect(out).toContain('live()');
  });
});

describe('template literals are data', () => {
  it('never collapses blank lines inside a template literal', () => {
    const code = [
      'const styles = `',
      '.a { color: red }',
      '',
      '',
      '.b { color: blue }',
      '`;',
      'if (true) { init(); }',
    ].join('\n');
    const out = applySegmentDCE(code);
    expect(out).toContain('.a { color: red }\n\n\n.b { color: blue }');
    expect(out).toContain('init()');
  });
});
