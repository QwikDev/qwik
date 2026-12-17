import { MAX_TIMING_ENTRIES, type QwikModuleTimings } from '@qwik.dev/devtools/kit';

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
        const chunk = decodeURIComponent(url.pathname.slice(base.length));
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
            const previous = this.previous.get(chunk);
            if (!previous || previous.version < version) {
              this.previous.set(chunk, { chunk, version, duration });
            } else if (previous.version === version) {
              previous.duration += duration;
            }
          }
        }
        entries.push({
          chunk,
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
