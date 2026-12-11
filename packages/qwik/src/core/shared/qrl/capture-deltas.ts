export const parseRootDeltas = (text: string, start = 0, previous?: number): number[] => {
  const ids: number[] = [];
  let from = start;
  for (let i = start; i <= text.length; i++) {
    if (i === text.length || text.charCodeAt(i) === 32) {
      if (i > from) {
        const delta = Number(text.slice(from, i));
        previous = previous === undefined ? delta : previous + delta;
        ids.push(previous);
      }
      from = i + 1;
    }
  }
  return ids;
};

export type QrlTextParts = { $chunkRootId$: number; $symbolRootId$: number; $capturesAt$: number };

export const splitQrlText = (text: string): QrlTextParts | null => {
  const firstHash = text.indexOf('#');
  if (firstHash === -1) {
    return null;
  }
  const secondHash = text.indexOf('#', firstHash + 1);
  const symbolEnd = secondHash === -1 ? text.length : secondHash;
  const chunkRootId = Number(text.slice(0, firstHash));
  return {
    $chunkRootId$: chunkRootId,
    $symbolRootId$: chunkRootId + Number(text.slice(firstHash + 1, symbolEnd)),
    $capturesAt$: symbolEnd + 1,
  };
};

export const qrlCaptureRootIds = (text: string): number[] => {
  const parts = splitQrlText(text);
  return parts
    ? parseRootDeltas(text, parts.$capturesAt$, parts.$symbolRootId$)
    : parseRootDeltas(text);
};
