/** Counts the runs of a fixture's click handler, which a test reads from `handlerRuns`. */
export const countRun = () => {
  const win = globalThis as { handlerRuns?: number };
  win.handlerRuns = (win.handlerRuns ?? 0) + 1;
};
