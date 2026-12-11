import { component$, useContext, useSignal, useTask$ } from '@qwik.dev/core';
import { countTaskRun } from '../runs';
import { MountedTaskContext } from './context';

export const Child = component$(() => {
  const ctx = useContext(MountedTaskContext);
  const logged = useSignal('');
  useTask$(() => {
    countTaskRun();
    logged.value = `${ctx.total.value}`;
  });
  return (
    <output data-testid="result" data-done={logged.value ? '' : undefined}>
      {logged.value}
    </output>
  );
});
