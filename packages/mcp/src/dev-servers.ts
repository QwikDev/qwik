import type { ResolvedServerUrls } from 'vite';

/** Vite lists a specific non-loopback host under network, not local. */
export function devServerUrl(resolved: ResolvedServerUrls | undefined): string | undefined {
  return resolved?.local[0] ?? resolved?.network[0];
}

/** A stale discovery file's port may now belong to another process. */
export function isLiveDiscoveryFile(file: string): boolean {
  const pid = Number(/^(\d+)-/.exec(file)?.[1]);
  if (!pid) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    // ESRCH: the writer exited. EPERM: another user's process reuses its pid.
    return false;
  }
}
