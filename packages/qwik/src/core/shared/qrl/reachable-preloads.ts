import type { ComputedSignalImpl } from '../../reactive-primitives/impl/computed-signal-impl';
import type { SignalImpl } from '../../reactive-primitives/impl/signal-impl';
import type { WrappedSignalImpl } from '../../reactive-primitives/impl/wrapped-signal-impl';
import { getStoreTarget } from '../../reactive-primitives/impl/store';
import { isPropsProxy } from '../jsx/props-proxy';
import { loadingHolder } from '../serdes/inflate';
import { fastSkipSerialize } from '../serdes/verify';
import { Brand, hasBrand } from '../utils/brand';
import { _CONST_PROPS, _VAR_PROPS } from '../utils/constants';
import { isObject, isSerializableObject } from '../utils/types';

const SKIPPED_BRANDS =
  Brand.Task |
  Brand.JSXNode |
  Brand.SubscriptionData |
  Brand.VNode |
  Brand.DomContainer |
  Brand.StoreHandler |
  Brand.EffectSubscription |
  Brand.SubscriptionPatch |
  Brand.SerializationBackRef;

export const waitForReachablePreloads = (
  values: readonly unknown[] | null | undefined,
  moreValues?: readonly unknown[]
): Promise<unknown> | undefined => {
  const pending: unknown[] = [];
  const pushValues = (values: readonly unknown[] | null | undefined) => {
    if (values) {
      for (let i = 0; i < values.length; i++) {
        pending.push(values[i]);
      }
    }
  };
  pushValues(values);
  pushValues(moreValues);

  const visited = new Set<object>();
  const loads: Promise<unknown>[] = [];
  while (pending.length) {
    const value = pending.pop();
    if (!isObject(value) || visited.has(value)) {
      continue;
    }
    visited.add(value);
    if (fastSkipSerialize(value) || hasBrand(value, SKIPPED_BRANDS)) {
      continue;
    }

    if (hasBrand(value, Brand.Signal)) {
      if (hasBrand(value, Brand.ComputedSignal) && !hasBrand(value, Brand.AsyncSignal)) {
        const load = loadingHolder.preloads.get(value);
        if (load) {
          loads.push(load);
        }
        const captures = (value as ComputedSignalImpl<unknown>).$computeQrl$?.$captures$;
        if (Array.isArray(captures)) {
          pushValues(captures);
        }
      } else if (hasBrand(value, Brand.WrappedSignal)) {
        pushValues((value as WrappedSignalImpl<unknown>).$args$);
      }
      pending.push((value as SignalImpl<unknown>).$untrackedValue$);
      continue;
    }

    const storeTarget = getStoreTarget(value);
    if (storeTarget) {
      pending.push(storeTarget);
    } else if (isPropsProxy(value)) {
      pending.push(value[_VAR_PROPS], value[_CONST_PROPS]);
    } else if (Array.isArray(value)) {
      pushValues(value);
    } else if (value instanceof Map) {
      Map.prototype.forEach.call(value, (entry, key) => {
        pending.push(key, entry);
      });
    } else if (value instanceof Set) {
      Set.prototype.forEach.call(value, (entry) => {
        pending.push(entry);
      });
    } else if (isSerializableObject(value)) {
      const keys = Object.keys(value);
      for (let i = 0; i < keys.length; i++) {
        const field = Object.getOwnPropertyDescriptor(value, keys[i]);
        if (field && 'value' in field) {
          pending.push(field.value);
        }
      }
    }
  }
  return loads.length > 1 ? Promise.all(loads) : loads[0];
};
