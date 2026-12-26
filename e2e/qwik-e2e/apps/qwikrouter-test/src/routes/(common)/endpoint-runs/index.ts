import type { RequestHandler } from '@qwik.dev/router';

type Counts = { requests: number; runs: number };
const counts = ((globalThis as { __endpointCounts?: Counts }).__endpointCounts ??= {
  requests: 0,
  runs: 0,
});

// Counts its handler runs, so tests can tell which requests reach it.
export const onRequest: RequestHandler = () => {
  counts.requests++;
};

export const onGet: RequestHandler = (ev) => {
  counts.runs++;
  ev.json(200, counts);
};
