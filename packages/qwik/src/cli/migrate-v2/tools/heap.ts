import { spawn } from 'node:child_process';
import { totalmem } from 'node:os';
import { getHeapStatistics } from 'node:v8';

const MB = 1024 * 1024;
const MAX_HEAP_MB = 16384;
const RELAUNCHED = 'QWIK_MIGRATE_V2_RELAUNCHED';

export function largerHeapArgs({
  heapLimitMb,
  totalMemoryMb,
  execArgv,
  nodeOptions,
  relaunched,
}: {
  heapLimitMb: number;
  totalMemoryMb: number;
  execArgv: string[];
  nodeOptions: string;
  relaunched: boolean;
}) {
  const flags = [...execArgv, nodeOptions].join(' ');
  if (relaunched || /--max-old-space-size|--inspect/.test(flags)) {
    return undefined;
  }
  const heapMb = Math.min(Math.floor(totalMemoryMb / 2), MAX_HEAP_MB);
  return heapMb > heapLimitMb ? [`--max-old-space-size=${heapMb}`] : undefined;
}

export async function relaunchWithLargerHeap() {
  const args = largerHeapArgs({
    heapLimitMb: getHeapStatistics().heap_size_limit / MB,
    totalMemoryMb: totalmem() / MB,
    execArgv: process.execArgv,
    nodeOptions: process.env.NODE_OPTIONS ?? '',
    relaunched: process.env[RELAUNCHED] === '1',
  });
  if (!args) {
    return undefined;
  }
  const child = spawn(process.execPath, [...process.execArgv, ...args, ...process.argv.slice(1)], {
    stdio: 'inherit',
    env: { ...process.env, [RELAUNCHED]: '1' },
  });
  return new Promise<number>((resolve) => child.on('exit', (code) => resolve(code ?? 1)));
}
