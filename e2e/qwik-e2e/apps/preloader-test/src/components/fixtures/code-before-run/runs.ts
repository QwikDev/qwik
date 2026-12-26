export const countRun = () => {
  const win = globalThis as { handlerRuns?: number };
  win.handlerRuns = (win.handlerRuns ?? 0) + 1;
};

export const countTaskRun = () => {
  const win = globalThis as { taskRuns?: number };
  win.taskRuns = (win.taskRuns ?? 0) + 1;
};
