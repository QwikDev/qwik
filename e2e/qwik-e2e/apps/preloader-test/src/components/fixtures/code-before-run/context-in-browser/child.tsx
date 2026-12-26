import { component$, useContext, useSignal } from '@qwik.dev/core';
import { countRun } from '../runs';
import { ContextInBrowser } from './context';

export const Child = component$(() => {
  const ctx = useContext(ContextInBrowser);
  const logged = useSignal('');
  return (
    <>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          logged.value = `${ctx.total.value}`;
        }}
      >
        Read
      </button>
      <output data-testid="result" data-done={logged.value ? '' : undefined}>
        {logged.value}
      </output>
    </>
  );
});
