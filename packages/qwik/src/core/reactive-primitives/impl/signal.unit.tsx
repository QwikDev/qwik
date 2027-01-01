import { $, _wrapProp, isBrowser } from '@qwik.dev/core';
import { createDocument } from '@qwik.dev/core/testing';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { getDomContainer } from '../../client/dom-container';
import { vnode_newVirtual, vnode_setProp } from '../../client/vnode-utils';
import { JSXNodeImpl } from '../../shared/jsx/jsx-node';
import { createPropsProxy } from '../../shared/jsx/props-proxy';
import { implicit$FirstArg } from '../../shared/qrl/implicit_dollar';
import { inlinedQrl } from '../../shared/qrl/qrl';
import { createQRL, type QRLInternal } from '../../shared/qrl/qrl-class';
import { type QRL } from '../../shared/qrl/qrl.public';
import type { Container, HostElement } from '../../shared/types';
import { ELEMENT_SEQ } from '../../shared/utils/markers';
import { delay, retryOnPromise } from '../../shared/utils/promises';
import { invoke, newInvokeContext } from '../../use/use-core';
import { Task, TaskFlags } from '../../use/use-task';
import {
  createComputed$,
  createComputedQrl,
  createSerializer$,
  createSignal,
  type AsyncSignal,
  type ComputedSignal,
  type SerializerSignal,
  type Signal,
} from '../signal.public';
import { clearAllEffects } from '../cleanup';
import { getSubscriber } from '../subscriber';
import { EffectProperty, ComputedSignalFlags, StoreFlags } from '../types';
import type { ComputedSignalImpl } from './computed-signal-impl';
import type { SignalImpl } from './signal-impl';
import { getOrCreateStore } from './store';
import { WrappedSignalImpl } from './wrapped-signal-impl';

class Foo {
  constructor(public val: number = 0) {}
  update(val: number) {
    this.val = val;
  }
}

describe('signal types', () => {
  it('Signal<T>', () => () => {
    const signal = createSignal(1);
    expectTypeOf(signal).toEqualTypeOf<Signal<number>>();
  });
  it('ComputedSignal<T>', () => () => {
    const signal = createComputed$(() => 1);
    expectTypeOf(signal).toEqualTypeOf<ComputedSignal<number>>();
    const signal2 = createComputed$<number>(() => 1);
    expectTypeOf(signal2).toEqualTypeOf<ComputedSignal<number>>();
  });
  it('SerializerSignal<T, S>', () => () => {
    {
      const signal = createSerializer$({
        deserialize: () => new Foo(),
        serialize: (obj) => {
          expect(obj).toBeInstanceOf(Foo);
          return 1;
        },
      });
      expectTypeOf(signal).toEqualTypeOf<SerializerSignal<Foo>>();
      expectTypeOf(signal.value).toEqualTypeOf<Foo>();
    }
    {
      const stuff = createSignal(1);
      const signal = createSerializer$(() => ({
        deserialize: () => (isBrowser ? new Foo(stuff.value) : undefined),
        update: (foo) => {
          if (foo!.val !== stuff.value) {
            return;
          }
          foo!.update(stuff.value);
          return foo;
        },
      }));
      expectTypeOf(signal).toEqualTypeOf<SerializerSignal<undefined> | SerializerSignal<Foo>>();
      expectTypeOf(signal.value).toEqualTypeOf<Foo | undefined>();
    }
    {
      const signal = createSerializer$({
        // We have to specify the type here, sadly
        deserialize: (data?: number) => {
          expectTypeOf(data).toEqualTypeOf<number | undefined>();
          return new Foo();
        },
        serialize: (obj) => {
          expect(obj).toBeInstanceOf(Foo);
          return 1;
        },
      });
      expectTypeOf(signal).toEqualTypeOf<SerializerSignal<Foo>>();
      expectTypeOf(signal.value).toEqualTypeOf<Foo>();
    }
    {
      const signal = createSerializer$({
        deserialize: (data) => {
          expectTypeOf(data).toEqualTypeOf<number>();
          return new Foo();
        },
        initial: 3,
        serialize: (obj) => {
          expect(obj).toBeInstanceOf(Foo);
          return 1;
        },
      });
      expectTypeOf(signal).toEqualTypeOf<SerializerSignal<Foo>>();
      expectTypeOf(signal.value).toEqualTypeOf<Foo>();
    }
  });
  it('AsyncSignal<T>', () => async () => {
    const signal = createComputed$(() => Promise.resolve(42));
    expectTypeOf(signal).toEqualTypeOf<AsyncSignal<number>>();
    expectTypeOf(signal).toExtend<Signal<number>>();
    expectTypeOf(signal.trigger()).toEqualTypeOf<void>();
    expectTypeOf(await signal.promise()).toEqualTypeOf<void>();
    expectTypeOf(signal.value).toEqualTypeOf<number>();
    expectTypeOf(signal.pending).toEqualTypeOf<boolean>();
    expectTypeOf(signal).not.toHaveProperty('loading');
    expectTypeOf(signal.error).toEqualTypeOf<Error | undefined>();
    expectTypeOf(signal.untrackedValue).toEqualTypeOf<number>();
    expectTypeOf(signal.abort()).toEqualTypeOf<void>();
    expectTypeOf(signal.invalidate()).toEqualTypeOf<void>();
    expectTypeOf(signal.invalidate('info')).toEqualTypeOf<void>();
  });
});

