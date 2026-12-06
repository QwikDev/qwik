import type { AsyncLocalStorage } from 'node:async_hooks';
import { AsyncLocalStorage as DenoAsyncLocalStorage } from './async-local-storage.deno';

type ProcessWithBuiltins = {
  getBuiltinModule?: (id: string) => unknown;
};

/** @internal */
export const getAsyncLocalStorage = () => {
  const process = (globalThis as { process?: ProcessWithBuiltins }).process;
  if (!process && Object.hasOwn(globalThis, 'Deno')) {
    return DenoAsyncLocalStorage as new <T>() => AsyncLocalStorage<T>;
  }
  return (
    process?.getBuiltinModule?.('node:async_hooks') as
      | { AsyncLocalStorage?: new <T>() => AsyncLocalStorage<T> }
      | undefined
  )?.AsyncLocalStorage;
};
