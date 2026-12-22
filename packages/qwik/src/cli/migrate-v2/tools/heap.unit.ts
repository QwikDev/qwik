import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { largerHeapArgs, relaunchWithLargerHeap } from './heap';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));
vi.mock('node:os', () => ({ totalmem: () => 64 * 1024 ** 3 }));
vi.mock('node:v8', () => ({ getHeapStatistics: () => ({ heap_size_limit: 4096 * 1024 ** 2 }) }));

const GB = 1024;

const heapArgs = (options: Partial<Parameters<typeof largerHeapArgs>[0]> = {}) =>
  largerHeapArgs({
    heapLimitMb: 4 * GB,
    totalMemoryMb: 24 * GB,
    execArgv: [],
    nodeOptions: '',
    relaunched: false,
    ...options,
  });

describe('largerHeapArgs', () => {
  test('asks for half the RAM: a 4 GB limit on a 24 GB machine gives --max-old-space-size=12288', () => {
    expect(heapArgs()).toEqual(['--max-old-space-size=12288']);
  });

  test('caps the heap at 16 GB: a 4 GB limit on a 64 GB machine gives --max-old-space-size=16384', () => {
    expect(heapArgs({ totalMemoryMb: 64 * GB })).toEqual(['--max-old-space-size=16384']);
  });

  test('skips a small machine: 8 GB of RAM with a 4 GB limit gives no relaunch', () => {
    expect(heapArgs({ totalMemoryMb: 8 * GB })).toBeUndefined();
  });

  test('keeps a heap size the user chose: NODE_OPTIONS=--max-old-space-size=8192 gives no relaunch', () => {
    expect(heapArgs({ nodeOptions: '--max-old-space-size=8192' })).toBeUndefined();
  });

  test('relaunches once: a run started by a relaunch gives no relaunch', () => {
    expect(heapArgs({ relaunched: true })).toBeUndefined();
  });

  test('keeps the debugger out of a relaunch: --inspect in the exec args gives no relaunch', () => {
    expect(heapArgs({ execArgv: ['--inspect'] })).toBeUndefined();
  });
});

describe('relaunchWithLargerHeap', () => {
  afterEach(() => vi.unstubAllEnvs());

  test("returns the relaunched run's exit code: a run that exits with 1 gives 1", async () => {
    vi.stubEnv('NODE_OPTIONS', '');
    vi.stubEnv('QWIK_MIGRATE_V2_RELAUNCHED', '');
    const child = new EventEmitter();
    vi.mocked(spawn).mockReturnValue(child as ReturnType<typeof spawn>);
    const exitCode = relaunchWithLargerHeap();
    child.emit('exit', 1, null);
    expect(await exitCode).toBe(1);
    expect(spawn).toHaveBeenCalledWith(
      process.execPath,
      expect.arrayContaining(['--max-old-space-size=16384', ...process.argv.slice(1)]),
      expect.objectContaining({ stdio: 'inherit' })
    );
  });
});
