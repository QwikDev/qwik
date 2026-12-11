import { component$, useComputed$, type ReadonlySignal, type Signal } from '@qwik.dev/core';
import { Buy } from './buy';

export const Totals = component$<{ qty: Signal<number>; subtotal: ReadonlySignal<number> }>(
  (props) => {
    const total = useComputed$(() => props.subtotal.value + 1);
    return <Buy qty={props.qty} total={total} />;
  }
);
