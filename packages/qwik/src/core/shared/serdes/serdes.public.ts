import { assertTrue } from '../error/assert';
import type { DeserializeContainer } from '../types';
import { BinaryStateReader, isBinaryState } from './binary-state';
import { qTest } from '../utils/qdev';
import { toRootId } from './allocate';
import { wrapBinaryPayloadProxy, wrapDeserializerProxy } from './deser-proxy';
import { eagerDeserializeStateIterator } from './inflate';
import { preprocessState } from './preprocess-state';
import { isDev } from '@qwik.dev/core/build';
import {
  createYieldingIteratorState,
  scheduleYieldingIterator,
} from '../../client/yielding-iterator';

/**
 * Deserialize data from string.
 *
 * @param rawStateData - Data to deserialize
 * @param isRequestData - Whether a client sent the data, so that nothing in it may run code
 * @internal
 */

export async function _deserialize<T>(
  rawStateData: string,
  isRequestData: boolean = false
): Promise<T> {
  if (rawStateData == null) {
    throw new Error('No state data to deserialize');
  }
  if (__EXPERIMENTAL__.binaryState && (!qTest || isBinaryState(rawStateData))) {
    return deserializeBinary<T>(rawStateData, isRequestData);
  }
  const stateData = JSON.parse(rawStateData);
  if (
    !Array.isArray(stateData) ||
    stateData.length < 2 ||
    stateData.length % 2 !== 0 ||
    typeof stateData[0] !== 'number'
  ) {
    throw new Error('Invalid state data');
  }

  const state = Array(stateData.length / 2);
  const container = createBaseDeserializeContainer(stateData, () => state);
  container.$state$ = state;
  container.$isRequestData$ = isRequestData;
  await runDeserializeIterator(eagerDeserializeStateIterator(container, stateData, state));
  return state[0] as T;
}

const deserializeBinary = async <T>(stateScript: string, isRequestData: boolean): Promise<T> => {
  if (!isBinaryState(stateScript)) {
    throw new Error('Invalid state data');
  }
  const reader = new BinaryStateReader(stateScript);
  const container: DeserializeContainer = {
    $isRequestData$: isRequestData,
    $getObjectById$: (id: number | string) => getObjectById(id, state),
    $getForwardRef$: (id: number | string) => reader.$forwardRefs$?.[Number(id)],
    getSyncFn: (_: number) => () => {},
    $storeProxyMap$: new WeakMap(),
    element: null,
    $forwardRefs$: reader.$forwardRefs$,
  };
  if (reader.$rootEnds$.length === 0) {
    throw new Error('Invalid state data');
  }
  const [state, restoringFirstRoot] = wrapBinaryPayloadProxy(container as any, reader);
  return (await runDeserializeIterator(restoringFirstRoot)) as T;
};

const runDeserializeIterator = <T>(iterator: Generator<void, T, void>): Promise<T> => {
  return new Promise<T>((resolve, reject) => {
    const state = createYieldingIteratorState(iterator, resolve, reject);
    scheduleYieldingIterator(state);
  });
};

export function getObjectById(id: number | string, stateData: unknown[]): unknown {
  id = toRootId(id);
  isDev && assertTrue(id < stateData.length, `Invalid reference ${id} >= ${stateData.length}`);
  return stateData[id];
}

/** @internal */
export function _createDeserializeContainer(stateData: unknown[]): DeserializeContainer {
  // eslint-disable-next-line prefer-const
  let state: unknown[];
  const container = createBaseDeserializeContainer(stateData, () => state);
  state = wrapDeserializerProxy(container as any, stateData);
  container.$state$ = state;
  return container;
}

function createBaseDeserializeContainer(
  stateData: unknown[],
  getState: () => unknown[]
): DeserializeContainer {
  const container: DeserializeContainer = {
    $getObjectById$: (id: number | string) => getObjectById(id, getState()),
    $getForwardRef$: (id: number | string) => container.$forwardRefs$?.[Number(id)],
    getSyncFn: (_: number) => {
      const fn = () => {};
      return fn;
    },
    $storeProxyMap$: new WeakMap(),
    element: null,
    $forwardRefs$: null,
  };
  preprocessState(stateData, container);
  return container;
}
