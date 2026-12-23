/* eslint-disable no-console */

import type { Connect, HtmlTagDescriptor, ServerOptions } from 'vite';
import type { OptimizerSystem, Path } from '../../types';
import { type NormalizedQwikPluginOptions } from '../plugin';
import perfWarningScript from './perf-warning.js?compiled-string';
import clickToComponent from './click-to-component.js?compiled-string';
import errorHost from './error-host.js?compiled-string';
import imageDevToolsStyles from './image-size-runtime.css?inline';
import imageDevTools from './image-size-runtime.js?compiled-string';
import imageDevToolsTemplate from './image-size-warning.html?raw';
import qwikErrorOverlayStyles from './qwik-error-overlay.css?inline';
import inspectorStyles from './qwik-inspector.css?inline';
export { getClickToSourceServer } from './click-to-source-server';

export async function configurePreviewServer(
  middlewares: Connect.Server,
  ssrOutDir: string,
  sys: OptimizerSystem,
  path: Path
) {
  const fs: typeof import('fs') = await sys.dynamicImport('node:fs');
  const url: typeof import('url') = await sys.dynamicImport('node:url');

  const entryPreviewPaths = ['mjs', 'cjs', 'js'].map((ext) =>
    path.join(ssrOutDir, `entry.preview.${ext}`)
  );

  const entryPreviewModulePath = entryPreviewPaths.find((p) => fs.existsSync(p));
  if (!entryPreviewModulePath) {
    return invalidPreviewMessage(
      middlewares,
      `Unable to find output "${ssrOutDir}/entry.preview" module.\n\nPlease ensure "src/entry.preview.tsx" has been built before the "preview" command.`
    );
  }

  try {
    const entryPreviewImportPath = url.pathToFileURL(entryPreviewModulePath).href;
    const previewModuleImport = await sys.strictDynamicImport(entryPreviewImportPath);

    let previewMiddleware: Connect.HandleFunction | null = null;

    if (previewModuleImport.default) {
      if (typeof previewModuleImport.default === 'function') {
        previewMiddleware = previewModuleImport.default;
      } else if (typeof previewModuleImport.default === 'object') {
        previewMiddleware = previewModuleImport.default.router;
      }
    }

    if (typeof previewMiddleware !== 'function') {
      return invalidPreviewMessage(
        middlewares,
        `Entry preview module "${entryPreviewModulePath}" does not export a default middleware function`
      );
    }

    middlewares.use(previewMiddleware);
  } catch (e) {
    return invalidPreviewMessage(middlewares, String(e));
  }
}

function invalidPreviewMessage(middlewares: Connect.Server, msg: string) {
  console.log(`\n❌ ${msg}\n`);

  middlewares.use((_, res) => {
    res.writeHead(400, {
      'Content-Type': 'text/plain',
    });
    res.end(msg);
  });
}

export const isViteErrorOverlayEnabled = (hmr: ServerOptions['hmr']): boolean =>
  (typeof hmr === 'object' ? hmr.overlay : undefined) !== false;

export const getViteIndexTags = (
  opts: NormalizedQwikPluginOptions,
  base: string,
  isErrorOverlayEnabled: boolean
) => {
  const tags: HtmlTagDescriptor[] = [
    { tag: 'style', children: qwikErrorOverlayStyles, injectTo: 'body' },
    { tag: 'style', children: inspectorStyles, injectTo: 'body' },
    ...(isErrorOverlayEnabled
      ? [
          {
            tag: 'script',
            attrs: { type: 'module' },
            children: errorHost,
            injectTo: 'body',
          } as const,
        ]
      : []),
    { tag: 'script', attrs: { type: 'module' }, children: perfWarningScript, injectTo: 'body' },
  ];
  if (opts.devTools?.imageDevTools ?? true) {
    tags.push(
      {
        tag: 'style',
        children: imageDevToolsStyles,
        injectTo: 'body',
      },
      {
        tag: 'script',
        attrs: { type: 'module' },
        children: imageDevTools.replace(
          'globalThis.__TEMPLATE__',
          JSON.stringify(imageDevToolsTemplate)
        ),
        injectTo: 'body',
      }
    );
  }
  if (opts.devTools?.clickToSource ?? true) {
    const hotKeys = opts.devTools.clickToSource ?? [];
    // the filepaths start with /
    if (base.endsWith('/')) {
      base = base.slice(0, -1);
    }
    tags.push({
      tag: 'script',
      attrs: { type: 'module' },
      children: clickToComponent
        .replace('globalThis.__HOTKEYS__', JSON.stringify(hotKeys))
        .replace('globalThis.__BASE__', JSON.stringify(base)),
      injectTo: 'body',
    });
  }
  return tags;
};
