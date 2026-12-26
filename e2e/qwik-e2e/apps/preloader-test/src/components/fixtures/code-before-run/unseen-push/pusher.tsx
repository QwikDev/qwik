import { component$, useSignal, type ReadonlySignal, type Signal } from '@qwik.dev/core';

type Row = { total: ReadonlySignal<number> };

export const Pusher = component$(
  (props: { list: Signal<Row[]>; total: ReadonlySignal<number> }) => {
    const pushed = useSignal('');
    return (
      <>
        <button
          data-testid="push"
          onClick$={() => {
            props.list.value.push({ total: props.total });
            pushed.value = 'pushed';
          }}
        >
          Push
        </button>
        <span data-testid="pushed">{pushed.value}</span>
      </>
    );
  }
);
