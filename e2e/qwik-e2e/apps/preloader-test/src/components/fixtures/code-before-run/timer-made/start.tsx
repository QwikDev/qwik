import { component$, type Signal } from '@qwik.dev/core';

export const Start = component$((props: { started: Signal<boolean> }) => (
  <>
    <button data-testid="start" onClick$={() => (props.started.value = true)}>
      Start
    </button>
    <span data-testid="started">{props.started.value ? 'started' : ''}</span>
  </>
));