describe('signal', () => {
  const log: any[] = [];
  const delayMap = new Map();
  let container: Container = null!;
  let task: Task | null = null;
  beforeEach(() => {
    log.length = 0;
    const document = createDocument({ html: '<html><body q:container="paused"></body></html>' });
    container = getDomContainer(document.body);
    task = null;
  });

  afterEach(async () => {
    delayMap.clear();
    await container.$renderPromise$;
    container = null!;
  });

  describe('primitive', () => {
    it('basic read operation', async () => {
      await withContainer(() => {
        const signal = createSignal(123);
        expect(signal.value).toEqual(123);
      });
    });

    it('basic subscription operation', async () => {
      await withContainer(async () => {
        const signal = createSignal(123);
        expect(signal.value).toEqual(123);
        effect$(() => log.push(signal.value));
        expect(log).toEqual([123]);
        signal.value++;
        expect(log).toEqual([123]);
        await flushSignals();
        expect(log).toEqual([123, 124]);
      });
    });
  });

  describe('computed', () => {
    it('should simulate lazy loaded QRLs', async () => {
      const qrl = delayQrl($(() => 'OK'));
      expect(qrl.resolved).not.toBeDefined();
      await qrl.resolve();
      expect(qrl.resolved).toBeDefined();
    });

    it('basic subscription operation', async () => {
      await withContainer(async () => {
        const a = createSignal(2) as Signal<number>;
        const b = createSignal(10) as Signal<number>;
        await retryOnPromise(() => {
          let signal!: Signal<number>;
          effect$(() => {
            signal =
              signal ||
              createComputedQrl(
                delayQrl(
                  $(() => {
                    return a.value + b.value;
                  })
                )
              );
            if (!log.length) {
              expect(signal.untrackedValue).toEqual(12);
            }
            log.push(signal.value); // causes subscription
          });
          expect(log).toEqual([12]);
          a.value = a.untrackedValue + 1;
          b.value = b.untrackedValue + 10;
          // effects must run async
          expect(log).toEqual([12]);
        });
        await flushSignals();
        expect(log).toEqual([12, 23]);
      });
    });

    it('should track when recomputing computed signal', async () => {
      await withContainer(async () => {
        const a = createSignal(true) as Signal<boolean>;
        const b = createSignal(true) as Signal<boolean>;
        let signal!: ComputedSignalImpl<boolean>;

        (globalThis as any).waitPromiseResolve = null;
        const waitPromise = new Promise<void>((resolve) => {
          (globalThis as any).waitPromiseResolve = resolve;
        });

        await retryOnPromise(() =>
          effect$(async () => {
            signal =
              signal ||
              createComputedQrl(
                delayQrl(
                  $(() => {
                    const val = a.value || b.value;
                    if (!val) {
                      // resolve promise after next macro task
                      setTimeout(() => {
                        (globalThis as any).waitPromiseResolve!();
                      });
                    }
                    return val;
                  })
                )
              );
            log.push(signal.value); // causes subscription
          })
        );
        expect(log).toEqual([true]);
        a.value = !a.untrackedValue;
        b.value = !b.untrackedValue;

        await waitPromise;
        expect(log).toEqual([true, false]);
      });
    });

    it('trigger', async () => {
      await withContainer(async () => {
        const obj = { count: 0 };
        const computed = createComputed$(() => {
          obj.count++;
          return obj;
        });
        expect(computed.value).toBe(obj);
        expect(obj.count).toBe(1);
        effect$(() => log.push(computed!.value.count));
        await flushSignals();
        expect(log).toEqual([1]);
        expect(obj.count).toBe(1);
        // mark dirty but value remains shallow same after calc
        (computed as ComputedSignalImpl<typeof obj>).$flags$ |= ComputedSignalFlags.INVALID;
        computed.value.count;
        await flushSignals();
        expect(log).toEqual([1]);
        expect(obj.count).toBe(2);
        // trigger notify
        computed.trigger();
        await flushSignals();
        expect(log).toEqual([1, 2]);
      });
    });
    describe('diamond', () => {
      it('recomputes each node once and never with stale sources', async () => {
        await withContainer(async () => {
          const a = createSignal(1);
          const computeLog: string[] = [];
          const b = createComputed$(() => {
            computeLog.push('b');
            return a.value * 2;
          });
          const c = createComputed$(() => {
            computeLog.push('c');
            return a.value * 3;
          });
          const d = createComputed$(() => {
            const sum = b.value + c.value;
            computeLog.push('d=' + sum);
            return sum;
          });
          effect$(() => log.push(d.value));
          expect(log).toEqual([5]);
          computeLog.length = 0;
          a.value = 2;
          expect(computeLog.sort()).toEqual(['b', 'c', 'd=10']);
          await flushSignals();
          expect(log).toEqual([5, 10]);
        });
      });

      it('recomputes a deep chain with a shortcut edge once', async () => {
        await withContainer(async () => {
          const a = createSignal(1);
          const computeLog: string[] = [];
          const b = createComputed$(() => a.value + 1);
          const c = createComputed$(() => b.value + 1);
          const d = createComputed$(() => {
            const sum = a.value + c.value;
            computeLog.push('d=' + sum);
            return sum;
          });
          effect$(() => log.push(d.value));
          expect(log).toEqual([4]);
          computeLog.length = 0;
          a.value = 2;
          expect(computeLog).toEqual(['d=6']);
          await flushSignals();
          expect(log).toEqual([4, 6]);
        });
      });

      it('skips plain signal sources while resolving a maybe-dirty node', async () => {
        await withContainer(async () => {
          const a = createSignal(1);
          const plain = createSignal(1);
          const computeLog: string[] = [];
          const c = createComputed$(() => a.value * 3);
          const d = createComputed$(() => {
            const sum = plain.value + c.value;
            computeLog.push('d=' + sum);
            return sum;
          });
          effect$(() => log.push(d.value));
          expect(log).toEqual([4]);
          computeLog.length = 0;
          a.value = 2;
          expect(computeLog).toEqual(['d=7']);
          await flushSignals();
          expect(log).toEqual([4, 7]);
        });
      });

      it('does not run effects when the recomputed value is unchanged', async () => {
        await withContainer(async () => {
          const a = createSignal(1);
          const computeLog: string[] = [];
          const c = createComputed$(() => {
            computeLog.push('c');
            return a.value > 5;
          });
          effect$(() => log.push(c.value));
          expect(log).toEqual([false]);
          computeLog.length = 0;
          a.value = 2;
          expect(computeLog).toEqual(['c']);
          await flushSignals();
          expect(log).toEqual([false]);
        });
      });

      it('recomputes a computed without subscribers lazily on read', async () => {
        await withContainer(() => {
          const a = createSignal(1);
          const computeLog: string[] = [];
          const b = createComputed$(() => {
            computeLog.push('b');
            return a.value * 2;
          });
          expect(b.value).toBe(2);
          computeLog.length = 0;
          a.value = 2;
          expect(computeLog).toEqual([]);
          expect(b.value).toBe(4);
          expect(computeLog).toEqual(['b']);
        });
      });

      it('recomputes once through two wrapped views of one signal', async () => {
        await withContainer(async () => {
          const a = createSignal(1);
          const readValue = (signal: Signal<number>) => signal.value;
          const left = new WrappedSignalImpl(container, readValue, [a], null);
          const right = new WrappedSignalImpl(container, readValue, [a], null);
          const computeLog: string[] = [];
          const d = createComputed$(() => {
            const sum = left.value + right.value;
            computeLog.push('d=' + sum);
            return sum;
          });
          effect$(() => log.push(d.value));
          expect(log).toEqual([2]);
          computeLog.length = 0;
          a.value = 2;
          expect(computeLog).toEqual(['d=4']);
          await flushSignals();
          expect(log).toEqual([2, 4]);
        });
      });

      it('caches a wrapped signal between untracked reads', async () => {
        await withContainer(() => {
          const a = createSignal(1);
          const reads = { count: 0 };
          const wrapped = new WrappedSignalImpl(
            container,
            (signal: Signal<number>) => {
              reads.count++;
              return signal.value;
            },
            [a],
            null
          );
          expect(wrapped.value).toBe(1);
          expect(wrapped.value).toBe(1);
          expect(reads.count).toBe(1);
          a.value = 2;
          expect(wrapped.value).toBe(2);
          expect(reads.count).toBe(2);
        });
      });
    });

    describe('wrapped', () => {
      it('should not re-wrap wrapped signal', () => {
        const signal = createSignal(1);
        const wrapped = _wrapProp(signal);
        expect(wrapped).toHaveProperty('value', 1);
        expect(wrapped).not.toBe(signal);
        const wrapped2 = _wrapProp(wrapped);
        expect(wrapped2).toBe(wrapped);
      });

      it('wraps a var value prop with one argument, like with the prop name', () => {
        const props = createPropsProxy(new JSXNodeImpl('div', { value: 1 }, null, null, 0, null));
        const wrapped = _wrapProp(props);
        expect(wrapped).toBeInstanceOf(WrappedSignalImpl);
        expect(wrapped).toHaveProperty('value', 1);
      });

      it('returns a const or signal value prop as is with one argument', () => {
        const signal = createSignal(1);
        const constProps = createPropsProxy(
          new JSXNodeImpl('div', null, { value: 1 }, null, 0, null)
        );
        const signalProps = createPropsProxy(
          new JSXNodeImpl('div', { value: signal }, null, null, 0, null)
        );
        expect(_wrapProp(constProps)).toBe(1);
        expect(_wrapProp(signalProps)).toBe(signal);
      });

      it('retries a hostless pull that first reads a lazy computed', async () => {
        await withContainer(async () => {
          const gate = createSignal(false);
          const error = createSignal(true);
          const isValid = createComputedQrl(delayQrl($(() => !error.value)));
          const disabled = createComputed$(() => !gate.value || !isValid.value);
          // no host, like a wrapped component prop
          const wrapped = new WrappedSignalImpl(
            container,
            (signal: Signal<boolean>) => signal.value,
            [disabled],
            null
          );
          effect$(() => log.push(wrapped.value));
          expect(log).toEqual([true]);

          // first read of isValid, whose QRL is not loaded yet
          gate.value = true;
          await delay(0);
          error.value = false;
          await flushSignals();
          expect(log).toEqual([true, false]);
        });
      });

      it('does not resubscribe a hostless pull whose consumer was cleaned up before its QRL resolved', async () => {
        await withContainer(async () => {
          const gate = createSignal(false);
          const error = createSignal(true);
          const isValid = createComputedQrl(delayQrl($(() => !error.value)));
          const disabled = createComputed$(() => !gate.value || !isValid.value);
          const wrapped = new WrappedSignalImpl(
            container,
            (signal: Signal<boolean>) => signal.value,
            [disabled],
            null
          );
          effect$(() => log.push(wrapped.value));

          // the pull throws while isValid's QRL loads
          gate.value = true;
          // the consuming component is cleaned up before the QRL resolves
          clearAllEffects(container, task!);
          await delay(0);

          const consumers = [...((disabled as ComputedSignalImpl<boolean>).$effects$ ?? [])].map(
            (effect) => effect.consumer
          );
          expect(consumers).not.toContain(wrapped);
        });
      });
    });
    describe('computed that reruns', () => {
      it.each(['signal', 'store'])(
        'GIVEN it reads one of two %s values WHEN it switches to the other THEN only that one reruns it',
        async (kind) => {
          await withContainer(async () => {
            const isFirst = createSignal(true);
            const values =
              kind === 'store'
                ? getOrCreateStore({ a: 1, b: 10 }, StoreFlags.RECURSIVE, container)
                : asProps({ a: createSignal(1), b: createSignal(10) });
            const runs: number[] = [];
            const chosen = createComputed$(() => {
              const value = isFirst.value ? values.a : values.b;
              runs.push(value);
              return value;
            }) as ComputedSignalImpl<number>;
            await retryOnPromise(() => {
              effect$(() => chosen.value);
            });

            isFirst.value = false;
            values.a = 2;
            values.b = 20;
            isFirst.value = true;
            values.b = 30;
            values.a = 3;
            expect(runs).toEqual([1, 10, 20, 2, 3]);
          });
        }
      );

      it('GIVEN it writes two signals it read WHEN it then reads another one THEN that one updates it', async () => {
        await withContainer(async () => {
          const first = createSignal(1);
          const second = createSignal(0);
          const extra = createSignal(10) as SignalImpl<number>;
          const other = createSignal(20);
          const chosen = createComputed$(() => {
            const isNegative = first.value < 0;
            const previous = second.value;
            if (isNegative) {
              first.value = 0;
              second.value = previous + 1;
            }
            // The runs that the writes start only read `other`
            return isNegative ? extra.value : other.value;
          }) as ComputedSignalImpl<number>;
          await retryOnPromise(() => {
            effect$(() => chosen.value);
          });
          first.value = -1;
          expect(chosen.$untrackedValue$).toBe(10);
          expect(extra.$effects$?.size).toBe(1);
          extra.value = 11;
          expect(chosen.value).toBe(20);
        });
      });

      /** Reads and writes signals like the properties of a store. */
      function asProps({ a, b }: { a: Signal<number>; b: Signal<number> }) {
        return {
          get a() {
            return a.value;
          },
          set a(value) {
            a.value = value;
          },
          get b() {
            return b.value;
          },
          set b(value) {
            b.value = value;
          },
        };
      }
    });
    describe('computed whose source computed fails to load', () => {
      it.each([
        { failedWrites: 1, depth: 1 },
        { failedWrites: 2, depth: 1 },
        { failedWrites: 2, depth: 2 },
      ])(
        'GIVEN $depth computed(s) after it WHEN the load fails for $failedWrites write(s) THEN the next write updates the last one',
        async ({ failedWrites, depth }) => {
          await withContainer(async () => {
            const { source, price, network, errors } = createLazyPrice();
            let last = price;
            for (let i = 0; i < depth; i++) {
              const previous = last;
              last = createComputed$(() => previous.value + 1) as ComputedSignalImpl<number>;
            }
            await watch(last);
            network.goOffline();
            for (let i = 0; i < failedWrites; i++) {
              source.value++;
              await delay(1);
            }
            expect(errors).toHaveLength(failedWrites);

            network.online = true;
            source.value++;
            await delay(1);
            expect(last.$untrackedValue$).toBe(source.untrackedValue * 2 + depth);
          });
        }
      );

      describe('GIVEN a computed that reads it and a signal', () => {
        it.each([
          { first: 'the signal', depth: 1 },
          { first: 'the signal', depth: 2 },
          { first: 'the computed', depth: 1 },
          { first: 'the computed', depth: 2 },
        ])(
          'GIVEN it reads $first first, $depth computed(s) deep WHEN the load fails after both change THEN the next write updates the last one',
          async ({ first, depth }) => {
            await withContainer(async () => {
              const { source, price, network, errors } = createLazyPrice();
              const shipping = createSignal(10);
              let last = createComputed$(() =>
                first === 'the signal' ? shipping.value + price.value : price.value + shipping.value
              ) as ComputedSignalImpl<number>;
              if (depth === 2) {
                const total = last;
                last = createComputed$(() => total.value) as ComputedSignalImpl<number>;
              }
              await watch(last);
              network.goOffline();
              source.value++;
              await delay(1);
              shipping.value++;
              await delay(1);
              expect(errors).toHaveLength(2);

              network.online = true;
              source.value++;
              await delay(1);
              expect(last.$untrackedValue$).toBe(source.untrackedValue * 2 + 11);
            });
          }
        );
      });

      describe('GIVEN a computed that reads it before a signal or a store', () => {
        it.each([
          { kind: 'signal', depth: 1 },
          { kind: 'signal', depth: 2 },
          { kind: 'store', depth: 1 },
          { kind: 'store', depth: 2 },
        ])(
          'GIVEN a $kind, $depth computed(s) deep WHEN the load fails THEN a write to only the $kind updates the last one',
          async ({ kind, depth }) => {
            await withContainer(async () => {
              const { source, price, network, errors } = createLazyPrice();
              const shipping =
                kind === 'signal'
                  ? createSignal(10)
                  : getOrCreateStore({ value: 10 }, StoreFlags.RECURSIVE, container);
              let last = createComputed$(
                () => price.value + shipping.value
              ) as ComputedSignalImpl<number>;
              if (depth === 2) {
                const total = last;
                last = createComputed$(() => total.value) as ComputedSignalImpl<number>;
              }
              await watch(last);
              network.goOffline();
              source.value++;
              await delay(1);
              shipping.value++;
              await delay(1);
              expect(errors).toHaveLength(2);

              network.online = true;
              shipping.value++;
              await delay(1);
              expect(last.$untrackedValue$).toBe(source.untrackedValue * 2 + 12);
            });
          }
        );
      });

      it('GIVEN 2 computeds after it that read one signal WHEN it changes after the load failed THEN the last one is pulled once per source', async () => {
        await withContainer(async () => {
          const { source, price, network } = createLazyPrice();
          const shipping = createSignal(10);
          const total = createComputed$(() => shipping.value + price.value);
          const last = createComputed$(
            () => shipping.value + total.value
          ) as ComputedSignalImpl<number>;
          await watch(last);
          network.goOffline();
          source.value++;
          await delay(1);
          shipping.value++;
          await delay(1);

          // Once for `shipping` and once for `total`
          const pull = vi.spyOn(last, '$pull$');
          shipping.value++;
          await delay(1);
          expect(pull).toHaveBeenCalledTimes(2);
        });
      });

      describe('GIVEN a computed that reads it only while a signal is true', () => {
        it('WHEN its first read fails to load THEN the next write updates it', async () => {
          await withContainer(async () => {
            const { source, price, network } = createLazyPrice();
            const isShown = createSignal(false);
            const shown = createComputed$(() =>
              isShown.value ? price.value : 0
            ) as ComputedSignalImpl<number>;
            await retryOnPromise(() => price.value);
            await watch(shown);
            network.goOffline();
            source.value++;
            isShown.value = true;
            await delay(1);
            expect(shown.$untrackedValue$).toBe(0);

            network.online = true;
            source.value++;
            await delay(1);
            expect(shown.$untrackedValue$).toBe(source.untrackedValue * 2);
          });
        });

        it('WHEN the signal is false again before the load fails THEN it stays unsubscribed', async () => {
          await withContainer(async () => {
            const { price, network } = createLazyPrice();
            const isShown = createSignal(false);
            const shown = createComputed$(() =>
              isShown.value ? price.value : 0
            ) as ComputedSignalImpl<number>;
            await watch(shown);
            network.goOffline();
            isShown.value = true;
            isShown.value = false;
            await delay(1);
            expect(shown.$untrackedValue$).toBe(0);
            expect(price.$effects$?.size ?? 0).toBe(0);
          });
        });
      });

      /** A computed whose code can fail to load, as on a resumed page that goes offline. */
      function createLazyPrice() {
        const errors: unknown[] = [];
        container.handleError = (error) => errors.push(error);
        const source = createSignal(1);
        const load = async () => {
          if (!network.online) {
            throw new Error('offline');
          }
          return { price: () => source.value * 2 };
        };
        const priceQrl = createQRL('price.js', 'price', null, load);
        const network = {
          online: true,
          goOffline() {
            network.online = false;
            priceQrl.resolved = undefined;
            priceQrl.$lazy$.$ref$ = null;
          },
        };
        const price = createComputedQrl(priceQrl as any) as ComputedSignalImpl<number>;
        return { source, price, network, errors };
      }

      /** Subscribes without reading, so that only the computeds have a load to retry. */
      async function watch(signal: ComputedSignalImpl<number>) {
        await retryOnPromise(() => signal.value);
        await retryOnPromise(() => {
          effect$(() => signal.$subscribe$());
        });
      }
    });
    // Async signal tests are in async-signal.unit.tsx
  });
  ////////////////////////////////////////

  function withContainer<T>(fn: () => T): T {
    const ctx = newInvokeContext();
    ctx.$container$ = container;
    return invoke(ctx, fn);
  }

  async function flushSignals() {
    await container.$renderPromise$;
  }

  /** Simulates the QRLs being lazy loaded once per test. */
  function delayQrl<T>(qrl: QRL<() => T>): QRLInternal<() => T> {
    const iQrl = qrl as QRLInternal<() => T>;
    const hash = iQrl.$symbol$;
    let delayQrl = delayMap.get(hash);
    if (!delayQrl) {
      // console.log('DELAY', hash);
      delayQrl = inlinedQrl(
        Promise.resolve(iQrl.resolve()),
        'd_' + iQrl.$symbol$,
        iQrl.$captures$ as any
      ) as any;
      delayMap.set(hash, delayQrl);
    }
    return delayQrl;
  }

  function effectQrl(fnQrl: QRL<() => void>) {
    const qrl = fnQrl as QRLInternal<() => void>;
    const element: HostElement = vnode_newVirtual();
    task = task || new Task(TaskFlags.TASK, 0, element, fnQrl as QRLInternal, null);
    vnode_setProp(element, ELEMENT_SEQ, [task]);
    if (!qrl.resolved) {
      throw qrl.resolve();
    } else {
      const ctx = newInvokeContext();
      ctx.$container$ = container;
      ctx.$effectSubscriber$ = getSubscriber(task, EffectProperty.COMPONENT);
      return invoke(ctx, qrl.getFn(ctx));
    }
  }

  const effect$ = /*#__PURE__*/ implicit$FirstArg(effectQrl);
});
