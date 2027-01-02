import { createContextId, type ReadonlySignal } from '@qwik.dev/core';

export const ContextInBrowser = createContextId<{ total: ReadonlySignal<number> }>(
  'code-before-run.context-in-browser'
);
