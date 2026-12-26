/** Qwik optimizer conventions for render contexts, display names and hashed symbols. */
export const QRL_COMPONENT_CONTEXT = 'component$';
export const QRL_COMPONENT_SUFFIX = '_component';
export const QRL_COMPONENT_MARKER = `${QRL_COMPONENT_SUFFIX}_`;

// Match Vite filesystem URLs without retaining absolute paths.
export function moduleTimingKey(path: string) {
  const normalized = path.replace(/^\/+/, '');
  const prime = BigInt(1099511628211);
  let hash = BigInt('14695981039346656037');
  for (let i = 0; i < normalized.length; i++) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(normalized.charCodeAt(i))) * prime);
  }
  return 'resource:' + hash.toString(16);
}
