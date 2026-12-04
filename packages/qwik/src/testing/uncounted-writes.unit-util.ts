import type { SignalImpl } from '../core/reactive-primitives/impl/signal-impl';
import { getStoreTarget } from '../core/reactive-primitives/impl/store';
import { isPropsProxy } from '../core/shared/jsx/props-proxy';
import { loadingHolder, walkCheck } from '../core/shared/serdes/loading-holder';
import { fastSkipSerialize } from '../core/shared/serdes/verify';
import { Brand, hasBrand } from '../core/shared/utils/brand';
import { isObject, isSerializableObject } from '../core/shared/utils/types';

type Seen = { stateVersion: number; held: Set<object> };

const seen = new WeakMap<object, Seen>();
const uncountedWrites: string[] = [];

const isPlainData = (node: object) =>
  node instanceof Map || node instanceof Set || isSerializableObject(node);

const nameOf = (value: object): string => {
  if (getStoreTarget(value)) {
    return 'store';
  }
  if (isPropsProxy(value)) {
    return 'props';
  }
  return value.constructor?.name ?? 'Object';
};

const leadsSomewhere = (value: unknown): value is object => {
  if (!isObject(value) || fastSkipSerialize(value)) {
    return false;
  }
  const node = getStoreTarget(value) || value;
  return hasBrand(node, Brand.Signal) || isPropsProxy(node) || isPlainData(node);
};

const checkLook = (value: object, heldNow: readonly unknown[]) => {
  const storeTarget = getStoreTarget(value);
  const node = storeTarget || value;
  const isProps = isPropsProxy(node);
  const canOnlyChangeInPlace = !storeTarget && !isProps && isPlainData(node);
  if (canOnlyChangeInPlace) {
    return;
  }

  const held = new Set<object>();
  const hold = (child: unknown) => {
    if (leadsSomewhere(child)) {
      held.add(getStoreTarget(child) || child);
    }
  };
  for (let i = 0; i < heldNow.length; i++) {
    const entry = heldNow[i];
    if (!isProps) {
      hold(entry);
    } else if (isObject(entry)) {
      const keys = Object.keys(entry);
      for (let j = 0; j < keys.length; j++) {
        const field = Object.getOwnPropertyDescriptor(entry, keys[j]);
        if (field && 'value' in field) {
          hold(field.value);
        }
      }
    }
  }

  const stateVersion = loadingHolder.stateVersion;
  const before = seen.get(node);
  seen.set(node, { stateVersion, held });
  if (!before || before.stateVersion !== stateVersion) {
    return;
  }

  const derivedFromArgs = hasBrand(node, Brand.WrappedSignal)
    ? (node as SignalImpl<unknown>).$untrackedValue$
    : undefined;
  for (const child of held) {
    if (!before.held.has(child) && child !== derivedFromArgs) {
      uncountedWrites.push(`${nameOf(value)} holds a new ${nameOf(child)}`);
    }
  }
};

export const startWalkCheck = (): void => {
  walkCheck.onLook = checkLook;
};

export const stopWalkCheck = (): void => {
  walkCheck.onLook = undefined;
};

export const takeUncountedWrites = (): string[] => uncountedWrites.splice(0);
