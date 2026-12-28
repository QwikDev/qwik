import type { DeserializeContainer } from '../types';
import { QError, qError } from '../error/error';
import { TypeIds } from './constants';

/**
 * Preprocess the state data to:
 *
 * - Replace RootRef with the actual object
 * - Create a map for forward refs
 * - Create an array of indexes for initial QRLs
 *
 * Before:
 *
 * ```
 * 0 Object [
 *   String "foo"
 *   Object [
 *     String "shared"
 *     Number 1
 *   ]
 * ]
 * 1 Object [
 *   String "bar"
 *   RootRef 2
 * ]
 * 2 RootRef "0 1"
 * (59 chars)
 * ```
 *
 * After:
 *
 * ```
 * 0 Object [
 *   String "foo"
 *   RootRef 2
 * ]
 * 1 Object [
 *   String "bar"
 *   RootRef 2
 * ]
 * 2 Object [
 *   String "shared"
 *   Number 1
 * ]
 * (55 chars)
 * ```
 *
 * @param data - The state data to preprocess
 * @returns The preprocessed state data
 * @internal
 */

export function preprocessState(
  data: unknown[],
  container: DeserializeContainer,
  segmentId?: string,
  startIndex = 0
) {
  const iterator = preprocessStateIterator(data, container, startIndex);
  while (!iterator.next().done) {
    // Run synchronously for non-browser and non-container deserialization paths.
  }
}

export function* preprocessStateIterator(
  data: unknown[],
  container: DeserializeContainer,
  startIndex = 0
): Generator<void, void, void> {
  const isRootDeepRef = (type: TypeIds, value: unknown) => {
    return type === TypeIds.RootRef && typeof value === 'string' && value.indexOf(' ') !== -1;
  };

  const isForwardRefsMap = (type: TypeIds) => {
    return type === TypeIds.ForwardRefs;
  };

  const processRootRef = (index: number) => {
    const path = data[index + 1] as string;
    let object: unknown = data;
    let objectType: TypeIds = TypeIds.RootRef;
    let typeIndex = 0;
    let valueIndex = 0;
    let parent: unknown[] | null = null;
    let nextIndex = -1;

    // Large states hold thousands of paths, so read the digits without splitting.
    for (let i = 0; i <= path.length; i++) {
      const charCode = path.charCodeAt(i);
      if (charCode >= 48 && charCode <= 57) {
        nextIndex = (nextIndex < 0 ? 0 : nextIndex * 10) + charCode - 48;
        continue;
      }
      const isLast = i === path.length;
      if (!isLast && charCode !== 32) {
        throw qError(QError.invalidSerializedPayload, ['RootRef']);
      }
      const refIndex = nextIndex;
      nextIndex = -1;
      if (__EXPERIMENTAL__.pendingBoundary && objectType === TypeIds.Plain) {
        const references = container.$streamingObjectRefs$?.get(object as object);
        if (!references) {
          throw qError(QError.missingStreamingObjectRefs);
        }
        if (!Object.hasOwn(references, refIndex)) {
          throw qError(QError.invalidSerializedPayload, ['RootRef']);
        }
        object = references[refIndex];
        parent = null;
        continue;
      }
      typeIndex = checkedTypeIndex(object, refIndex);
      parent = object as unknown[];
      valueIndex = typeIndex + 1;

      const objectArray = object as unknown[];
      objectType = objectArray[typeIndex] as TypeIds;
      object = objectArray[valueIndex] as unknown[];

      if (objectType === TypeIds.RootRef) {
        const rootRef =
          typeof object === 'string' && /^[0-9]+$/.test(object) ? Number(object) : object;
        if (typeof rootRef !== 'number') {
          throw qError(QError.invalidSerializedPayload, ['RootRef']);
        }
        const rootRefTypeIndex = checkedTypeIndex(data, rootRef);
        if (isLast) {
          // Roots sharing one payload would each restore it again.
          data[index + 1] = rootRef;
          return;
        }
        objectType = data[rootRefTypeIndex] as TypeIds;
        object = data[rootRefTypeIndex + 1] as unknown[];
      }
    }

    if (parent) {
      parent[typeIndex] = TypeIds.RootRef;
      parent[valueIndex] = index / 2;
    }
    data[index] = objectType;
    data[index + 1] = object;
  };

  for (let i = startIndex; i < data.length; i += 2) {
    if (isRootDeepRef(data[i] as TypeIds, data[i + 1])) {
      processRootRef(i);
    } else if (isForwardRefsMap(data[i] as TypeIds)) {
      container.$forwardRefs$ = data[i + 1] as Array<number | string>;
    }
    yield;
  }
}

function checkedTypeIndex(array: unknown, position: number): number {
  if (
    !Array.isArray(array) ||
    array.length % 2 !== 0 ||
    !Number.isInteger(position) ||
    position < 0 ||
    position >= array.length / 2
  ) {
    throw qError(QError.invalidSerializedPayload, ['RootRef']);
  }
  return position * 2;
}
