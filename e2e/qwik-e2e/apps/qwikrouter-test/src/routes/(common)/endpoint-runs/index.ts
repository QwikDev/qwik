import type { RequestHandler } from '@qwik.dev/router';

// Counts its runs, so tests can tell that route and loader requests skip it.
export const onGet: RequestHandler = (ev) => {
  const g = globalThis as { __endpointRuns?: number };
  g.__endpointRuns = (g.__endpointRuns ?? 0) + 1;
  ev.json(200, { runs: g.__endpointRuns });
};
