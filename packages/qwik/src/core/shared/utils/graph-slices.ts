/** A bundle's name; graph names that don't match are route or layout keys */
export const isJSRegex = /\.[mc]?js$/;

/** What core, the eager bundles and the client entries reach */
export const BASE_GRAPH_SLICE_FILE = '@base.json';

/** Follows a name whose entry another slice the page loads holds */
export const ENTRY_ELSEWHERE_MARKER = -5;

/** What no other slice reaches, such as code behind a user `import()` */
export const REST_GRAPH_SLICE_FILE = '@rest.json';

/** The file of a route or layout key's slice, safe in URLs and on any filesystem. */
export const getGraphSliceFileName = (key: string) =>
  encodeURIComponent(key)
    // encodeURIComponent keeps these, but `~` is our escape and `*` is invalid on Windows
    .replace(/[~*]/g, (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%/g, '~') + '.json';

type SerializedGraph = (string | number)[];

/** Where each name's entry starts and ends in a serialized graph, in graph order. */
export const indexBundleGraph = (bundleGraph: SerializedGraph) => {
  const entries = new Map<string, { start: number; end: number }>();
  let i = 0;
  while (i < bundleGraph.length) {
    const start = i++;
    while (typeof bundleGraph[i] === 'number') {
      i++;
    }
    entries.set(bundleGraph[start] as string, { start, end: i });
  }
  return entries;
};

export type GraphIndex = ReturnType<typeof indexBundleGraph>;

/** Every name the roots reach through static and QRL edges. */
export const getReachableNames = (
  bundleGraph: SerializedGraph,
  entries: GraphIndex,
  roots: string[]
) => {
  const reached = new Set<string>();
  const stack = roots.filter((name) => entries.has(name));
  while (stack.length) {
    const name = stack.pop()!;
    if (reached.has(name)) {
      continue;
    }
    reached.add(name);
    const { start, end } = entries.get(name)!;
    for (let i = start + 1; i < end; i++) {
      const dep = bundleGraph[i] as number;
      if (dep >= 0) {
        stack.push(bundleGraph[dep] as string);
      }
    }
  }
  return reached;
};

/**
 * Serializes the entries of `names` in graph order, with their indices pointing inside the result.
 * An entry `elsewhere` holds is left out; where a kept entry points at it, only its name is
 * written.
 */
export const serializeGraphPart = (
  bundleGraph: SerializedGraph,
  entries: GraphIndex,
  names: Set<string>,
  elsewhere?: Set<string>
) => {
  const isElsewhere = (name: string) => !!elsewhere?.has(name);
  const written = new Set<string>();
  for (const name of names) {
    if (isElsewhere(name)) {
      continue;
    }
    written.add(name);
    const { start, end } = entries.get(name)!;
    for (let i = start + 1; i < end; i++) {
      const dep = bundleGraph[i] as number;
      // Callers pass every name a kept entry reaches, so only the others' names are added
      if (dep >= 0 && isElsewhere(bundleGraph[dep] as string)) {
        written.add(bundleGraph[dep] as string);
      }
    }
  }
  const kept = Array.from(entries).filter(([name]) => written.has(name));
  const positionInPart = new Map<number, number>();
  let position = 0;
  for (let k = 0; k < kept.length; k++) {
    const [name, { start, end }] = kept[k];
    positionInPart.set(start, position);
    position += isElsewhere(name) ? 2 : end - start;
  }
  const part: SerializedGraph = [];
  for (let k = 0; k < kept.length; k++) {
    const [name, { start, end }] = kept[k];
    part.push(name);
    if (isElsewhere(name)) {
      part.push(ENTRY_ELSEWHERE_MARKER);
      continue;
    }
    for (let i = start + 1; i < end; i++) {
      const dep = bundleGraph[i] as number;
      // Negative numbers are markers, kept as they are
      part.push(dep >= 0 ? positionInPart.get(dep)! : dep);
    }
  }
  return part;
};
