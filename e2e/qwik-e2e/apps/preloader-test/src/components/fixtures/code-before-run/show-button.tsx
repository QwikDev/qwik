import { component$, type Signal } from '@qwik.dev/core';

export const ShowButton = component$<{ shown: Signal<boolean>; testid?: string }>(
  ({ shown, testid }) => (
    <button data-testid={testid ?? 'show'} onClick$={() => (shown.value = true)}>
      Show
    </button>
  )
);
