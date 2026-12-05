import type { ResolvedServerUrls } from 'vite';

/** Vite lists a specific non-loopback host under network, not local. */
export function devServerUrl(resolved: ResolvedServerUrls | undefined): string | undefined {
  return resolved?.local[0] ?? resolved?.network[0];
}
