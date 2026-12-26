import { component$, type Signal } from '@qwik.dev/core';

export const Opener = component$<{ open: Signal<boolean> }>((props) => (
  <button data-testid="trigger" onClick$={() => (props.open.value = true)}>
    Open
  </button>
));
