import { component$, useSignal } from '@qwik.dev/core';

type Row = { id: number; name: string; tags: string[]; owner: { id: number } };

const makeRows = (count: number): Row[] =>
  Array.from({ length: count }, (_, id) => ({
    id,
    name: `product ${id}`,
    tags: ['a', 'b'],
    owner: { id },
  }));

export const Rows = component$(() => {
  const rows = useSignal(() => makeRows(10_000));
  const renders = useSignal(0);
  const parity = renders.value % 2 ? 'odd' : 'even';
  return (
    <>
      <span data-testid="row-count">{rows.value.length}</span>
      <span data-testid="parity">{parity}</span>
      <button data-testid="trigger" onClick$={() => renders.value++}>
        Render again
      </button>
      <output data-testid="result" data-done={renders.value ? '' : undefined}>
        {`${rows.value.length} rows`}
      </output>
    </>
  );
});
