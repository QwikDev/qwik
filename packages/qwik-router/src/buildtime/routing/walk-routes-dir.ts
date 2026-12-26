import fs from 'node:fs';
import { basename, join } from 'node:path';
import type { BuildTrieNode } from '../types';
import { normalizePath } from '../../utils/fs';
import { getSourceFile } from './source-file';

/**
 * Parse a directory name into a trie key + optional param metadata.
 *
 * - `(group)` → pathless group node (returns null key, stored with original name)
 * - `[slug]` → `{ key: '_W', paramName: 'slug' }`
 * - `[...rest]` → `{ key: '_A', paramName: 'rest' }`
 * - `pre[slug]post` → `{ key: '_W', paramName: 'slug', prefix: 'pre', suffix: 'post' }`
 * - `blog` → `{ key: 'blog' }` (lowercased)
 */
export function parseDirName(name: string): {
  key: string | null;
  paramName?: string;
  prefix?: string;
  suffix?: string;
} {
  // Group layout: (name) — merge into parent
  if (name.startsWith('(') && name.endsWith(')')) {
    return { key: null };
  }

  // Rest param: [...name]
  const restMatch = /^\[\.\.\.([\w-]+)\]$/.exec(name);
  if (restMatch) {
    return { key: '_A', paramName: restMatch[1] };
  }

  // Param or infix param: [name] or pre[name]post
  const paramMatch = /^(.*?)\[([\w-]+)\](.*?)$/.exec(name);
  if (paramMatch) {
    return {
      key: '_W',
      paramName: paramMatch[2],
      prefix: paramMatch[1] || undefined,
      suffix: paramMatch[3] || undefined,
    };
  }

  // Static segment (lowercased)
  return { key: name.toLowerCase() };
}

/** Whether a trie key is a group directory name like `(common)`. */
export const isGroupKey = (key: string) => key.startsWith('(');

/** The pathless group children, in the order the generated routes list them. */
export const getGroups = (node: BuildTrieNode) =>
  [...node.children]
    .filter(([key]) => isGroupKey(key))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, group]) => group);

/** Walk the routes directory and return a BuildTrieNode with trie keys. */
export async function walkRoutes(routesDir: string): Promise<BuildTrieNode> {
  const dirPath = normalizePath(routesDir);
  const root: BuildTrieNode = {
    _files: [],
    children: new Map(),
  };
  await walkRouteDir(root, dirPath);
  return root;
}

async function walkRouteDir(node: BuildTrieNode, dirPath: string) {
  // Sorted and pushed in that order so the trie never depends on readdir or stat completion order.
  const dirItemNames = (await fs.promises.readdir(dirPath)).sort();
  const dirItems = await Promise.all(
    dirItemNames.map(async (itemName) => {
      const itemPath = normalizePath(join(dirPath, itemName));
      const stat = await fs.promises.stat(itemPath);
      return { itemName, itemPath, isDirectory: stat.isDirectory() };
    })
  );

  const childWalks: Promise<void>[] = [];
  for (const { itemName, itemPath, isDirectory } of dirItems) {
    if (isDirectory) {
      childWalks.push(walkRouteDir(getOrCreateChildNode(node, itemName), itemPath));
      continue;
    }
    const sourceFileName = getSourceFile(itemName);
    if (sourceFileName !== null) {
      node._files.push({
        ...sourceFileName,
        fileName: itemName,
        filePath: itemPath,
        dirName: basename(dirPath),
        dirPath: normalizePath(dirPath),
      });
    }
  }
  await Promise.all(childWalks);
}

function getOrCreateChildNode(node: BuildTrieNode, dirName: string): BuildTrieNode {
  const parsed = parseDirName(dirName);
  // A group directory keeps its `(name)` key so its layout scopes to the group.
  const key = parsed.key ?? dirName;
  const existing = node.children.get(key);
  if (existing) {
    return existing;
  }
  const child: BuildTrieNode = {
    _files: [],
    children: new Map(),
  };
  if (parsed.paramName) {
    child._P = parsed.paramName;
  }
  if (parsed.prefix) {
    child._0 = parsed.prefix;
  }
  if (parsed.suffix) {
    child._9 = parsed.suffix;
  }
  node.children.set(key, child);
  return child;
}
