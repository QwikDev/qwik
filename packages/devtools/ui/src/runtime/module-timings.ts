import type { QwikModuleTimings } from '@qwik.dev/devtools/kit';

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
    generation: 0,
    clear() {
      this.generation++;
      cutoff = now();
      entries.length = 0;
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
