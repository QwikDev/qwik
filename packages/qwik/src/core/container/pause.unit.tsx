import type { SymbolMapper, SymbolMapperFn } from '../../optimizer/src/types';
import { componentQrl } from '../component/component.public';
import { useComputedQrl } from '../use/use-task';
import { useSignal } from '../use/use-signal';
import { renderToString } from '../../server/render';
import { assert, expect, test } from 'vitest';
import { Slot } from '../render/jsx/slot.public';
import { createContextId, useContext, useContextProvider } from '../use/use-context';
import { useId } from '../use/use-id';
import { inlinedQrl } from '../qrl/qrl';

const symbolMapper: SymbolMapperFn = (symbolName: string, mapper: SymbolMapper | undefined) => {
  return [symbolName, `q-${symbolName}.js`];
};

test('issue-4979', async () => {
  await renderToString(<Issue4979 />, {
    containerTagName: 'div',
    symbolMapper: symbolMapper,
    manifest: {} as any,
  });

  assert(true, 'Serialized successfully');
});

export const Issue4979Inner = componentQrl<{ value: number }>(
  inlinedQrl(
    (props) => {
      const foo = useComputedQrl(
        inlinedQrl(
          () => {
            return Object.entries(props);
          },
          's_foo',
          [props]
        )
      );

      return <span {...foo.value} />;
    },
    's_issue4979Inner',
    []
  )
);

export const Issue4979 = componentQrl(
  inlinedQrl(
    () => {
      const pageSig = useSignal(1);

      const currentDataSig = useComputedQrl(
        inlinedQrl(
          () => {
            return [pageSig.value];
          },
          's_currentData',
          [pageSig]
        )
      );

      return (
        <>
          <button onClick$={inlinedQrl(() => (pageSig.value += 1), 's_click', [pageSig])}>
            Next
          </button>
          {currentDataSig.value.map((o) => (
            <Issue4979Inner key={o} value={o} />
          ))}
        </>
      );
    },
    's_issue4979',
    []
  )
);

const parseQwikJson = (html: string): { objs: unknown[] } => {
  const match = html.match(/<script type="qwik\/json">([\s\S]*?)<\/script>/);
  assert(match, 'Expected <script type="qwik/json"> in rendered HTML');
  return JSON.parse(match[1]);
};

export const DeferredChild = componentQrl<{ invalid: boolean }>(
  inlinedQrl(
    (props) => {
      const id = useId();
      const isInvalid = useComputedQrl(
        inlinedQrl(() => !!props.invalid, 's_deferredChildInvalid', [props])
      );

      return <div id={id} data-invalid={isInvalid.value ? '' : undefined} />;
    },
    's_deferredChild',
    []
  )
);

export const DeferredParent = componentQrl(
  inlinedQrl(
    () => {
      const invalidSig = useSignal(false);

      return (
        <>
          <button
            onClick$={inlinedQrl(
              () => (invalidSig.value = !invalidSig.value),
              's_deferredParentClick',
              [invalidSig]
            )}
          >
            Toggle
          </button>
          <DeferredChild invalid={invalidSig.value} />
        </>
      );
    },
    's_deferredParent',
    []
  )
);

test('deferred element from collectProps with useComputed and useId', async () => {
  const result = await renderToString(<DeferredParent />, {
    containerTagName: 'div',
    symbolMapper,
    manifest: {} as any,
  });

  const idMatch = result.html.match(/<div id="([^"]+)"/);
  assert(idMatch, 'Expected rendered child div id');
  const qwikJson = parseQwikJson(result.html);
  expect(qwikJson.objs).toContain(idMatch[1]);
});

const FieldContext = createContextId<{ id: string; isInvalid: { value: boolean } }>('test.field');

export const NestedFieldLabel = componentQrl(
  inlinedQrl(
    () => {
      const field = useContext(FieldContext);
      const labelId = useId();

      return (
        <label id={labelId} for={field.id} data-invalid={field.isInvalid.value ? '' : undefined}>
          Label
        </label>
      );
    },
    's_nestedFieldLabel',
    []
  )
);

export const NestedFieldRoot = componentQrl<{ invalid: boolean }>(
  inlinedQrl(
    (props) => {
      const id = useId();
      const isInvalid = useComputedQrl(
        inlinedQrl(() => !!props.invalid, 's_nestedFieldInvalid', [props])
      );
      useContextProvider(FieldContext, { id, isInvalid });

      return (
        <div id={id} data-invalid={isInvalid.value ? '' : undefined}>
          <Slot />
        </div>
      );
    },
    's_nestedFieldRoot',
    []
  )
);

export const NestedFieldWrapper = componentQrl<{ invalid: boolean }>(
  inlinedQrl(
    (props) => {
      return (
        <NestedFieldRoot invalid={props.invalid}>
          <NestedFieldLabel />
        </NestedFieldRoot>
      );
    },
    's_nestedFieldWrapper',
    []
  )
);

export const NestedFieldForm = componentQrl(
  inlinedQrl(
    () => {
      const invalidSig = useSignal(false);

      return (
        <>
          <button
            onClick$={inlinedQrl(
              () => (invalidSig.value = !invalidSig.value),
              's_nestedFormClick',
              [invalidSig]
            )}
          >
            Toggle
          </button>
          <NestedFieldWrapper invalid={invalidSig.value} />
        </>
      );
    },
    's_nestedFieldForm',
    []
  )
);

test('nested wrapper and context provider/consumer with deferred elements', async () => {
  const result = await renderToString(<NestedFieldForm />, {
    containerTagName: 'div',
    symbolMapper,
    manifest: {} as any,
  });

  const rootIdMatch = result.html.match(/<div id="([^"]+)"/);
  const labelMatch = result.html.match(/<label id="([^"]+)" for="([^"]+)"/);
  assert(rootIdMatch, 'Expected rendered root div id');
  assert(labelMatch, 'Expected rendered label element');
  expect(labelMatch[2]).toBe(rootIdMatch[1]);

  const qwikJson = parseQwikJson(result.html);
  expect(qwikJson.objs).toContain(rootIdMatch[1]);
  expect(qwikJson.objs).toContain(labelMatch[1]);
});
