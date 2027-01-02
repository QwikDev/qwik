import { createContextId, type ReadonlySignal } from '@qwik.dev/core';

export const MountedTaskContext = createContextId<{ total: ReadonlySignal<number> }>(
  'code-before-run.mounted-task'
);
