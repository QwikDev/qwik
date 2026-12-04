export interface ApiDeclaration {
  /** The API report it comes from, such as `qwik.core`. */
  entry: string;
  name: string;
  text: string;
  /** Absent when its entry point's published types leave the name out. */
  importPath?: string;
}

/** The module each API report's declarations import from; null for none. */
export const importPaths: Record<string, string | null> = {
  'qwik.build': '@qwik.dev/core/build',
  'qwik.core': '@qwik.dev/core',
  'qwik.insights': '@qwik.dev/core/insights',
  'qwik.insights.vite': '@qwik.dev/core/insights/vite',
  'qwik.optimizer': '@qwik.dev/core/optimizer',
  'qwik.serializer': '@qwik.dev/core/internal/serializer',
  'qwik.server': '@qwik.dev/core/server',
  'qwik.testing': '@qwik.dev/core/testing',
  'qwik.worker': '@qwik.dev/core/worker',
  'qwik-router.runtime': '@qwik.dev/router',
  'qwik-router.buildtime': '@qwik.dev/router/vite',
  'qwik-router.ssg': '@qwik.dev/router/static',
  'qwik-router.service-worker': null,
  'middleware.aws-lambda': '@qwik.dev/router/middleware/aws-lambda',
  'middleware.azure-swa': '@qwik.dev/router/middleware/azure-swa',
  'middleware.bun': '@qwik.dev/router/middleware/bun',
  'middleware.cloudflare-pages': '@qwik.dev/router/middleware/cloudflare-pages',
  'middleware.deno': '@qwik.dev/router/middleware/deno',
  'middleware.firebase': '@qwik.dev/router/middleware/firebase',
  'middleware.netlify-edge': '@qwik.dev/router/middleware/netlify-edge',
  'middleware.node': '@qwik.dev/router/middleware/node',
  'middleware.request-handler': '@qwik.dev/router/middleware/request-handler',
  'middleware.vercel-edge': '@qwik.dev/router/middleware/vercel-edge',
  'adapter.azure-swa': '@qwik.dev/router/adapters/azure-swa/vite',
  'adapter.bun-server': '@qwik.dev/router/adapters/bun-server/vite',
  'adapter.cloud-run': '@qwik.dev/router/adapters/cloud-run/vite',
  'adapter.cloudflare-pages': '@qwik.dev/router/adapters/cloudflare-pages/vite',
  'adapter.deno-server': '@qwik.dev/router/adapters/deno-server/vite',
  'adapter.netlify-edge': '@qwik.dev/router/adapters/netlify-edge/vite',
  'adapter.node-server': '@qwik.dev/router/adapters/node-server/vite',
  'adapter.shared': '@qwik.dev/router/adapters/shared/vite',
  'adapter.ssg': '@qwik.dev/router/adapters/static/vite',
  'adapter.vercel-edge': '@qwik.dev/router/adapters/vercel-edge/vite',
};

/** Hand-kept export lists under `packages/`; names they omit import from `unlisted`. */
export const typeLists: Record<string, { file: string; unlisted: string | null }> = {
  'qwik.core': { file: 'qwik/public.d.ts', unlisted: '@qwik.dev/core/internal' },
  'qwik.server': { file: 'qwik/server.d.ts', unlisted: null },
};

/** Entry points whose published types drop @alpha and @internal declarations. */
export const betaTrimmed: ReadonlySet<string> = new Set(['qwik-router.runtime']);

/** `const enum` comes first, or `enum` would be read as the name. */
const declaredName =
  /^(export\s+)?(?:declare\s+)?(?:abstract\s+)?(?:const\s+enum|const|let|var|function|class|interface|type|enum|namespace)\s+([A-Za-z_$][\w$]*)/m;
const exportClause = /^export(?:\s+type)?\s*\{([^}]*)\}/gm;
const identifier = /^[A-Za-z_$][\w$]*$/;
/** API Extractor's warnings, with the bare comment line after one. */
const warning = /^[ \t]*\/\/ Warning: .*\n(?:[ \t]*\/\/\n)?/gm;
/** Members carry indented tags; only the declaration's own tag counts. */
const releaseTag = /^\/\/\s*@(alpha|beta|internal|public)\b/m;

export const isInternal = (text: string): boolean => text.match(releaseTag)?.[1] === 'internal';

/** Maps each name that `export { ... }` clauses export to its local name. */
export function exportedNames(source: string): Map<string, string> {
  const names = new Map<string, string>();
  for (const [, clause] of source.replace(/\/\/.*$/gm, '').matchAll(exportClause)) {
    for (const item of clause.split(',')) {
      const [local, exported = local] = item
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/);
      if (identifier.test(local) && identifier.test(exported)) {
        names.set(exported, local);
      }
    }
  }
  return names;
}

/** Splits a report into declarations; `listed` holds its `typeLists` file's exports. */
export function parseApiReport(
  entry: string,
  markdown: string,
  listed?: ReadonlySet<string>
): ApiDeclaration[] {
  if (!Object.hasOwn(importPaths, entry)) {
    throw new Error(`No import path declared for API report "${entry}". Add one to importPaths.`);
  }
  const typeList = typeLists[entry];
  if (typeList && !listed) {
    throw new Error(`API report "${entry}" needs the names ${typeList.file} exports.`);
  }
  // Windows checkouts may convert the report to CRLF.
  const block = markdown.replaceAll('\r\n', '\n').match(/```ts\n([\s\S]*?)\n```/);
  if (!block) {
    throw new Error(`API report "${entry}" has no declaration block.`);
  }
  const importPathOf = (name: string, text: string) => {
    const tag = text.match(releaseTag)?.[1];
    if (betaTrimmed.has(entry) && (tag === 'alpha' || tag === 'internal')) {
      return null;
    }
    return typeList && !listed?.has(name) ? typeList.unlisted : importPaths[entry];
  };
  const declaration = (name: string, text: string): ApiDeclaration => {
    const importPath = importPathOf(name, text);
    return { entry, name, text, ...(importPath ? { importPath } : {}) };
  };
  const chunks = block[1]
    .replace(warning, '')
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((text) => {
      const [, exportKeyword, name] = text.match(declaredName) ?? [];
      return { text, name, exported: !!exportKeyword };
    });
  const locals = new Map<string, string[]>();
  for (const { text, name, exported } of chunks) {
    if (name && !exported) {
      locals.set(name, [...(locals.get(name) ?? []), text]);
    }
  }
  return chunks.flatMap(({ text, name, exported }) => [
    ...(name && exported ? [declaration(name, text)] : []),
    // A clause exports a local declaration, often renamed, or re-exports another module's.
    ...[...exportedNames(text)].flatMap(([exportedName, local]) =>
      (locals.get(local) ?? [text]).map((source) =>
        declaration(exportedName, source === text ? text : `${source}\n${text}`)
      )
    ),
  ]);
}
