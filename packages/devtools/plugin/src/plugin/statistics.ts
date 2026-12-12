import type { Plugin } from 'vite';
import type { createQrlSegments } from './qrl-segments';
import { normalizeVirtualModuleId } from '../virtualmodules/ids';
import { exportsFunction } from './statistics/exportsFunction';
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
          segment.version ?? 0,
          async (source, imported) => {
            try {
              const target = await this.resolve(source, id);
              if (!target || target.external || !segments.projectFile(target.id)) {
                return false;
              }
              this.addWatchFile(target.id);
              return await exportsFunction(target.id, imported);
            } catch {
              return false;
            }
          }
        );
        const finish = (output: string) => {
          // HMR can replace the segment while its re-export target is being resolved.
          if (segments.lookup(path) === segment) {
            segments.setTimingUnavailable(path, output === code);
          }
          return output === code ? null : { code: output, map: null };
        };
        return typeof result === 'string' ? finish(result) : result.then(finish);
      }
      const wrapped = wrapHoistedComponentSegments(code, file, segments.sourceVersion(path));
      return wrapped.changed ? { code: wrapped.code, map: null } : null;
    },

    configureServer(server) {
      attachSsrPerfInjectorMiddleware(server);
    },
  };
}
