import type { Plugin } from 'vite';
import type { createQrlSegments } from './qrl-segments';
import { normalizeVirtualModuleId } from '../virtualmodules/ids';
import { attachSsrPerfInjectorMiddleware } from './statistics/ssrPerfMiddleware';
import {
  isPerfVirtualModuleId,
  wrapHoistedComponentSegments,
  wrapQrlSegment,
} from './statistics/sourceTransforms';

export function statisticsPlugin(segments: ReturnType<typeof createQrlSegments>): Plugin {
  return {
    name: 'vite:qwik-component-proxy-transform',
    enforce: 'post',
    apply: 'serve',
    transform(code, id) {
      if (isPerfVirtualModuleId(id)) {
        return null;
      }
      const path = normalizeVirtualModuleId(id).replaceAll('\\', '/');
      const file = segments.projectFile(path);
      if (!file) {
        return null;
      }

      if (this?.environment?.name === 'client') {
        const segment = segments.lookup(path);
        if (!segment) {
          return null;
        }
        const result = wrapQrlSegment(
          code,
          file,
          segment.symbol,
          segment.context,
          segment.version ?? 0
        );
        // A direct re-export must remain a live binding, even in a module cycle.
        segments.setTimingUnavailable(path, result === code);
        return result === code ? null : { code: result, map: null };
      }
      const wrapped = wrapHoistedComponentSegments(code, file, segments.sourceVersion(path));
      return wrapped.changed ? { code: wrapped.code, map: null } : null;
    },

    configureServer(server) {
      attachSsrPerfInjectorMiddleware(server);
    },
  };
}
