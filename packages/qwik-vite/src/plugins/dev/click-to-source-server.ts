import type { Connect, ViteDevServer } from 'vite';
import type { OptimizerSystem } from '../../types';
import { isWin } from '../vite-utils';

const EDITOR_QUERY_RE = /^(.*)\?editor(?::(\d+)(?::(\d+))?)?$/;

export interface ClickToSourceServerOptions {
  launchEditor?: (file: string) => void;
  throttleMs?: number;
}

function getRequestHost(req: Connect.IncomingMessage): string | undefined {
  const raw = req.headers.host ?? req.headers[':authority'];
  if (Array.isArray(raw)) {
    return raw[0]?.trim() || undefined;
  }
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
}

function isSameOriginRequest(req: Connect.IncomingMessage): boolean {
  const fetchSite = req.headers['sec-fetch-site'];
  if (typeof fetchSite === 'string' && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return false;
  }
  const origin = req.headers.origin;
  const rawHost = getRequestHost(req);
  if (typeof origin !== 'string' || !rawHost) {
    return false;
  }
  try {
    const originUrl = new URL(origin);
    if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
      return false;
    }
    const hostUrl = new URL(`${originUrl.protocol}//${rawHost}`);
    return originUrl.host === hostUrl.host;
  } catch {
    return false;
  }
}

function isUncOrNetworkPath(value: string): boolean {
  if (value.startsWith('\\\\') || value.startsWith('//') || /^\/+\\/.test(value)) {
    return true;
  }
  if (value.startsWith('/@fs/')) {
    const rest = value.slice('/@fs/'.length);
    return rest.startsWith('/') && (rest.startsWith('//') || rest.startsWith('/\\'))
      ? true
      : rest.startsWith('\\\\') || rest.startsWith('//') || rest.startsWith('\\');
  }
  return false;
}

function stripFsPrefix(id: string): string {
  if (/^\/@fs\/[a-zA-Z]:\//.test(id)) {
    return id.slice('/@fs/'.length);
  }
  if (id.startsWith('/@fs/')) {
    return id.slice('/@fs'.length);
  }
  return id;
}

function normalizeForContainment(filePath: string, caseInsensitive: boolean): string {
  return caseInsensitive ? filePath.toLowerCase() : filePath;
}

function isWithinAllowedRoots(
  candidate: string,
  allowedRoots: string[],
  sep: string,
  caseInsensitive: boolean
): boolean {
  const normCandidate = normalizeForContainment(candidate, caseInsensitive);
  return allowedRoots.some((root) => {
    const normRoot = normalizeForContainment(root, caseInsensitive);
    const prefix = normRoot.endsWith(sep) ? normRoot : normRoot + sep;
    return normCandidate === normRoot || normCandidate.startsWith(prefix);
  });
}

async function resolveEditorFile(
  server: ViteDevServer,
  origUrl: string,
  rootDir: string | null | undefined,
  srcDir: string | null | undefined,
  fs: typeof import('node:fs'),
  path: typeof import('node:path')
): Promise<string | undefined> {
  // 1. Check all Vite environment module graphs synchronously first (SSR-rendered Qwik
  //    components live in `ssr`, whereas client-resumed modules live in `client`), then
  //    fall back to async `getModuleByUrl` guarded per environment.
  const envs = server.environments ? Object.values(server.environments) : [];
  for (const env of envs) {
    const mod =
      env.moduleGraph?.urlToModuleMap?.get(origUrl) ?? env.moduleGraph?.getModuleById?.(origUrl);
    if (mod?.file) {
      return mod.file;
    }
  }
  const legacySyncMod =
    server.moduleGraph?.urlToModuleMap?.get(origUrl) ??
    server.moduleGraph?.getModuleById?.(origUrl);
  if (legacySyncMod?.file) {
    return legacySyncMod.file;
  }

  for (const env of envs) {
    try {
      const mod = await env.moduleGraph?.getModuleByUrl?.(origUrl);
      if (mod?.file) {
        return mod.file;
      }
    } catch {
      // Try next environment or resolver fallback.
    }
  }
  try {
    const legacyAsyncMod = await server.moduleGraph?.getModuleByUrl?.(origUrl);
    if (legacyAsyncMod?.file) {
      return legacyAsyncMod.file;
    }
  } catch {
    // Fall through to pluginContainer / filesystem fallback.
  }

  // 2. Ask Vite's plugin container to resolve aliases / virtual URLs in SSR or client environment.
  const resolveEnvs = [server.environments?.ssr, server.environments?.client].filter(Boolean);
  for (const env of resolveEnvs) {
    try {
      const resolved = await env?.pluginContainer?.resolveId?.(origUrl);
      if (resolved?.id && !resolved.external && !resolved.id.startsWith('\0')) {
        const modFile = env?.moduleGraph?.getModuleById?.(resolved.id)?.file;
        return modFile ?? stripFsPrefix(resolved.id.split('?')[0]);
      }
    } catch {
      // Try next resolver or filesystem fallback.
    }
  }

  // 3. Direct /@fs/ or project-relative fallback.
  if (origUrl.startsWith('/@fs/')) {
    return stripFsPrefix(origUrl);
  }
  if (/^[a-zA-Z]:[\\/]/.test(origUrl)) {
    return origUrl;
  }

  const relPath = origUrl.replace(/^\/+/, '');
  if (relPath.startsWith('\\\\') || relPath.startsWith('//') || relPath.startsWith('\\')) {
    return undefined;
  }
  const effectiveRoot = rootDir ?? server.config?.root;
  if (effectiveRoot) {
    const fromRoot = path.resolve(effectiveRoot, relPath);
    if (!fromRoot.startsWith('\\\\') && !fromRoot.startsWith('//') && fs.existsSync(fromRoot)) {
      return fromRoot;
    }
  }
  if (srcDir) {
    const fromSrc = path.resolve(srcDir, relPath);
    if (!fromSrc.startsWith('\\\\') && !fromSrc.startsWith('//') && fs.existsSync(fromSrc)) {
      return fromSrc;
    }
  }

  return undefined;
}

