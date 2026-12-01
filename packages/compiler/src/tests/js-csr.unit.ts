import { describe, expect, test } from 'vitest';
import { runInNewContext } from 'node:vm';
import { analyseModule } from '../analyse/analyse-module';
import { parseModule } from '../analyse/ast/parse';
import { childPathExpression, generateJsCsr } from '../generate/js-csr';
import { linkPlans } from '../link/link-plans';
import { transformModules } from '../transform-modules';
import {
  BuildMode,
  Environment,
  EntryKind,
  LinkResultKind,
  OpKind,
  ProgramBodyKind,
} from '../schema';
import { renderCode } from './fixtures';

describe('childPathExpression', () => {
  function path(index: number, nodeCount: number): { code: string; imports: string[] } {
    const imports = new Set<string>();
    const code = childPathExpression('el0', index, nodeCount, imports);
    return { code, imports: [...imports] };
  }

  test('index 0 is a bare first-child lookup', () => {
    expect(path(0, 1)).toEqual({ code: '_first(el0)', imports: ['_first'] });
  });

  test('a front-walk tie prefers the front (the only shape the oracle emits)', () => {
    expect(path(1, 3).code).toBe('_next(_first(el0))');
  });

  test('a strictly shorter back walk uses last/prev', () => {
    expect(path(3, 4)).toEqual({ code: '_last(el0)', imports: ['_last'] });
    expect(path(2, 4).code).toBe('_prev(_last(el0))');
    expect(path(2, 5).code).toBe('_next(_next(_first(el0)))');
    expect(path(3, 5).code).toBe('_prev(_last(el0))');
    expect(path(4, 6).code).toBe('_prev(_last(el0))');
  });
});

test('emits mixed multi-root programs as an array', async () => {
  const path = 'src/component.tsx';
  const analysed = await analyseModule({ path, code: 'export default () => <p />;' }, {});
  const linked = linkPlans(
    [analysed],
    [{ kind: EntryKind.Module, module: path }],
    {
      environment: Environment.Browser,
      mode: BuildMode.Prod,
      strip: { exports: [], ctxName: [], regCtxName: [] },
    },
    { edges: {} },
    false
  );
  if (linked.kind === LinkResultKind.Failed) {
    throw new Error('expected the fixture to link');
  }
  linked.plan.modules[0].programs[0].body = {
    kind: ProgramBodyKind.Ops,
    ops: [
      { op: OpKind.Static, html: 'before' },
      {
        op: OpKind.Element,
        tag: 'span',
        void: false,
        styleScopedId: null,
        props: [],
        propsEffect: null,
        children: [],
      },
    ],
  };

  const output = await generateJsCsr(linked.plan, {});
  expect(renderCode(output)).toContain('createTemplate("before<span></span>")');
  expect(renderCode(output)).toContain('return [...fragment0.childNodes];');
});

test('collection setup restores outer captures before evaluating local consts', async () => {
  const output = await transformModules({
    srcDir: 'src',
    isServer: false,
    transpileTs: true,
    input: [
      {
        path: 'src/component.tsx',
        code: `import { useSignal } from '@qwik.dev/core';
export default () => {
  const suffix = useSignal('!');
  const items = useSignal(['title']);
  return <ul>{items.value.map((item) => {
    const title = item + suffix.value;
    return <li>{title + title}</li>;
  })}</ul>;
};`,
      },
    ],
  });
  const row = output.modules.find((module) => module.segment?.ctxName === 'for:render')!;
  expect(row.code).toContain('const [suffix] = _capturesObj._;');
  expect(row.code.indexOf('const [suffix]')).toBeLessThan(row.code.indexOf('const title'));
  expect(renderCode(output)).toContain(`_withCaptures(${row.segment!.name}, [suffix])`);

  const declaration = parseModule(row.path, row.code).program.body.find(
    (statement) => statement.type === 'ExportNamedDeclaration'
  )?.declaration;
  if (declaration?.type !== 'VariableDeclaration') {
    throw new Error('expected a row function');
  }
  const renderer = declaration.declarations[0].init!;
  const text = output.modules.find((module) => module.segment?.ctxName === 'text')!;
  let reads = 0;
  const effects: (() => string)[] = [];
  const dependencies = {
    _capturesObj: {
      _: [
        {
          get value() {
            reads++;
            return '!';
          },
        },
      ],
    },
    [`${row.segment!.name}_tmpl0`]: () => ({}),
    _first: () => ({}),
    createTextExpressionEffect: (
      _target: unknown,
      captures: string[],
      render: (...args: string[]) => string
    ) => {
      const effect = () => render(...captures);
      effects.push(effect);
      return effect;
    },
    [text.segment!.name]: (title: string) => title + title,
  };
  const render = runInNewContext(`(${row.code.slice(renderer.start, renderer.end)})`, dependencies);
  const ctx = {
    document: {},
    scheduler: { notify() {} },
  };
  expect(reads).toBe(0);
  expect(render(ctx, 'Title')).toEqual({});
  expect(reads).toBe(1);
  expect(effects).toHaveLength(1);
  expect(effects[0]()).toBe('Title!Title!');
  expect(effects[0]()).toBe('Title!Title!');
  expect(reads).toBe(1);
  render(ctx, 'Next');
  expect(reads).toBe(2);
  expect(effects[1]()).toBe('Next!Next!');
});

