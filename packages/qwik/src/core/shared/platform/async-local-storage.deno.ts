import { getAsyncLocalStorage as getNodeAsyncLocalStorage } from './async-local-storage';

/**
 * Deno's `node:async_hooks` `AsyncLocalStorage` when Node compatibility is available, otherwise a
 * minimal shim over the same Deno internal API. Returns `undefined` when both are unreachable,
 * matching the generic fallback's contract.
 *
 * The shim implements constructor without arguments, `enterWith`, `getStore`, `run`.
 *
 * @internal
 */
export const getAsyncLocalStorage = () =>
  getNodeAsyncLocalStorage() ?? (core ? AsyncLocalStorage : undefined);

interface AsyncVariable<T> {
  enter(value: T): unknown;
  get(): T | undefined;
}

interface DenoCore {
  setAsyncContext: (context: unknown) => void;
  AsyncVariable: new <T>() => AsyncVariable<T>;
}

function getDenoCore(): DenoCore | undefined {
  const deno = (globalThis as any).Deno;
  if (!deno) {
    return undefined;
  }
  const symbolInternal =
    typeof deno.internal === 'symbol'
      ? deno.internal
      : Object.getOwnPropertySymbols(deno).find((s) => String(s) === 'Symbol(Deno.internal)');
  const internal = symbolInternal ? deno[symbolInternal] : deno.internal;
  return internal?.core;
}

const core = getDenoCore();

class AsyncLocalStorage<T> {
  #v: AsyncVariable<T>;

  constructor() {
    if (!core) {
      throw new Error('Deno internal core is unreachable, this shim is unavailable');
    }
    this.#v = new core.AsyncVariable();
  }

  enterWith(store: T): void {
    this.#v.enter(store);
  }

  getStore(): T | undefined {
    return this.#v.get();
  }

  run<R>(store: T, callback: (...args: any[]) => R, ...args: any[]): R {
    const previous = this.#v.enter(store);
    try {
      return callback(...args);
    } finally {
      core!.setAsyncContext(previous);
    }
  }
}
