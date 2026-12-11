import { useComputed$, type Signal } from '@qwik.dev/core';

export const useDouble = (count: Signal<number>) => useComputed$(() => count.value * 2);