export const getClickToSourceServer = (
  server: ViteDevServer,
  sys: OptimizerSystem,
  rootDir: string | null | undefined,
  srcDir: string | null | undefined,
  options?: ClickToSourceServerOptions
): Connect.NextHandleFunction => {
  let doNotEdit = false;
  const throttleMs = options?.throttleMs ?? 500;
  const caseInsensitive = isWin(sys.os);

  return async (req, res, next) => {
    const match = req.url ? EDITOR_QUERY_RE.exec(req.url) : null;
    if (!match) {
      return next();
    }

    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.end();
      return;
    }

    if (!isSameOriginRequest(req)) {
      res.statusCode = 403;
      res.end();
      return;
    }

    const [, rawPath, line, col] = match;
    const rawBase = server.config?.base ?? '/';
    const basePrefix = rawBase.endsWith('/') ? rawBase.slice(0, -1) : rawBase;
    const strippedRawPath =
      basePrefix.startsWith('/') && basePrefix !== '/' && rawPath.startsWith(basePrefix + '/')
        ? rawPath.slice(basePrefix.length)
        : rawPath;

    let decodedRawPath: string;
    let origUrl: string;
    try {
      decodedRawPath = decodeURIComponent(rawPath);
      origUrl = decodeURIComponent(strippedRawPath);
    } catch {
      res.statusCode = 400;
      res.end();
      return;
    }

    if (!origUrl || decodedRawPath.includes('\0') || origUrl.includes('\0')) {
      res.statusCode = 400;
      res.end();
      return;
    }

    if (isUncOrNetworkPath(decodedRawPath) || isUncOrNetworkPath(origUrl)) {
      res.statusCode = 403;
      res.end();
      return;
    }

    try {
      const fs: typeof import('node:fs') = await sys.dynamicImport('node:fs');
      const path: typeof import('node:path') = await sys.dynamicImport('node:path');

      const candidate = await resolveEditorFile(server, origUrl, rootDir, srcDir, fs, path);
      if (!candidate || candidate.includes('\0')) {
        res.statusCode = 404;
        res.end();
        return;
      }

      if (candidate.startsWith('\\\\') || candidate.startsWith('//')) {
        res.statusCode = 403;
        res.end();
        return;
      }

      const resolvedFile = path.resolve(candidate);
      if (!fs.existsSync(resolvedFile) || !fs.statSync(resolvedFile).isFile()) {
        res.statusCode = 404;
        res.end();
        return;
      }

      const realFile = fs.realpathSync(resolvedFile);
      const fsStrict = server.config?.server?.fs?.strict !== false;
      if (fsStrict) {
        const rawRoots = [
          rootDir ?? server.config?.root,
          srcDir,
          ...(server.config?.server?.fs?.allow ?? []),
        ].filter((r): r is string => Boolean(r));
        const allowedRoots = rawRoots.map((root) => {
          const abs = path.resolve(root);
          try {
            return fs.realpathSync(abs);
          } catch {
            return abs;
          }
        });
        if (
          allowedRoots.length > 0 &&
          !isWithinAllowedRoots(realFile, allowedRoots, path.sep, caseInsensitive)
        ) {
          res.statusCode = 403;
          res.end();
          return;
        }
      }

      const location = line ? (col ? `:${line}:${col}` : `:${line}`) : '';
      const target = `${resolvedFile}${location}`;

      if (!doNotEdit) {
        let throttleTimer: ReturnType<typeof setTimeout> | undefined;
        if (throttleMs > 0) {
          doNotEdit = true;
          throttleTimer = setTimeout(() => (doNotEdit = false), throttleMs);
        }
        try {
          console.warn(`Opening in editor: ${target}`);
          if (options?.launchEditor) {
            options.launchEditor(target);
          } else {
            const launchEditor = (await import('launch-editor')).default;
            launchEditor(target, undefined, (_file: string, errorMessage?: string) => {
              if (errorMessage) {
                console.error(`Failed to open editor: ${errorMessage}`);
              }
            });
          }
        } catch (e: any) {
          if (throttleTimer) {
            clearTimeout(throttleTimer);
          }
          doNotEdit = false;
          console.error(`Failed to open editor: ${e?.message ?? e}`);
          res.statusCode = 500;
          res.end();
          return;
        }
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/plain');
      res.end('opening in editor');
    } catch (e: any) {
      console.error(`Failed to open editor: ${e?.message ?? e}`);
      res.statusCode = 500;
      res.end();
    }
  };
};
