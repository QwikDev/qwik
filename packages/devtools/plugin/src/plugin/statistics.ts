import { isFileLoadingAllowed, type Plugin } from 'vite';
import { QRL_COMPONENT_CONTEXT, type DevQrlSegment } from '@qwik.dev/devtools/kit';
import type { SegmentAnalysis } from '@qwik.dev/core/optimizer';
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
      const file = segments.timingFile(path);
      if (!file) {
        return null;
      }

      if (this?.environment?.name === 'client') {
        let segment: Pick<DevQrlSegment, 'symbol' | 'context' | 'version'> | undefined =
          segments.lookup(path);
        if (!segment) {
          const meta = this.getModuleInfo?.(id)?.meta.segment as SegmentAnalysis | undefined;
          if (meta?.ctxName !== QRL_COMPONENT_CONTEXT || segments.snapshot() !== null) {
            return null;
          }
          // Older optimizers still expose component metadata for the Performance panel.
          segment = { symbol: meta.name, context: meta.ctxName };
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
              if (
                !target ||
                target.external ||
                !segments.timingFile(target.id) ||
                !isFileLoadingAllowed(this.environment.getTopLevelConfig(), target.id)
              ) {
                return false;
              }
              this.addWatchFile(target.id);
              return await exportsFunction(target.id, imported);
            } catch {
              return false;
            }
          }
        );
        const finish = (result: Awaited<ReturnType<typeof wrapQrlSegment>>) => {
          const output = typeof result === 'string' ? result : result.unavailable;
          // HMR can replace the segment while its re-export target is being resolved.
          if (segments.lookup(path) === segment) {
            segments.setTimingUnavailable(path, typeof result !== 'string' || output === code);
          }
          return output === code ? null : { code: output, map: null };
        };
        return result instanceof Promise ? result.then(finish) : finish(result);
      }
      const wrapped = wrapHoistedComponentSegments(code, file, segments.sourceVersion(path));
      return wrapped.changed ? { code: wrapped.code, map: null } : null;
    },

    configureServer(server) {
      attachSsrPerfInjectorMiddleware(server);
    },
  };
}
