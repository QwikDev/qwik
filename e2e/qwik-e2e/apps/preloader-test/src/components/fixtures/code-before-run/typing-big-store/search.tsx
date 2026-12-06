import { component$ } from '@qwik.dev/core';

type Row = { id: number; name: string; tags: string[]; owner: { id: number } };

export type BigStore = { label: string; query: string; rows: Row[] };

const makeRows = (count: number): Row[] =>
  Array.from({ length: count }, (_, id) => ({
    id,
    name: `product ${id}`,
    tags: ['a', 'b'],
    owner: { id },
  }));

export const Search = component$((props: { store: BigStore }) => (
  <>
    <button data-testid="load-rows" onClick$={() => (props.store.rows = makeRows(60_000))}>
      Load rows
    </button>
    <input
      data-testid="search"
      placeholder="Search"
      onInput$={(_, el) => (props.store.query = el.value)}
    />
  </>
));
