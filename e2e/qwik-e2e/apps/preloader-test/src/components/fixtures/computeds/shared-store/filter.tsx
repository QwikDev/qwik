import { component$ } from '@qwik.dev/core';
import type { Counts, ListStore } from './types';

export const Filter = component$((props: { store: ListStore }) => (
  <>
    <input
      data-testid="filter"
      placeholder="Filter"
      onInput$={(_, el) => (props.store.filter = el.value)}
    />
    <button
      data-testid="count-looks"
      onClick$={() => {
        props.store.probe = new Proxy(
          {},
          {
            ownKeys: () => {
              const counts = globalThis as Counts;
              counts.looks = (counts.looks ?? 0) + 1;
              return [];
            },
          }
        );
      }}
    >
      Count looks
    </button>
  </>
));