describe('value builders in the client render', () => {
  async function clientModules(code: string, extra: { path: string; code: string }[] = []) {
    const output = await transformModules({
      srcDir: 'src',
      isServer: false,
      transpileTs: true,
      input: [{ path: 'src/component.tsx', code }, ...extra],
    });
    return output.modules;
  }

  type ClientModule = Awaited<ReturnType<typeof clientModules>>[number];

  function segmentOf(modules: ClientModule[], ctxName: string): ClientModule {
    const segment = modules.find((module) => module.segment?.ctxName === ctxName);
    if (segment === undefined) {
      throw new Error(`expected a "${ctxName}" segment`);
    }
    return segment;
  }

  function renderOf(modules: ClientModule[]): string {
    return segmentOf(modules, 'component$').code;
  }

  function segmentImport(segment: ClientModule): string {
    return `from "./${segment.path.slice(segment.path.lastIndexOf('/') + 1, -3)}"`;
  }

  /** The text of the function a segment file exports. */
  function exportedFunction(segment: ClientModule): string {
    const declaration = parseModule(segment.path, segment.code).program.body.find(
      (statement) => statement.type === 'ExportNamedDeclaration'
    )?.declaration;
    if (declaration?.type !== 'VariableDeclaration') {
      throw new Error('expected an exported const');
    }
    const init = declaration.declarations[0].init!;
    return segment.code.slice(init.start, init.end);
  }

  const counter = `import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const count = useSignal(0);
  return (
    <button onClick$={() => count.value++}>
      <p>{count.value + 1}</p>
    </button>
  );
});
`;

  test('prints a text builder inline: <p>{count.value + 1}</p> has no text segment import', async () => {
    const modules = await clientModules(counter);
    const text = segmentOf(modules, 'text');
    const render = renderOf(modules);
    expect(render).not.toContain(segmentImport(text));
    expect(render).toContain(`const ${text.segment!.name} = `);
  });

  test('prints an attribute builder inline: data-done={out.value ? "" : undefined} has no segment import', async () => {
    const modules = await clientModules(`import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const out = useSignal(false);
  return (
    <div data-done={out.value ? '' : undefined} onClick$={() => (out.value = true)}>
      done
    </div>
  );
});
`);
    const attribute = segmentOf(modules, 'data-done');
    const render = renderOf(modules);
    expect(render).not.toContain(segmentImport(attribute));
    expect(render).toContain(`const ${attribute.segment!.name} = `);
  });

  test('prints a computed event builder inline: onClick$={props.primary ? props.onSave$ : props.onCancel$}', async () => {
    const modules = await clientModules(`import { component$, type QRL } from '@qwik.dev/core';

export default component$(
  (props: { primary: boolean; onSave$: QRL<() => void>; onCancel$: QRL<() => void> }) => {
    return <button onClick$={props.primary ? props.onSave$ : props.onCancel$}>go</button>;
  }
);
`);
    const event = segmentOf(modules, 'onClick$');
    const render = renderOf(modules);
    expect(render).not.toContain(segmentImport(event));
    expect(render).toContain(`const ${event.segment!.name} = `);
  });

  test('prints a branch condition inline: {open.value && <Modal />} has no branch condition import', async () => {
    const modules = await clientModules(`import { component$, useSignal } from '@qwik.dev/core';

const Modal = component$(() => <dialog open>modal</dialog>);

export default component$(() => {
  const open = useSignal(false);
  return (
    <div>
      <button onClick$={() => (open.value = !open.value)}>toggle</button>
      {open.value && <Modal />}
    </div>
  );
});
`);
    const condition = segmentOf(modules, 'branch:condition');
    const render = modules.find(
      (module) =>
        module.segment?.ctxName === 'component$' && module.code.includes(condition.segment!.name)
    )!.code;
    expect(render).not.toContain(segmentImport(condition));
    expect(render).toContain(`const ${condition.segment!.name} = `);
  });

  test('prints a row key inline: a keyed list has no row key import', async () => {
    const modules = await clientModules(`import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const items = useSignal([{ id: 1, label: 'one' }]);
  return (
    <ul>
      {items.value.map((item) => (
        <li key={item.id}>{item.label}</li>
      ))}
    </ul>
  );
});
`);
    const key = segmentOf(modules, 'for:key');
    const render = renderOf(modules);
    expect(render).not.toContain(segmentImport(key));
    expect(render).toContain(`const ${key.segment!.name} = `);
  });

  test("moves the builder's import into the render chunk: {formatLabel(result.value)} imports './shared/label' there", async () => {
    const modules = await clientModules(
      `import { component$, useSignal } from '@qwik.dev/core';
import { formatLabel } from './shared/label';

export default component$(() => {
  const result = useSignal('ok');
  return <p onClick$={() => (result.value += '!')}>{formatLabel(result.value)}</p>;
});
`,
      [
        {
          path: 'src/shared/label.ts',
          code: `export const formatLabel = (value: string) => \`[\${value}]\`;\n`,
        },
      ]
    );
    const text = segmentOf(modules, 'text');
    const render = renderOf(modules);
    expect(render).not.toContain(segmentImport(text));
    expect(render).toContain('import { formatLabel } from "./shared/label";');
    expect(render).toContain(`const ${text.segment!.name} = `);
  });

  test('keeps a nested handler lazy: a spread with onClick$ declares its handler with qrl(() => import(…))', async () => {
    const modules = await clientModules(`import { component$, useSignal } from '@qwik.dev/core';

export default component$((props: Record<string, unknown>) => {
  const count = useSignal(0);
  return (
    <button {...props} onClick$={() => count.value++}>
      {count.value}
    </button>
  );
});
`);
    const handler = segmentOf(modules, 'onClick$');
    const render = renderOf(modules);
    expect(render).not.toContain(`import { ${handler.segment!.name} }`);
    expect(render).toMatch(
      new RegExp(
        `const q_${handler.segment!.name} = /\\*#__PURE__\\*/ qrl\\(\\(\\) => import\\("\\./[^"]+_${handler.segment!.name}"\\)`
      )
    );
  });

  test('prints the same function as the segment file: the inline text equals the segment export for {count.value + 1}', async () => {
    const modules = await clientModules(counter);
    const text = segmentOf(modules, 'text');
    expect(renderOf(modules)).toContain(`const ${text.segment!.name} = ${exportedFunction(text)};`);
  });

  test('still emits the segment file: <p>{count.value + 1}</p> outputs the text segment', async () => {
    const modules = await clientModules(counter);
    const text = segmentOf(modules, 'text');
    expect(text.path).toMatch(/_text_[\w]+\.js$/);
    expect(text.code).toContain(`export const ${text.segment!.name} = `);
  });

  const propTextHole = `import { component$ } from '@qwik.dev/core';

export default component$((props: any) => {
  return <p>{props.input.value}</p>;
});
`;

  test('prints a content hole inline: <p>{input.value}</p> with input a prop declares no lazy qrl for it', async () => {
    const modules = await clientModules(propTextHole);
    const hole = segmentOf(modules, 'text');
    const render = renderOf(modules);
    expect(render).not.toContain(`q_${hole.segment!.name}`);
    expect(render).toContain(`const ${hole.segment!.name} = ${exportedFunction(hole)};`);
  });

  test("still emits the content hole's segment file: <p>{input.value}</p> with input a prop outputs the segment", async () => {
    const modules = await clientModules(propTextHole);
    const hole = segmentOf(modules, 'text');
    expect(hole.code).toContain(`export const ${hole.segment!.name} = `);
  });

  test('keeps a content hole that renders lazy: {props.node ?? <b>x</b>} is still a qrl(() => import(…))', async () => {
    const modules = await clientModules(`import { component$ } from '@qwik.dev/core';

export default component$((props: any) => {
  return <p>{props.node ?? <b>x</b>}</p>;
});
`);
    const hole = segmentOf(modules, 'content');
    expect(renderOf(modules)).toContain(
      `const q_${hole.segment!.name} = /*#__PURE__*/ qrl(() => import(`
    );
  });

  test('keeps a segment that renders imported: a row render stays a static import', async () => {
    const modules = await clientModules(`import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const items = useSignal([{ id: 1, label: 'one' }]);
  return (
    <ul>
      {items.value.map((item) => (
        <li key={item.id}>{item.label}</li>
      ))}
    </ul>
  );
});
`);
    const row = segmentOf(modules, 'for:render');
    expect(renderOf(modules)).toContain(`import { ${row.segment!.name} } ${segmentImport(row)};`);
  });
});
