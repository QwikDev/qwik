import { posix } from 'node:path';
import type { DevQrlSegment } from '@qwik.dev/devtools/kit';
import type { Plugin } from 'vite';
import { normalizeVirtualModuleId } from '../virtualmodules/ids';
import { attachSsrPerfInjectorMiddleware } from './statistics/ssrPerfMiddleware';
import {
  isPerfVirtualModuleId,
  shouldTransformStatisticsSource,
  wrapHoistedComponentSegments,
  wrapQrlSegment,
} from './statistics/sourceTransforms';

export function statisticsPlugin(
  lookup?: (id: string) => Pick<DevQrlSegment, 'symbol' | 'context' | 'version'> | undefined
): Plugin {
  let root = '/';
  return {
    name: 'vite:qwik-component-proxy-transform',
    enforce: 'post',
    apply: 'serve',
    configResolved(config) {
      root = config.root.replaceAll('\\', '/');
    },
    transform(code, id) {
      if (isPerfVirtualModuleId(id) || !shouldTransformStatisticsSource(id)) {
        return null;
      }
      const path = normalizeVirtualModuleId(id).replaceAll('\\', '/');
      const file = posix.relative(root, path);
      if (
        !file ||
        path.includes('\0') ||
        /^(?:\.\.\/|\/|[a-z]:)|(?:^|\/)server\/|\.server\./i.test(file)
      ) {
        return null;
      }

      if (this?.environment?.name === 'client') {
        const segment = lookup?.(path);
        if (!segment || code.includes('__qwik_wrap__')) {
          return null;
        }
        const result = wrapQrlSegment(
          code,
          file,
          segment.symbol,
          segment.context,
          segment.version ?? 0
        );
        return result === code ? null : { code: result, map: null };
      }
      const wrapped = wrapHoistedComponentSegments(code, file);
      return wrapped.changed ? { code: wrapped.code, map: null } : null;
    },

    configureServer(server) {
      attachSsrPerfInjectorMiddleware(server);
    },
  };
}
