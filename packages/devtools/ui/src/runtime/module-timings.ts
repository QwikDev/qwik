import {
  moduleTimingKey,
  MAX_TIMING_ENTRIES,
  type QwikModuleTimings,
} from '@qwik.dev/devtools/kit';

/** Retain each resource occurrence, never the full URL or a guessed QRL request. */
export function createModuleTimings(
  origin: string,
  base: string,
  now: () => number
): QwikModuleTimings {
  let cutoff = -1;
  const entries: QwikModuleTimings['entries'] = [];
  return {
    entries,
    offset: 0,
    previous: new Map(),
    generation: 0,
    clear(newSession = false) {
      this.generation++;
      cutoff = now();
      this.sessionStart = newSession ? cutoff : undefined;
      // Clearing page history cannot refresh its server-render snapshot.
      if (newSession) {
        this.ssrSnapshotStale = true;
      }
      entries.length = 0;
      this.offset = 0;
      this.previous.clear();
    },
    add({ name, initiatorType, startTime, responseStart, responseEnd, transferSize }) {
      if (
        (initiatorType !== 'script' && initiatorType !== 'link') ||
        !Number.isFinite(startTime) ||
        startTime < cutoff ||
        !Number.isFinite(responseEnd) ||
        responseEnd < startTime ||
        !name.startsWith(origin + base)
      ) {
        return;
      }
      try {
        const url = new URL(name);
        const path = decodeURIComponent(url.pathname.slice(base.length));
        const filesystem = path.startsWith('@fs/');
        const chunk = filesystem ? path.slice(4) : path;
        if (
          !url.pathname.startsWith(base) ||
          !/\.[cm]?[jt]sx?$/i.test(chunk) ||
          /(^|\/)(?:\.\.|node_modules|@fs|@id|@vite)\//.test(chunk)
        ) {
          return;
        }
        const split =
          responseStart > 0 && responseStart >= startTime && responseStart <= responseEnd;
        if (entries.length >= MAX_TIMING_ENTRIES) {
          const removed = entries.splice(0, Math.ceil(MAX_TIMING_ENTRIES / 2));
          this.offset += removed.length;
          for (const { chunk, version, duration } of removed) {
            let totals = this.previous.get(chunk);
            if (!totals) {
              totals = new Map();
              this.previous.set(chunk, totals);
            }
            totals.set(version, (totals.get(version) ?? 0) + duration);
          }
        }
        entries.push({
          chunk: moduleTimingKey(chunk),
          version: Number(url.searchParams.get('t')) || 0,
          start: startTime,
          duration: responseEnd - startTime,
          wait: split ? responseStart - startTime : undefined,
          receive: split ? responseEnd - responseStart : undefined,
          transferSize: Number.isFinite(transferSize) ? transferSize : undefined,
        });
      } catch {
        // Malformed URLs cannot be matched to compiled modules.
      }
    },
  };
}
