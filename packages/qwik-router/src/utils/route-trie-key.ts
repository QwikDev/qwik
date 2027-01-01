/**
 * Route trie metadata keys start with `_` (`_4`, `_W`, …), so static segments that start with `_`
 * are stored with an extra `_` to keep the two apart.
 */
export const escapeStaticTrieKey = (segment: string) =>
  segment.startsWith('_') ? '_' + segment : segment;

/** The URL segment for a static trie key, in the node's original spelling when it has one. */
export const unescapeStaticTrieKey = (key: string, node?: { _C?: string }) =>
  node?._C ?? (key.startsWith('_') ? key.slice(1) : key);

/** Whether a trie key is a static segment rather than metadata. */
export const isStaticTrieKey = (key: string) => !key.startsWith('_') || key.startsWith('__');

/** A route with a literal affix needs its own key beside the plain `_W` parameter. */
export const infixTrieKey = (prefix: string, suffix: string) =>
  `_V:${encodeURIComponent(prefix.toLowerCase())}:${encodeURIComponent(suffix.toLowerCase())}`;

export const isInfixTrieKey = (key: string) => key.startsWith('_V:');
