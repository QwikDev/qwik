import type {
  AsyncLocalStorage as NodeAsyncLocalStorage,
  AsyncLocalStorageOptions as NodeAsyncLocalStorageOptions,
} from 'node:async_hooks';

interface AsyncVariable<T> {
  enter(value: T): T;
  get(): T | undefined;
}

/** Box entered stores so an explicit `undefined` shadows the default value. */
interface StoreBox<T> {
  value: T;
}

interface DenoCore {
  getAsyncContext: () => unknown;
  setAsyncContext: (ctx: unknown) => void;
  AsyncVariable: new <T>() => AsyncVariable<T>;
}

// Dummy implementation in case globalThis.Deno is undefined, to avoid import failure.

class DummyAsyncVariable<T> implements AsyncVariable<T> {
  #value: T | undefined;
  enter(value: T): T {
    this.#value = value;
    return value;
  }
  get(): T | undefined {
    return this.#value;
  }
}

const DummyDenoCore: DenoCore = {
  getAsyncContext() {},
  setAsyncContext(_ctx) {},
  AsyncVariable: DummyAsyncVariable,
};

/** Return Deno internal core if reachable. */
function getDenoCore(): DenoCore {
  const deno = (globalThis as any).Deno;
  if (!deno) {
    return DummyDenoCore;
  }
  const symbolInternal =
    deno.internal ??
    Object.getOwnPropertySymbols(deno).find((s) => String(s) === 'Symbol(Deno.internal)');
  return deno[symbolInternal]?.core;
}

const core = getDenoCore();

/**
 * An AsyncLocalStorage shim using Deno internal API.
 *
 * If `globalThis.Deno` is undefined, this falls back to a dummy impl. Make sure to check it as
 * needed.
 */
export class AsyncLocalStorage<T> implements NodeAsyncLocalStorage<T> {
  readonly name: string = '';
  #defaultValue: T | undefined = undefined;
  #variable: AsyncVariable<StoreBox<T>> = new core.AsyncVariable();
  #disabled = false;

  constructor(options?: NodeAsyncLocalStorageOptions) {
    if (!options) {
      return;
    }
    this.#defaultValue = options.defaultValue;
    this.name = options.name ?? '';
  }

  static bind<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
    const snapshot = core.getAsyncContext();
    return (...args: A): R => {
      const previous = core.getAsyncContext();
      core.setAsyncContext(snapshot);
      try {
        return fn(...args);
      } finally {
        core.setAsyncContext(previous);
      }
    };
  }

  static snapshot(): <R>(fn: () => R) => R {
    const snapshot = core.getAsyncContext();
    return <R>(fn: () => R): R => {
      const previous = core.getAsyncContext();
      core.setAsyncContext(snapshot);
      try {
        return fn();
      } finally {
        core.setAsyncContext(previous);
      }
    };
  }

  getStore(): T | undefined {
    if (this.#disabled) {
      return undefined;
    }
    const box = this.#variable.get();
    return box === undefined ? this.#defaultValue : box.value;
  }

  run<R>(store: T, callback: (...args: unknown[]) => R, ...args: unknown[]): R {
    const previous = this.#variable.enter({ value: store });
    try {
      return callback(...args);
    } finally {
      core.setAsyncContext(previous);
    }
  }

  enterWith(store: T): void {
    this.#disabled = false;
    this.#variable.enter({ value: store });
  }

  exit<R>(callback: (...args: any[]) => R, ...args: unknown[]): R {
    return this.run(undefined as T, callback, ...args);
  }

  disable(): void {
    this.#disabled = true;
  }

  enable(): void {
    this.#disabled = false;
  }

  get enabled(): boolean {
    return !this.#disabled;
  }
}
