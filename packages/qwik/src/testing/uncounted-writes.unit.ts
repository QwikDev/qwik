import { createSignal } from '@qwik.dev/core';
import { describe, expect, it } from 'vitest';
import type { SignalImpl } from '../core/reactive-primitives/impl/signal-impl';
import { createStore, getStoreTarget } from '../core/reactive-primitives/impl/store';
import { StoreFlags } from '../core/reactive-primitives/types';
import { Fragment } from '../core/shared/jsx/jsx-runtime';
import { JSXNodeImpl } from '../core/shared/jsx/jsx-node';
import { createPropsProxy, type PropsProxy } from '../core/shared/jsx/props-proxy';
import { _fnSignal } from '../core/shared/qrl/inlined-fn';
import { inlinedQrl } from '../core/shared/qrl/qrl';
import { _VAR_PROPS } from '../core/shared/utils/constants';
import { takeUncountedWrites } from './uncounted-writes.unit-util';

describe('the check for uncounted writes', () => {
  const writeBetweenTwoCalls = (captures: unknown[], write: () => void) => {
    const handler = inlinedQrl(() => {}, 's_click', captures) as unknown as () => unknown;
    handler();
    write();
    handler();
    return takeUncountedWrites();
  };

  it('reports an object set straight into a signal: picked.$untrackedValue$ = { label } between two calls', () => {
    const picked = createSignal<object>({ label: 'a' }) as SignalImpl<object>;

    const reported = writeBetweenTwoCalls([picked], () => {
      // @ts-expect-error
      picked.$untrackedValue$ = { label: 'b' };
    });

    expect(reported).toEqual(['SignalImpl holds a new Object']);
  });

  it("reports an object set straight into a store's target: target.picked = { label } between two calls", () => {
    const store = createStore(null, { picked: { label: 'a' } }, StoreFlags.RECURSIVE);

    const reported = writeBetweenTwoCalls([store], () => {
      getStoreTarget(store)!.picked = { label: 'b' };
    });

    expect(reported).toEqual(['store holds a new Object']);
  });

  it("reports an object set straight into a component's props: varProps.item = { label } between two calls", () => {
    const props = createPropsProxy(
      new JSXNodeImpl(Fragment, { item: { label: 'a' } }, null, null, 0, null)
    ) as PropsProxy;

    const reported = writeBetweenTwoCalls([props], () => {
      props[_VAR_PROPS].item = { label: 'b' };
    });

    expect(reported).toEqual(['props holds a new Object']);
  });

  it("never runs a getter on a component's props: a prop defined as a getter that returns a new object is neither read nor reported", () => {
    let reads = 0;
    const varProps = Object.defineProperty({}, 'item', {
      enumerable: true,
      get: () => {
        reads++;
        return { label: 'a' };
      },
    });
    const props = createPropsProxy(new JSXNodeImpl(Fragment, varProps, null, null, 0, null));
    const handler = inlinedQrl(() => {}, 's_click', [props]) as unknown as () => unknown;
    reads = 0;

    handler();
    handler();

    expect(reads).toBe(0);
    expect(takeUncountedWrites()).toEqual([]);
  });

  it('reports nothing for a counted write: picked.value = { label } between two calls', () => {
    const picked = createSignal<object>({ label: 'a' });

    const reported = writeBetweenTwoCalls([picked], () => {
      picked.value = { label: 'b' };
    });

    expect(reported).toEqual([]);
  });

  it('reports nothing for an object changed in place: rows.value.push({ label }) between two calls', () => {
    const rows = createSignal<object[]>([{ label: 'a' }]);

    const reported = writeBetweenTwoCalls([rows], () => {
      rows.value.push({ label: 'b' });
    });

    expect(reported).toEqual([]);
  });

  it('reports nothing for a wrapped signal that computes a new object: a wrapped { active: on.value } read after on flips', () => {
    const on = createSignal(false);
    const wrapped = _fnSignal(
      (p0: { value: boolean }) => ({ active: p0.value }),
      [on],
      '(p0)=>({active:p0.value})'
    );
    expect(wrapped.value).toEqual({ active: false });

    const reported = writeBetweenTwoCalls([wrapped], () => {
      on.value = true;
      expect(wrapped.value).toEqual({ active: true });
    });

    expect(reported).toEqual([]);
  });
});
