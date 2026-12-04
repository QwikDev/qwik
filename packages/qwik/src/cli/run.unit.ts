import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { runV2Migration } from './migrate-v2/run-migration';
import { relaunchWithLargerHeap } from './migrate-v2/tools/heap';
import { runCli } from './run';
import { printHeader } from './utils/utils';

vi.mock('./migrate-v2/tools/heap', () => ({ relaunchWithLargerHeap: vi.fn() }));
vi.mock('./migrate-v2/run-migration', () => ({ runV2Migration: vi.fn() }));
vi.mock('./utils/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./utils/utils')>()),
  printHeader: vi.fn(),
}));

describe('runCli', () => {
  const argv = process.argv;
  beforeEach(() => {
    process.argv = [argv[0], 'qwik', 'migrate-v2'];
    vi.spyOn(process, 'exit').mockImplementation((() => undefined) as typeof process.exit);
    vi.mocked(printHeader).mockClear();
  });
  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
  });

  test('prints the header once when migrate-v2 relaunches: the first process prints nothing', async () => {
    vi.mocked(relaunchWithLargerHeap).mockResolvedValue(0);
    await runCli();
    expect(printHeader).not.toHaveBeenCalled();
    expect(runV2Migration).not.toHaveBeenCalled();
  });

  test("exits with the relaunched run's code: a relaunched run that exits with 1 makes the CLI exit with 1", async () => {
    vi.mocked(relaunchWithLargerHeap).mockResolvedValue(1);
    await runCli();
    expect(process.exit).toHaveBeenCalledWith(1);
  });
});
