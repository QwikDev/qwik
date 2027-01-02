import { component$, useSignal, type Signal } from '@qwik.dev/core';

export const Shelf = component$<{ open: Signal<boolean> }>((props) => {
  const label = useSignal('shelf');
  const isRenamed = label.value !== 'shelf';
  return (
    <div>
      <button data-testid="rename" onClick$={() => (label.value = 'renamed shelf')}>
        Rename
      </button>
      <span data-testid="label" data-renamed={isRenamed ? '' : undefined}>
        {isRenamed ? 'renamed shelf' : 'shelf'}
      </span>
      <span>{props.open.value ? 'open' : 'closed'}</span>
    </div>
  );
});
