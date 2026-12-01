/** Golden snapshots: component setup, hooks and `$` boundaries. */
import { describe, expect, test } from 'vitest';
import { testInput, testInputs } from './snapshot-runner';
import { renderCode, qrlChunks } from './fixtures';
import { transformModules } from '../transform-modules';

describe.each(['ssr', 'csr'] as const)('%s', (mode) => {
  test('should give a worker$ chunk the path a worker imports', async () => {
    const output = await testInput(mode, 'worker-qrl', {
      code: `import { component$, useSignal } from '@qwik.dev/core';
import { worker$ } from '@qwik.dev/core/worker';
const double = worker$((value: number) => value * 2);
export const App = component$(() => {
  const count = useSignal(1);
  return <button onClick$={async () => (count.value = await double(count.value))}>{count.value}</button>;
});
`,
    });
    const code = output.modules.map((module) => module.code).join('\n');
    if (mode === 'csr') {
      expect(code).toMatch(
        /_qrlWithChunk\("__QWIK_WORKER_QRL__:\.\/component\.tsx_\w+", \(\) => import\(/
      );
      expect(code).toMatch(/= \/\*#__PURE__\*\/ qrl\(\(\) => import\("\.\/component\.tsx_\w+click/);
    }
  });

  test('should group smart segments by their top-level declaration', async () => {
    const output = await testInput(
      mode,
      'entry-smart',
      {
        path: 'src/routes/page.tsx',
        code: `import { $, component$, event$, useSignal, useTask$ } from '@qwik.dev/core';
function useCustomHook(value) {
  useTask$(() => console.log('hook', value));
}
export const App = component$(() => {
  const count = useSignal(0);
  useCustomHook(count.value);
  const read = $(() => console.log(count.value));
  const log = event$(() => console.log('log'));
  read();
  return <button onClick$={() => count.value++} data-log={log}>{count.value}</button>;
});
export default component$(() => <App />);
`,
      },
      { entryStrategy: { type: 'smart' } }
    );
    const entries = Object.fromEntries(
      output.modules.flatMap((module) =>
        module.segment ? [[module.segment.ctxName, module.segment.entry]] : []
      )
    );
    expect(entries['useTask$']).toBe('routes/page.tsx_entry_useCustomHook');
    expect(entries['$']).toBe('routes/page.tsx_entry_App');
    expect(entries['onClick$']).toBe('routes/page.tsx_entry_App');
    expect(entries['event$']).toBe('routes/page.tsx_entry_App');
    const components = output.modules.filter((module) => module.segment?.ctxName === 'component$');
    expect(components.map((module) => module.segment!.entry).sort()).toEqual([
      'routes/page.tsx_render_App',
      'routes/page.tsx_render_page',
    ]);
  });

  describe('smart entries', () => {
    /** The entry of the one segment with this ctxName. */
    const smartEntry = async (code: string, ctxName: string, path = 'src/routes/page.tsx') => {
      const output = await transformModules({
        srcDir: 'src',
        transpileTs: true,
        transpileJsx: true,
        isServer: mode === 'ssr',
        entryStrategy: { type: 'smart' },
        input: [{ path, code }],
      });
      expect(output.diagnostics).toEqual([]);
      const segments = output.modules.flatMap((module) =>
        module.segment?.ctxName === ctxName ? [module.segment] : []
      );
      expect(segments).toHaveLength(1);
      return segments[0].entry;
    };

    test('puts a component in the render group', async () => {
      const entry = await smartEntry(
        `import { component$ } from '@qwik.dev/core';
export const App = component$(() => {
  return <p>hello</p>;
});
`,
        'component$'
      );
      expect(entry).toBe('routes/page.tsx_render_App');
    });

    test('groups a handler with its component', async () => {
      const entry = await smartEntry(
        `import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const count = useSignal(0);
  return <button onClick$={() => count.value++}>{count.value}</button>;
});
`,
        'onClick$'
      );
      expect(entry).toBe('routes/page.tsx_entry_App');
    });

    test('groups an event$ with its component', async () => {
      const entry = await smartEntry(
        `import { component$, event$ } from '@qwik.dev/core';
export const App = component$(() => {
  const log = event$(() => console.log('log'));
  return <button data-log={log}>log</button>;
});
`,
        'event$'
      );
      expect(entry).toBe('routes/page.tsx_entry_App');
    });

    test("groups a hook's segments by the hook", async () => {
      const entry = await smartEntry(
        `import { component$, useSignal, useTask$ } from '@qwik.dev/core';
function useCustomHook(value) {
  useTask$(() => console.log('hook', value));
}
export const App = component$(() => {
  const count = useSignal(0);
  useCustomHook(count.value);
  return <p>{count.value}</p>;
});
`,
        'useTask$'
      );
      expect(entry).toBe('routes/page.tsx_entry_useCustomHook');
    });

    test('groups a binding builder with the handlers', async () => {
      const entry = await smartEntry(
        `import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const count = useSignal(0);
  return <button onClick$={() => count.value++}>{count.value + 1}</button>;
});
`,
        'text'
      );
      expect(entry).toBe('routes/page.tsx_entry_App');
    });

    test('groups a branch condition with the handlers', async () => {
      const entry = await smartEntry(
        `import { component$, useSignal } from '@qwik.dev/core';
import { Modal } from './modal';
export const App = component$(() => {
  const open = useSignal(false);
  return <div>{open.value && <Modal />}</div>;
});
`,
        'branch:condition'
      );
      expect(entry).toBe('routes/page.tsx_entry_App');
    });

    test('puts a branch arm in the render group', async () => {
      const entry = await smartEntry(
        `import { component$, useSignal } from '@qwik.dev/core';
import { Modal } from './modal';
export const App = component$(() => {
  const open = useSignal(false);
  return <div>{open.value && <Modal />}</div>;
});
`,
        'branch:then'
      );
      expect(entry).toBe('routes/page.tsx_render_App');
    });

    test('puts a row render in the render group', async () => {
      const entry = await smartEntry(
        `import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const items = useSignal(['a', 'b']);
  return (
    <ul>
      {items.value.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
});
`,
        'for:render'
      );
      expect(entry).toBe('routes/page.tsx_render_App');
    });

    test('puts Pending content in the render group', async () => {
      const entry = await smartEntry(
        `import { component$, Pending } from '@qwik.dev/core';
import { Slow } from './slow';
export const App = component$(() => {
  return (
    <Pending fallback$={() => <p>loading</p>}>
      <Slow />
    </Pending>
  );
});
`,
        'suspense:content'
      );
      expect(entry).toBe('routes/page.tsx_render_App');
    });

    test('groups JSX inside a $() with that $', async () => {
      const entry = await smartEntry(
        `import { $, component$ } from '@qwik.dev/core';
export const App = component$(() => {
  const Read = $(() => <span>hi</span>);
  return <button onClick$={Read}>read</button>;
});
`,
        'jsx'
      );
      expect(entry).toBe('routes/page.tsx_entry_App');
    });

    test('puts setup JSX in the render group', async () => {
      const entry = await smartEntry(
        `import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const count = useSignal(0);
  const header = <h1>{count.value}</h1>;
  return <div>{header}</div>;
});
`,
        'jsx'
      );
      expect(entry).toBe('routes/page.tsx_render_App');
    });

    test('groups a branch arm inside a $() with that $', async () => {
      const entry = await smartEntry(
        `import { $, component$, useSignal } from '@qwik.dev/core';
import { Modal } from './modal';
export const App = component$(() => {
  const open = useSignal(false);
  const Read = $(() => <span>{open.value && <Modal />}</span>);
  return <button onClick$={Read}>read</button>;
});
`,
        'branch:then'
      );
      expect(entry).toBe('routes/page.tsx_entry_App');
    });

    test('gives a lifted function that render and interaction code use its own chunk', async () => {
      const entry = await smartEntry(
        `import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const count = useSignal(0);
  function label(n: number) {
    return 'n=' + n + count.value;
  }
  return <button onClick$={() => count.value++}>{label(1)}</button>;
});
`,
        'label'
      );
      expect(entry).toBeNull();
    });

    test('groups a lifted function only a handler calls with the handlers', async () => {
      const entry = await smartEntry(
        `import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const count = useSignal(0);
  function label(n: number) {
    return 'n=' + n + count.value;
  }
  return <button onClick$={() => console.log(label(1))}>log</button>;
});
`,
        'label'
      );
      expect(entry).toBe('routes/page.tsx_entry_App');
    });

    test('groups a lifted function passed as a handler with the handlers', async () => {
      const entry = await smartEntry(
        `import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const count = useSignal(0);
  function inc() {
    count.value++;
  }
  return <button onClick$={inc}>{count.value}</button>;
});
`,
        'inc'
      );
      expect(entry).toBe('routes/page.tsx_entry_App');
    });

    test('puts a lifted function only render code calls in the render group', async () => {
      const entry = await smartEntry(
        `import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const count = useSignal(0);
  function label() {
    return <b>{count.value}</b>;
  }
  return <div>{label()}</div>;
});
`,
        'label'
      );
      expect(entry).toBe('routes/page.tsx_render_App');
    });

    test('groups a content hole with the handlers', async () => {
      const entry = await smartEntry(
        `import { component$ } from '@qwik.dev/core';
export const Child = component$((props: any) => {
  return <p>{props.input.value}</p>;
});
`,
        'text'
      );
      expect(entry).toBe('routes/page.tsx_entry_Child');
    });

    test('groups a link-made content hole with its component', async () => {
      const entry = await smartEntry(
        `import { component$ } from '@qwik.dev/core';
export const Child = component$((props: any) => {
  return <p>{props.input}</p>;
});
`,
        'content'
      );
      expect(entry).toBe('routes/page.tsx_entry_Child');
    });

    test('keeps a content hole that renders with the render', async () => {
      const entry = await smartEntry(
        `import { component$ } from '@qwik.dev/core';
export const Child = component$((props: any) => {
  return <p>{props.node ?? <b>x</b>}</p>;
});
`,
        'content'
      );
      expect(entry).toBe('routes/page.tsx_render_Child');
    });

    test('keeps route syntax in the entry name of a root named after the route parameter', async () => {
      const entry = await smartEntry(
        `import { component$ } from '@qwik.dev/core';
export const id = component$(() => {
  return <p>id</p>;
});
`,
        'component$',
        'src/routes/[id].tsx'
      );
      expect(entry).toBe('routes/[id].tsx_render_[id]');
    });

    test('leaves a segment outside any declaration ungrouped', async () => {
      const entry = await smartEntry(
        `import { $ } from '@qwik.dev/core';
import { register } from './registry';
register($(() => console.log('registered')));
`,
        '$'
      );
      expect(entry).toBeNull();
    });
  });

  test('should share module bindings with QRL chunks', async () => {
    const output = await testInput(mode, 'qrl-module-bindings', {
      code: `import { useSignal, useComputed$, useTask$ } from '@qwik.dev/core';
const prefix = 'Saved';
const settings = { suffix: '!' };
function format(value) { return prefix + ': ' + value; }
export default () => {
  const count = useSignal(2);
  const title = useComputed$(() => format(count.value));
  useTask$(() => console.log(settings.suffix, title.value));
  return <button onClick$={() => console.log(format(count.value), settings)}>{title.value}</button>;
};`,
    });
    expect(output.diagnostics).toEqual([]);
  });

  test('should write a module binding from the chunk that mutates it', async () => {
    const output = await testInput(mode, 'qrl-module-binding-write', {
      code: `import { useSignal } from '@qwik.dev/core';
let runCount = 0;
const settings = { suffix: '!' };
export default () => {
  const count = useSignal(0);
  return (
    <button onClick$={() => { count.value = ++runCount; settings.suffix = '?'; }}>
      {count.value}
    </button>
  );
};`,
    });
    expect(output.diagnostics).toEqual([]);
  });

  test('should name a $ passed to a Qrl twin after the $ callee', async () => {
    const output = await testInput(mode, 'qrl-twin-callee', {
      path: 'src/plugin@session.ts',
      code: `import { $ } from '@qwik.dev/core';
import { routeLoaderQrl } from '@qwik.dev/router';
export const useSession = routeLoaderQrl($(({ sharedMap }) => sharedMap.get('session')));
export const useNested = routeLoaderQrl(wrap($(() => 1)));
export const bare = $(() => 2);`,
    });
    expect(output.diagnostics).toEqual([]);
    const ctxNames = output.modules.flatMap((module) => module.segment?.ctxName ?? []);
    // only the direct argument of `fooQrl(...)` is the twin spelling of `foo$(...)`
    expect(ctxNames).toEqual(['routeLoader$', '$', '$']);
  });

  test('should keep a generator head on a QRL callback', async () => {
    const output = await testInput(mode, 'qrl-generator', {
      code: `import { $, useSignal } from '@qwik.dev/core';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
export const stream = $(async function* () {
  for (let i = 0; i < 3; i++) { await delay(10); yield i; }
});
export default () => {
  const step = useSignal(1);
  const counted = $(function* count() { yield step.value; });
  return <button onClick$={() => counted}>{step.value}</button>;
};`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    // the copied body still says `yield`, so the rebuilt head must still say `function*`
    expect(code).toMatch(/= async function\*\s*\(\)/);
    // with captures the wrapper stays plain and only applies the authored generator
    expect(code).toMatch(/= function\s*\(\)[^]*?\(function\* count\(\)/);
  });

  test('should import module references in event computed and task chunks', async () => {
    const output = await testInput(mode, 'qrl-imports', {
      code: `import { useSignal, useComputed$, useTask$ } from '@qwik.dev/core';
import { calculate, save } from './pricing';
export default () => {
  const count = useSignal(2);
  const total: { value: number } = useComputed$(() => calculate(count.value));
  useTask$(() => save(total.value));
  return <button onClick$={() => save(count.value)}>{total.value}</button>;
};`,
    });
    expect(output.diagnostics).toEqual([]);
  });

  test('should extract a core hook callback returned from a custom hook', async () => {
    await testInput(mode, 'hook-return-marker', {
      path: 'src/use-counter.ts',
      code: `import { useComputed$, useSignal } from '@qwik.dev/core';
export function useCounter() {
  const count = useSignal(0);
  return useComputed$(() => count.value * 2);
}`,
    });
  });

  test('should capture enclosing callback locals in nested QRLs', async () => {
    const output = await testInput(mode, 'nested-qrl-captures', {
      code: `import { component$, $, useSignal, useTask$ } from '@qwik.dev/core';
import { log } from './log';
export const useCounter = (step) => {
  const c = useSignal(0);
  useTask$(({ track }) => {
    const v = track(() => c.value);
    const report = $(() => log(v + step));
    return report();
  });
  return c;
};
export default component$(() => {
  const c = useCounter(2);
  return (
    <button onClick$={() => { const n = c.value; const later = $(() => log(n)); later(); }}>
      {c.value}
    </button>
  );
});
`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    // The hook body and every nested marker are extracted; nothing stays authored.
    expect(code).not.toContain('useTask$(');
    expect(code).not.toContain('$(()');
    // A nested QRL captures the enclosing callback's locals and parameters.
    expect(code).toContain('.w([v, step])');
    expect(code).toContain('.w([n])');
    // A replaced marker callee is no longer a read, so no chunk imports `$`.
    expect(code).not.toMatch(/import \{[^}]*\s\$[,\s][^}]*\} from "@qwik.dev\/core"/);
  });

  test('should keep a destructured hook result live through a generated binding', async () => {
    const output = await testInput(mode, 'setup-live-destructured-hook-result', {
      code: `import { useLocation } from './location';
export default () => {
  const { url, params } = useLocation();
  return (
    <h1 onClick$={() => console.log(params.id)}>
      {params.category} at {url.pathname}
    </h1>
  );
};
`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    // the result binds whole; every member read goes through it, in render and in the handler
    expect(code).toContain('const _location = useLocation();');
    expect(code).not.toContain('const { url, params }');
    expect(code).toContain('_location.params.category');
    expect(code).toContain('_location.url.pathname');
    expect(code).toContain('_location.params.id');
  });

  test('should keep a destructured const holding a hook result live through that const', async () => {
    const output = await testInput(mode, 'setup-live-destructured-hook-const', {
      code: `import { useLocation } from './location';
export default () => {
  const location = useLocation();
  const { url, params } = location;
  return (
    <h1 onClick$={() => console.log(params.id)}>
      {params.category} at {url.pathname}
    </h1>
  );
};
`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    expect(code).not.toContain('_destructured');
    expect(code).not.toContain('const { url, params }');
    expect(code).toContain('location.params.category');
    expect(code).toContain('location.url.pathname');
    expect(code).toContain('location.params.id');
  });

  test('should snapshot a destructured plain call result or local', async () => {
    const output = await testInput(mode, 'setup-snapshot-destructured-call', {
      code: `const shared = { a: 1 };
function getShared() { return shared; }
function makeThing() { return { a: 1, big: () => 2 }; }
export default () => {
  const { a } = getShared();
  shared.a = 2;
  const { a: picked, big } = makeThing();
  const obj = { b: 1 };
  const { b } = obj;
  return (
    <div onClick$={() => console.log(picked)}>
      {a} {b} {big()}
    </div>
  );
};
`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    expect(code).not.toContain('_destructured');
    expect(code).toContain('const { a } = getShared();');
    expect(code).toContain('const { a: picked, big } = makeThing();');
    expect(code).toContain('const { b } = obj;');
    const handler = qrlChunks(output).find((module) => module.segment!.ctxName === 'onClick$')!;
    expect(handler.segment!.captureNames).toEqual(['picked']);
  });

  test('should keep setup aliases of props, stores and signals live', async () => {
    const output = await testInput(mode, 'setup-live-aliases', {
      code: `import { useSignal, useStore } from '@qwik.dev/core';
import { Child } from './child';
export default (props: { label: string; title: string; as: string }) => {
  const label = props.label;
  const { title } = props;
  const count = useSignal(0);
  const n = count.value;
  const store = useStore({ item: { label: 'first' }, nested: { flip: false } });
  const { item } = store;
  const { flip = false } = store.nested;
  const Tag = props.as;
  return (
    <Tag onClick$={() => (store.item = { label: n + label })}>
      {label}{title}{n}{item.label}{flip ? 'y' : 'n'}
      <Child state={store} />
    </Tag>
  );
};
`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    // No snapshot constants: every alias reads its source, in render and inside the handler.
    for (const snapshot of [
      'const label',
      'const { title }',
      'const n =',
      'const { item }',
      'const { flip',
      'const Tag',
    ]) {
      expect(code).not.toContain(snapshot);
    }
    for (const read of [
      'propSource(props, "label")',
      'propSource(props, "title")',
      'count.value',
      'store.item.label',
      'store.nested.flip',
    ]) {
      expect(code).toContain(read);
    }
    expect(code).toContain('count.value + props.label');
    // A store passed as-is is not wrapped in a prop QRL.
    expect(code).toContain('"state": store }');
  });

  test('should pass context through nested component scopes', async () => {
    const output = await testInput(mode, 'setup-context', {
      code: `import { createContextId, useSignal, useContextProvider as provide, useContext as read } from '@qwik.dev/core';
const Counter = createContextId('counter');
export const Child = () => {
  const count: { value: number } = read(Counter);
  return <button onClick$={() => count.value++}>{count.value}</button>;
};
export const Nested = () => {
  const count = useSignal(10);
  provide(Counter, count);
  return <Child />;
};
export default () => {
  const count = useSignal(1);
  provide(Counter, count);
  return <main><Child /><Nested /><Child /></main>;
};
`,
    });
    expect(output.diagnostics).toEqual([]);
    // Resumed children find their provider through the serialized scope marker.
    const code = output.modules.map((module) => module.code).join('\n');
    const providers = code.match(/optionalContextScopeRef\(\)/g)?.length ?? 0;
    expect(providers).toBe(mode === 'ssr' ? 2 : 0);
    expect(code.includes("'<!c='")).toBe(mode === 'ssr');
  });

  test('should compile store setup through a plain hook call', async () => {
    const output = await testInput(mode, 'setup-store', {
      code: `import { useStore as store } from '@qwik.dev/core';
export default (props: { initial: number }) => {
  const state = store(() => ({ count: props.initial }), { deep: false });
  return <button onClick$={() => state.count++}>{state.count}</button>;
};
`,
    });
    expect(output.diagnostics).toEqual([]);
  });

  test('should capture only the store branch a const alias names', async () => {
    const output = await testInput(mode, 'setup-store-branch-alias', {
      code: `import { useStore } from '@qwik.dev/core';
export default () => {
  const store = useStore({ counter: { count: 1, steps: [1] }, largeData: { data: 'LARGE' } });
  const whole = store;
  const counter = whole.counter;
  const steps = counter.steps;
  return (
    <button onClick$={() => { counter.count++; steps.push(counter.count); store.largeData.data = ''; }}>
      {counter.count}
    </button>
  );
};
`,
    });
    expect(output.diagnostics).toEqual([]);
    const event = output.modules.find((module) => module.segment?.ctxName === 'onClick$');
    expect(event?.segment?.captureNames).toEqual(['counter', 'store']);
    const text = output.modules.find((module) => module.segment?.ctxName === 'text');
    expect(text?.segment?.captureNames).toEqual(['counter']);
  });

  test.each([
    ['the branch is reassigned', `<i onClick$={() => (store.branch = { count: 2 })} />`],
    ['the branch is deleted', `<i onClick$={() => delete store.branch} />`],
    ['a key is computed', `<i onClick$={() => (store[props.key] = { count: 2 })} />`],
    ['the store is passed on', `<Child state={store} />`],
    ['the store is an argument', `<i onClick$={() => console.log(store)} />`],
    ['a store method is called', `<i onClick$={() => store.reset()} />`],
    [
      'another alias of the store writes it',
      `<i onClick$={() => (whole.branch = { count: 2 })} />`,
    ],
  ])('should keep a store branch alias live when %s', async (_, use) => {
    const output = await transformModules({
      srcDir: 'src',
      isServer: mode === 'ssr',
      input: [
        {
          path: 'src/component.tsx',
          code: `import { useStore } from '@qwik.dev/core';
import { Child } from './child';
export default (props) => {
  const store = useStore({ branch: { count: 1 }, reset() {} });
  const whole = store;
  const branch = store.branch;
  return <p onClick$={() => branch.count++}>{use}{whole.branch.count}</p>;
};`.replace('{use}', use),
        },
      ],
    });
    expect(output.diagnostics).toEqual([]);
    const events = output.modules.filter((module) => module.segment?.ctxName === 'onClick$');
    expect(events.map((module) => module.segment!.captureNames)).not.toContainEqual(['branch']);
  });

  test.each([
    ['a primitive member', `useStore({ branch: 1 })`],
    ['an initializer the compiler cannot read', `useStore(props.initial)`],
    ['a shallow store', `useStore({ branch: { count: 1 } }, { deep: false })`],
    [
      'a spread that may replace the branch',
      `useStore({ branch: { count: 1 }, ...props.initial })`,
    ],
  ])('should keep a store alias live for %s', async (_, store) => {
    const output = await transformModules({
      srcDir: 'src',
      isServer: mode === 'ssr',
      input: [
        {
          path: 'src/component.tsx',
          code: `import { useStore } from '@qwik.dev/core';
export default (props) => {
  const store = ${store};
  const branch = store.branch;
  return <p onClick$={() => console.log(branch)}>{String(branch)}</p>;
};`,
        },
      ],
    });
    expect(output.diagnostics).toEqual([]);
    const event = output.modules.find((module) => module.segment?.ctxName === 'onClick$');
    expect(event?.segment?.captureNames).toEqual(['store']);
  });

  test('should restore await context across hook, explicit and event QRLs', async () => {
    await testInput(mode, 'qrl-await', {
      code: `import { $, useSignal, useTask$ } from '@qwik.dev/core';
export default (props) => {
  const count = useSignal(1);
  const run = $(async function run(value = props.initial) {
    await Promise.resolve(value);
    return count.value;
  });
  useTask$(async () => {
    await (await Promise.resolve(props.initial));
    const nested = async () => { await Promise.resolve(); };
    await nested();
    console.log(count.value);
  });
  return <button onClick$={async () => {
    try { await Promise.reject(props.initial); }
    catch { console.log(count.value); }
    await run();
  }}>run</button>;
};
`,
    });
  });

  test('should reuse one setup QRL across hooks and events', async () => {
    const output = await testInput(mode, 'setup-hook-qrl', {
      code: `import { $, useSignal, useTask$, useComputed$ } from '@qwik.dev/core';
import { useCustom$ as custom } from './hooks';
export default (props) => {
  const count = useSignal(1);
  const read = $(() => count.value);
  useTask$((read));
  custom(read, props.options);
  const total: { value: number } = useComputed$(read);
  return <button onClick$={read}>{total.value}</button>;
};
`,
    });
    expect(
      qrlChunks(output).filter((module) => module.segment!.ctxName !== 'content')
    ).toHaveLength(1);
    expect(output.modules.filter((module) => module.segment?.ctxName === 'content')).toHaveLength(
      0
    );
  });

  test('should compile generic setup hooks by their imported binding', async () => {
    await testInput(mode, 'setup-custom-hook', {
      code: `import { useSignal } from '@qwik.dev/core';
import { useCustom$ as custom } from './hooks';
export default (props: { title: string; options: object; args: unknown[] }) => {
  const count = useSignal(1);
  const { label }: { label: string } = custom(() => count.value, props.options);
  custom(() => props.title, ...props.args);
  return <span>{label}</span>;
};
`,
    });
  });

  test('should hand visible tasks to the runtime trigger', async () => {
    const output = await testInput(mode, 'setup-visible-task', {
      code: `import { useVisibleTask$, useSignal } from '@qwik.dev/core';
export default () => {
  const status = useSignal('waiting');
  useVisibleTask$(() => { status.value = 'visible'; });
  useVisibleTask$(({ cleanup }) => { cleanup(() => console.log(status.value)); }, { strategy: 'document-ready' });
  useVisibleTask$(() => console.log(status.value), { strategy: 'document-idle' });
  return <output>{status.value}</output>;
};
`,
    });
    const code = output.modules.map((module) => module.code).join('\n');
    // The runtime registers the trigger on both targets, with the task as a lazy QRL.
    expect(code).not.toContain('useVisibleTask$(');
    expect(code.match(/useVisibleTaskQrl\(/g)).toHaveLength(3);
  });

  test('should rewrite $ hooks to their Qrl twins', async () => {
    const output = await testInput(mode, 'setup-marker-hooks', {
      code: `import { $, implicit$FirstArg, useComputed$, useSignal, useTask$ } from '@qwik.dev/core';
import { useCustom$ } from './hooks';
export const useLocalQrl = (qrl) => qrl;
export const useLocal = (fn) => fn;
export const useLocal$ = implicit$FirstArg(useLocalQrl);
export default () => {
  const count = useSignal(1);
  const read = $(() => count.value);
  useTask$(read);
  const total = useComputed$(() => count.value * 2, { initial: 0 });
  useCustom$(() => count.value);
  useLocal$(() => count.value);
  return <span>{total.value}</span>;
};
`,
    });
    const code = output.modules.map((module) => module.code).join('\n');
    expect(code).toContain('useTaskQrl(read)');
    expect(code).toContain('import { useCustomQrl } from "./hooks";');
    expect(code).toContain('useComputedQrl(');
    expect(code).toContain('useCustomQrl(');
    expect(code).toContain('useLocalQrl(');
    expect(code).not.toContain('useCustom$(');
    expect(code).not.toContain('useLocal$(');
  });

  test('should compile global and scoped styles without QRLs', async () => {
    const output = await testInput(mode, 'setup-styles', {
      code: `import { useSignal, useStyles$, useStylesScoped$ } from '@qwik.dev/core';
const STYLE = \`.container { color: red; }\`;
export const Child = () => {
  useStylesScoped$(STYLE);
  return <div class="container">child</div>;
};
export default () => {
  useStyles$('.global { color: blue; }');
  const scope = useStylesScoped$(\`.local { color: green; }\`);
  const active = useSignal(false);
  return (
    <section class={scope}>
      <span>plain</span>
      <button class={{ active: active.value }} onClick$={() => (active.value = true)}>go</button>
      {active.value ? <b class="on">on</b> : null}
      <Child />
    </section>
  );
};
`,
    });
    const code = output.modules.map((module) => module.code).join('\n');
    // Every element of a scoped component carries the scope; dynamic classes get it from the effect.
    expect(code).toMatch(/<span class=\\?"\u26a1\ufe0f[a-z0-9]+-\d\\?">plain<\/span>/);
    expect(code).toMatch(/<b class=\\?"\u26a1\ufe0f[a-z0-9]+-\d on\\?">on<\/b>/);
    expect(code).toMatch(/<div class=\\?"\u26a1\ufe0f[a-z0-9]+-\d container\\?">child<\/div>/);
    expect(code).toMatch(
      mode === 'ssr'
        ? /\], q_component_class_segment_\d+_[a-z0-9]+, undefined, "\u26a1\ufe0f[a-z0-9]+-\d"\)/
        : /ctx\.scheduler, "\u26a1\ufe0f[a-z0-9]+-\d"\);/
    );
    expect(code).toMatch(/useStyles\(".global \{ color: blue; \}", "[a-z0-9]+-\d"\);/);
    expect(code).toMatch(/useStylesScoped\(STYLE, "[a-z0-9]+-\d", true\);/);
    expect(code).toMatch(
      /const scope = useStylesScoped\(".local \{ color: green; \}", "[a-z0-9]+-\d", true\);/
    );
    expect(code).not.toContain('useStyles$(');
  });

  test('should compile serializer arguments as factories', async () => {
    const output = await testInput(mode, 'setup-serializer', {
      code: `import { useSerializer$, useSignal } from '@qwik.dev/core';
export default () => {
  const start = useSignal(5);
  const count = useSerializer$({
    deserialize: (value: number) => ({ n: value }),
    serialize: (value: { n: number }) => value.n,
    initial: start.value,
  });
  const date = useSerializer$(() => ({ deserialize: (value: string) => new Date(value), serialize: (date: Date) => date.toISOString() }));
  return <span>{count.value.n}{date.value.getFullYear()}</span>;
};
`,
    });
    const code = output.modules.map((module) => module.code).join('\n');
    expect(code.match(/useSerializerQrl\(/g)).toHaveLength(2);
    expect(code).not.toContain('useSerializer$(');
  });

  test('should wait for initial tasks before rendering', async () => {
    const output = await testInput(mode, 'setup-task-wait', {
      code: `import { useTask$, useSignal } from '@qwik.dev/core';
export const Child = () => <b>child</b>;
export default () => {
  const ready = useSignal('pending');
  useTask$(async () => {
    await Promise.resolve();
    ready.value = 'done';
  });
  return <section><span>{ready.value}</span><Child /></section>;
};
`,
    });
    const code = output.modules.map((module) => module.code).join('\n');
    expect(code).toContain(
      mode === 'ssr'
        ? 'maybeThen(ctx.scheduler.flush(), () => invoke(invokeCtx0, () => {'
        : 'maybeThen(invokeCtx0.pendingSetup, () => invoke(invokeCtx0, () => {'
    );
    if (mode === 'csr') {
      expect(code).toContain('useTaskQrl(q_component_useTaskqrl_segment_0_');
    }
  });

  test('should wait on a setup promise before rendering', async () => {
    const output = await testInput(mode, 'setup-wait-on', {
      code: `import { useStore } from '@qwik.dev/core';
import { _waitOn } from '@qwik.dev/core/internal';
export const Child = (props) => <b>{props.state.ready ? 'ready' : 'waiting'}</b>;
export default () => {
  const state = useStore({ ready: false });
  _waitOn(Promise.resolve().then(() => { state.ready = true; }));
  return <section><Child state={state} /></section>;
};
`,
    });
    const code = output.modules.map((module) => module.code).join('\n');
    expect(code).toContain(
      mode === 'ssr'
        ? 'maybeThen(ctx.scheduler.flush(), () => invoke(invokeCtx0, () => {'
        : 'maybeThen(invokeCtx0.pendingSetup, () => invoke(invokeCtx0, () => {'
    );
  });

  test('should call the core hook when another module exports the same name', async () => {
    const output = await testInput(mode, 'setup-hook-name-from-other-module', {
      code: `import { useComputed$, useSignal } from '@qwik.dev/core';
import { useComputed as createComputed } from './reactive';
export const createDouble = (count) => createComputed(() => count.value * 2);
export default () => {
  const count = useSignal(1);
  const double = useComputed$(() => count.value * 2);
  return <b>{double.value}</b>;
};
`,
    });
    const code = output.modules.map((module) => module.code).join('\n');
    expect(code).toMatch(/import \{[^}]*\buseComputed(Qrl)?\b[^}]*\} from "@qwik\.dev\/core"/);
  });

  test('should compile local implicit hooks and task setup', async () => {
    await testInput(mode, 'setup-task-hook', {
      code: `import { implicit$FirstArg, useTaskQrl, useTask$ as task, useSignal } from '@qwik.dev/core';
const useCustom$ = implicit$FirstArg(useTaskQrl);
export default () => {
  const count = useSignal(1);
  useCustom$(({ cleanup }) => {
    const value = count.value;
    console.log(value);
    cleanup(() => console.log('cleanup', value));
  });
  task(() => console.log(count.value), { deferUpdates: true });
  return <span>{count.value}</span>;
};
`,
    });
  });

  test('should compile an async computed setup signal', async () => {
    const output = await testInput(mode, 'setup-computed-async', {
      code: `import { useSignal, useComputed$ } from '@qwik.dev/core';
export default () => {
  const count = useSignal(1);
  const doubled = useComputed$(async () => {
    await Promise.resolve();
    return count.value * 2;
  });
  return <span>{doubled.value}</span>;
};
`,
    });
    expect(output.diagnostics).toEqual([]);
  });

  test('should forward computed options for inline and existing QRLs', async () => {
    const output = await testInput(mode, 'setup-computed-options', {
      code: `import { $, useComputed$ as computed } from '@qwik.dev/core';
export default (props: { initial: number }) => {
  const initial = props.initial;
  const options = { initial, timeout: 1000 };
  const read = $(async () => 42);
  const first = computed(async () => 42, { ...options, initial: () => initial });
  const second: { value: number } = computed(read, ...[options]);
  return <span>{first.value}:{second.value}</span>;
};
`,
    });
    expect(output.diagnostics).toEqual([]);
    expect(
      qrlChunks(output).filter((module) => module.segment!.ctxName !== 'content')
    ).toHaveLength(2);
    expect(output.modules.filter((module) => module.segment?.ctxName === 'content')).toHaveLength(
      0
    );
  });

  test('should compile a synchronous computed setup signal', async () => {
    await testInput(mode, 'setup-computed', {
      code: `import { useSignal, useComputed$ } from '@qwik.dev/core';
export default () => {
  const count = useSignal(1);
  const doubled = useComputed$(() => count.value * 2);
  return <span>{doubled.value}</span>;
};
`,
    });
  });

  test('should chain computed setup signals with captured props', async () => {
    await testInput(mode, 'setup-computed-chain', {
      code: `import { useSignal, useComputed$ as computed } from '@qwik.dev/core';
export default (props) => {
  const count = useSignal(1);
  const doubled = computed(() => count.value * 2);
  const label = computed(function () {
    const value = doubled.value;
    return props.prefix + value;
  });
  return <button title={label.value} onClick$={() => count.value++}>{label.value}</button>;
};
`,
    });
  });

  test('should reuse an explicit setup QRL across events', async () => {
    await testInput(mode, 'setup-qrl', {
      code: `import { $, useSignal } from '@qwik.dev/core';
export default (props) => {
  const count = useSignal(0);
  const onSave = $((event) => {
    count.value++;
    props.onSave$(props.id, event.type);
  });
  return <main><button onClick$={onSave}>save</button><button onClick$={onSave}>again</button></main>;
};
`,
    });
  });

  test('should keep a const sibling statement', async () => {
    await testInput(mode, 'const-sibling-statement', {
      code: `const title = 'Hello';
export default () => {
  return <p>Hello Qwik</p>;
};
`,
    });
  });

  test('should lower component const setup with hook and event captures', async () => {
    const output = await testInput(mode, 'component-const-setup', {
      code: `import { useSignal } from '@qwik.dev/core';
export const Card = (props: { title?: string; suffix: string; start: number }) => {
  const { title = 'Untitled', ...rest } = props;
  const label = title.toUpperCase(), suffix = rest.suffix;
  const count = useSignal(props.start), initial = count.value;
  return <button onClick$={() => console.log(count.value++, label)}>
    {label + suffix + initial}:{count.value}
  </button>;
};`,
    });
    expect(output.diagnostics).toEqual([]);
    const event = output.modules.find((module) => module.segment?.ctxName === 'onClick$');
    expect(event?.segment?.captureNames).toEqual(['count', 'label']);
  });

  test('should subscribe a signal-read text hole', async () => {
    await testInput(mode, 'use-signal-hole', {
      code: `import { useSignal } from '@qwik.dev/core';
export default () => {
  const count = useSignal(0);
  return <p>{count.value}</p>;
};
`,
    });
  });

  test('should extract explicit $ calls wherever they appear', async () => {
    const output = await testInput(mode, 'explicit-qrl-anywhere', {
      code: `import { useOn, useSignal, $ } from '@qwik.dev/core';
export function later(run: () => void) {
  return $(() => run());
}
export default () => {
  const count = useSignal(0);
  useOn('click', $(() => { count.value++; }));
  const wrapped = [1].map((step) => $(() => (count.value += step)));
  return (
    <button onClick$={() => { const bump = $(() => count.value++); bump(); }} data-n={wrapped.length}>
      {count.value}
    </button>
  );
};
`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    // Every `$(fn)` became a QRL reference; none survives as a runtime call.
    expect(code).not.toMatch(/\$\(/);
    expect(code).toContain('useOn("click", q_');
    expect(code).toMatch(/const bump = q_\w+\.w\(\[count\]\)/);
    expect(code).toMatch(/const wrapped = \[1\]\.map\(\(step\) => q_\w+\.w\(\[count, step\]\)\)/);
  });

  test('should hand useOn events to a branch or content root', async () => {
    await testInput(mode, 'use-on-structural-root', {
      code: `import { useOn, useSignal, $ } from '@qwik.dev/core';
export const Toggle = () => {
  const button = useSignal(true);
  useOn('click', $(() => { button.value = !button.value; }));
  return <>{button.value ? <button>button</button> : <a>link</a>}</>;
};
export const Later = () => {
  const label = useSignal('empty');
  useOn('click', $(() => { label.value = 'run'; }));
  return <>{Promise.resolve(<div>{label.value}</div>)}</>;
};
`,
    });
  });

  test('should ship function references and plain values as QRL factories', async () => {
    const output = await testInput(mode, 'qrl-value-arguments', {
      code: `import { component$, $, useTask$, useSignal } from '@qwik.dev/core';
import { config } from './config';
function tick() { console.log('tick'); }
export const greeting = $('hello');
export const settings = $(config);
export default component$(() => {
  const count = useSignal(1);
  useTask$(tick);
  const later = $(tick);
  const snapshot = $(count);
  return <button onClick$={later}>{count.value}</button>;
});
`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    // Every marker is extracted; a value the segment must compute ships as a factory returning it.
    expect(code).not.toContain('$(');
    expect(code).not.toContain('useTask$');
    expect(code).toMatch(/return ["']hello["']/);
    expect(code).toContain('return count');
    // A module binding needs no factory: the segment is that binding.
    for (const alias of ['config', 'tick']) {
      expect(code).toMatch(new RegExp(`_segment_\\w+ = ${alias};`));
    }
    // The setup local is captured, the module function is imported.
    expect(code).toContain('const [count] = _capturesObj._;');
    expect(code).toMatch(/import \{ (?:__qwik_)?tick(?: as tick)? \} from "\.\/component\.tsx"/);
    // Replaced marker callees retain no authored core import.
    expect(code).not.toMatch(/import \{[^}]*\s\$[,\s][^}]*\} from "@qwik.dev\/core"/);
  });

  test('should lower custom hook bodies and link their event facts', async () => {
    const output = await testInputs(mode, 'custom-hook-bodies', [
      {
        path: 'src/hooks.ts',
        code: `import { useOn, useSignal, useTask$ } from '@qwik.dev/core';
export const useClick = (handler) => {
  useOn('click', handler);
};
export function useCounter(start) {
  const count = useSignal(start);
  useTask$(() => {
    count.value;
  });
  return { count, bump: () => count.value++ };
}
export function useMaybeClick(flag, handler) {
  if (!flag) {
    return null;
  }
  useOn('click', handler);
  return flag;
}
`,
      },
      {
        code: `import { $, component$ } from '@qwik.dev/core';
import { useClick, useCounter, useMaybeClick } from './hooks';
export const Clicker = component$(() => {
  useClick($(() => console.log('click')));
  return <button>click</button>;
});
export const Counter = component$(() => {
  const { count, bump } = useCounter(1);
  return <button onClick$={bump}>{count.value}</button>;
});
export const Maybe = component$((props: { flag: boolean }) => {
  useMaybeClick(props.flag, $(() => 1));
  return <div>maybe</div>;
});
`,
      },
    ]);
    expect(output.diagnostics).toEqual([]);
    const hooks = output.modules.find((module) => module.path === 'src/hooks.ts')!.code;
    const main = renderCode(output);
    // Hook bodies compile like component setup: their $ calls become QRLs.
    expect(hooks).toContain('useTaskQrl(q_');
    expect(hooks).not.toContain('useTask$(');
    // An early return stays ordinary JavaScript inside the compiled body.
    expect(hooks).toMatch(/if \(!flag\) \{\s*return null;\s*\}/);
    if (mode === 'ssr') {
      // Only the roots whose linked hooks register events ship as open-tag records.
      expect(main.match(/createSsrOpenTag\(/g)).toHaveLength(2);
      expect(main).toMatch(/createSsrOpenTag\("<button", ">"\)/);
    }
  });

  test('should register an aliased useOn like the unaliased one', async () => {
    const compile = async (specifier: string, callee: string) =>
      renderCode(
        await transformModules({
          srcDir: 'src',
          sourceMaps: false,
          transpileTs: true,
          transpileJsx: true,
          isServer: mode === 'ssr',
          input: [
            {
              path: 'src/component.tsx',
              code: `import { ${specifier}, useSignal, $ } from '@qwik.dev/core';
export default () => {
  const count = useSignal(0);
  ${callee}('click', $(() => count.value++));
  return <button>{count.value}</button>;
};
`,
            },
          ],
        })
      );
    const aliased = await compile('useOn as on', 'on');

    expect(aliased.replace('useOn as on', 'useOn').replace('on("click"', 'useOn("click"')).toBe(
      await compile('useOn', 'useOn')
    );
  });

  test('should merge setup useOn events into the root element on the server', async () => {
    const output = await testInputs(mode, 'setup-use-on', [
      {
        code: `import { useOn, useSignal, $ } from '@qwik.dev/core';
import { useClick } from './hooks';
export default () => {
  const count = useSignal(0);
  useOn('click', $(() => count.value++), { capture: true });
  return <button onClick$={() => count.value--}>{count.value}</button>;
};
`,
      },
      {
        path: 'src/headless.tsx',
        code: `import { useOnDocument, $ } from '@qwik.dev/core';
export default () => {
  useOnDocument('scroll', $(() => 1));
  return <>headless</>;
};
`,
      },
    ]);
    expect(output.diagnostics).toEqual([]);
    const main = renderCode(output);
    const headless = output.modules.find((module) => module.path === 'src/headless.tsx')!.code;
    if (mode === 'ssr') {
      // The open tag is a record so the runtime joins the hook's registrations with the JSX handler.
      expect(main).toMatch(
        /createSsrOpenTag\(.*ctx\.eventAttr\("q-e:click", q_\w+\.w\(\[count\]\)\)/s
      );
      expect(main).not.toContain('eventAttrParts(');
    } else {
      expect(main).not.toContain('createSsrOpenTag');
    }
    // An element-less root keeps the runtime's script carrier.
    expect(headless).not.toContain('createSsrOpenTag');
  });

  test('should merge useOn events into the first static element after a dynamic root', async () => {
    const output = await testInput(mode, 'setup-use-on-after-dynamic-root', {
      code: `import { useOn, useSignal, $ } from '@qwik.dev/core';
export default () => {
  const on = useSignal(true);
  useOn('click', $(() => (on.value = !on.value)));
  return (
    <>
      {on.value && <p>p</p>}
      <i>static</i>
    </>
  );
};
`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = renderCode(output);
    if (mode === 'ssr') {
      expect(code).toContain('createSsrOpenTag("<i", ">")');
    } else {
      expect(code).not.toContain('createSsrOpenTag');
    }
  });

  test('should let the component a useOn component renders as its root carry the events', async () => {
    const output = await testInputs(mode, 'setup-use-on-root-component', [
      {
        code: `import { component$, useOn, $ } from '@qwik.dev/core';
export const Button = component$((props: { label: string }) => <button>{props.label}</button>);
export const Plain = component$(() => <p>plain</p>);
export default component$(() => {
  useOn('click', $(() => 1));
  return <Button label="go" />;
});
`,
      },
      {
        path: 'src/toggle.tsx',
        code: `import { component$, useOn, useSignal, $ } from '@qwik.dev/core';
export const Toggle = component$((props: { on: boolean }) => (
  <>{props.on ? <b>on</b> : <i>off</i>}</>
));
export default component$(() => {
  const on = useSignal(true);
  useOn('click', $(() => (on.value = !on.value)));
  return <Toggle on={on.value} />;
});
`,
      },
    ]);
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    // The child's structural root reapplies the events on every commit, on both sides.
    expect(code).toMatch(/(createBranch|renderSsrBranch)\([^;]*segment_2_\w+,\s*true\s*\)/);
    if (mode === 'ssr') {
      // The runtime splices the events into the child's root tag; an unrelated component stays flat.
      expect(code).toContain(
        'createSsrOpenTag("<button q:id=\\"", createSsrNodeId(id0), "\\"", ">")'
      );
      expect(code).not.toContain('createSsrOpenTag("<p"');
      expect(code).toContain('"<p>plain</p>"');
    } else {
      expect(code).not.toContain('createSsrOpenTag');
    }
  });

  test('should answer an import.meta.env build flag the same way', async () => {
    const output = await testInput(mode, 'build-constants-env', {
      code: `import { component$, useSignal, useTask$ } from '@qwik.dev/core';
export default component$(() => {
  const count = useSignal(0);
  useTask$(() => {
    if (import.meta.env.SSR) {
      count.value = 1;
    }
    if (import.meta.env.PROD) {
      count.value = 2;
    }
    observe(import.meta.env.BASE_URL);
  });
  return <button>{count.value}</button>;
});`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    expect(code).not.toContain('import.meta.env.SSR');
    expect(code).not.toContain('import.meta.env.PROD');
    // a key the build does not define is left to the bundler
    expect(code).toContain('import.meta.env.BASE_URL');
  });

  test('should answer a build constant everywhere a payload carries one', async () => {
    const output = await testInput(mode, 'build-constants', {
      code: `import { component$, isBrowser, isDev, isServer, useSignal, useTask$ } from '@qwik.dev/core';
export default component$(() => {
  const count = useSignal(0);
  useTask$(() => {
    if (isServer) {
      count.value = 1;
    }
    if (isBrowser && !isDev) {
      count.value = 2;
    }
  });
  return (
    <button onClick$={() => (count.value = isServer ? 3 : 4)}>
      {isBrowser ? 'client' : 'server'}
    </button>
  );
});`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    expect(code).not.toContain('isServer');
    expect(code).not.toContain('isBrowser');
    expect(code).not.toContain('isDev');
  });

  test('should call custom $ hooks through their twins wherever they appear', async () => {
    const output = await testInput(mode, 'marker-qrl-anywhere', {
      code: `import { useSignal } from '@qwik.dev/core';
import { useCustom$ } from './hooks';
export function make(count) {
  return useCustom$(() => count.value);
}
export default () => {
  const count = useSignal(0);
  const handles = [useCustom$(() => count.value + 1)];
  return (
    <button onClick$={() => { useCustom$(() => count.value); }} data-n={handles.length}>
      {count.value}
    </button>
  );
};
`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    expect(code).not.toContain('useCustom$(');
    const main = renderCode(output);
    // Setup, module helpers and chunk bodies all take the qrl twin.
    expect(main.match(/useCustomQrl\(q_/g)).toHaveLength(2);
    expect(code).toMatch(/useCustomQrl\(q_\w+\.w\(\[count\]\)\);/);
  });

  test('should keep useId as a runtime call in setup and rows', async () => {
    const output = await testInput(mode, 'use-id', {
      code: `import { component$, useId } from '@qwik.dev/core';
export default component$((props: { items: string[] }) => {
  const id = useId();
  return (
    <ul id={id}>
      {props.items.map((item) => {
        const rowId = useId();
        return <li id={rowId}>{item}</li>;
      })}
    </ul>
  );
});
`,
    });
    expect(output.diagnostics).toEqual([]);
    const code = output.modules.map((module) => module.code).join('\n');
    // The runtime counts ids per render; the compiler only keeps the calls and their import.
    expect(code).toContain('const id = useId();');
    expect(code).toContain('const rowId = useId();');
    expect(code).not.toContain('pendingSetup');
  });

  test('should lift a local function into a segment its callers import', async () => {
    const output = await testInput(mode, 'local-functions', {
      code: `import { component$, useSignal } from '@qwik.dev/core';
import { Reveal } from './reveal';
export default component$(() => {
  const count = useSignal(1);
  const show = useSignal(true);
  function suffix(key: string) { return key + '!'; }
  const label = (key: string) => suffix(key) + count.value;
  async function load(key: string) { return key; }
  const direct = label('d');
  return (
    <Reveal>
      <b onClick$={() => console.log(label('h'))}>{label('x')}</b>
      {show.value && <i>{suffix('y')}</i>}
      {load('z')}
      {direct}
    </Reveal>
  );
});
`,
    });
    expect(output.diagnostics).toEqual([]);
    const main = renderCode(output);
    const code = output.modules.map((module) => module.code).join('\n');
    // The body binds a function it calls itself to its statically imported segment.
    expect(main).toMatch(
      /const label = function \(\) \{\s*return _withCaptures\(component_label_segment_\w+, \[count\]\)\.apply\(this, arguments\);/
    );
    expect(main).toMatch(/const direct = label\(["']d["']\);/);
    // Only boundaries call these: each rebinds the segment, so the body neither declares nor imports it.
    expect(main).not.toMatch(
      /^\s*(async )?function (suffix|load)\b|^import \{ component_(suffix|load)_segment/m
    );
    // A caller captures the function's captures, never the function, and rebinds it in its prelude.
    expect(code).not.toMatch(/\.w\(\[[^\]]*\b(label|suffix|load)\b[^\]]*\]\)/);
    expect(code).toMatch(
      /const \[count\] = _capturesObj._;\n\s*const label = _withCaptures\(component_label_segment_\w+, \[count\]\);/
    );
    expect(code).toMatch(/const suffix = component_suffix_segment_\w+;/);
    // The lifted async function keeps its authored shape.
    expect(code).toMatch(/export const component_load_segment_\w+ = async function load\(key\)/);
  });
});
