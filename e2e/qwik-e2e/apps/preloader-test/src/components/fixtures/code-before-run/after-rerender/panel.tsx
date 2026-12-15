import { component$, type Signal } from '@qwik.dev/core';

export const Panel = component$<{ open: Signal<boolean> }>((props) => {
  const isOpen = props.open.value;
  return (
    <output data-testid="result" data-done={isOpen ? '' : undefined}>
      {isOpen ? 'open' : ''}
    </output>
  );
});
