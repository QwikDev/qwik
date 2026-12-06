/** The root ids in `text` from `start`: each is a distance from the one before, or from `previous`. */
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

/** The root ids a QRL captures, from `chunkRoot#symbolDelta#captureDeltas` or bare deltas. */
export const qrlCaptureRootIds = (text: string): number[] => {
  const firstHash = text.indexOf('#');
  if (firstHash === -1) {
    return parseRootDeltas(text);
  }
  const secondHash = text.indexOf('#', firstHash + 1);
  return parseRootDeltas(
    text,
    secondHash + 1,
    Number(text.slice(0, firstHash)) + Number(text.slice(firstHash + 1, secondHash))
  );
};
