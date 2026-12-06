import type { ComputedSignalImpl } from '../../reactive-primitives/impl/computed-signal-impl';
import type { SignalImpl } from '../../reactive-primitives/impl/signal-impl';
import type { WrappedSignalImpl } from '../../reactive-primitives/impl/wrapped-signal-impl';
import { getStoreTarget } from '../../reactive-primitives/impl/store';
import { isPropsProxy, type PropsProxy } from '../jsx/props-proxy';
import { loadingHolder, walkCheck } from '../serdes/loading-holder';
import { fastSkipSerialize } from '../serdes/verify';
import { Brand, hasBrand } from '../utils/brand';
import { _CONST_PROPS, _VAR_PROPS } from '../utils/constants';
import { EMPTY_ARRAY } from '../utils/flyweight';
import { qTest } from '../utils/qdev';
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

type KeptAnswer = { stateVersion: number; loadingComputeds: readonly object[] };

const keptAnswers = new WeakMap<object, KeptAnswer>();

type OpenValue = {
  value: object;
  enteredAt: number;
  firstFound: number;
  pendingBelow: number;
  oldestReached: number;
};

export const waitForReachablePreloads = (
  values: readonly unknown[] | null | undefined,
  moreValues?: readonly unknown[],
  isCheckOnly?: boolean
): Promise<unknown> | undefined => {
  const stateVersion = loadingHolder.stateVersion;
  const pending: unknown[] = [];
  const pushValues = (values: readonly unknown[] | null | undefined) => {
    if (values) {
      for (let i = 0; i < values.length; i++) {
        pending.push(values[i]);
      }
    }
  };

  const loadingComputeds: object[] = [];
  const visitedAt = new Map<object, number>();
  const openValues: OpenValue[] = [];
  let step = 0;
  let reusedAnswer: readonly object[] = EMPTY_ARRAY;
  let reusedAnswerAt = -1;

  const foundSince = (firstFound: number): readonly object[] => {
    if (loadingComputeds.length === firstFound) {
      return EMPTY_ARRAY;
    }
    const isOneReusedAnswer =
      firstFound === reusedAnswerAt && loadingComputeds.length === firstFound + reusedAnswer.length;
    return isOneReusedAnswer ? reusedAnswer : loadingComputeds.slice(firstFound);
  };

  const closeFinishedValues = () => {
    let open = openValues[openValues.length - 1];
    while (open && open.pendingBelow === pending.length) {
      openValues.pop();
      const reachedOnlyItsOwnValues = open.oldestReached >= open.enteredAt;
      if (reachedOnlyItsOwnValues) {
        keptAnswers.set(open.value, {
          stateVersion,
          loadingComputeds: foundSince(open.firstFound),
        });
      }
      const parent = openValues[openValues.length - 1];
      if (parent && open.oldestReached < parent.oldestReached) {
        parent.oldestReached = open.oldestReached;
      }
      open = parent;
    }
  };

  const lookThrough = (captured: unknown) => {
    pending.push(captured);
    while (pending.length) {
      const value = pending.pop();
      if (isObject(value) && !fastSkipSerialize(value) && !hasBrand(value, SKIPPED_BRANDS)) {
        lookInside(value, value === captured);
      }
      closeFinishedValues();
    }
  };

  const lookInside = (value: object, isCaptured: boolean) => {
    const storeTarget = getStoreTarget(value);
    const node: object = storeTarget || value;
    if (storeTarget && fastSkipSerialize(storeTarget)) {
      return;
    }
    const seenAt = visitedAt.get(node);
    if (seenAt !== undefined) {
      const enclosing = openValues[openValues.length - 1];
      if (enclosing && seenAt < enclosing.oldestReached) {
        enclosing.oldestReached = seenAt;
      }
      return;
    }
    const enteredAt = step++;
    visitedAt.set(node, enteredAt);
    const isSignal = hasBrand(node, Brand.Signal);
    const isProps = !isSignal && isPropsProxy(node);
    if (isCaptured || storeTarget || isSignal || isProps) {
      const answer = keptAnswers.get(node);
      if (answer && answer.stateVersion === stateVersion && !(qTest && isCheckOnly)) {
        reusedAnswer = answer.loadingComputeds;
        reusedAnswerAt = loadingComputeds.length;
        for (let i = 0; i < reusedAnswer.length; i++) {
          loadingComputeds.push(reusedAnswer[i]);
        }
        return;
      }
      openValues.push({
        value: node,
        enteredAt,
        firstFound: loadingComputeds.length,
        pendingBelow: pending.length,
        oldestReached: Infinity,
      });
    }

    const heldFrom = qTest ? pending.length : 0;
    if (isSignal) {
      if (hasBrand(node, Brand.ComputedSignal) && !hasBrand(node, Brand.AsyncSignal)) {
        if (loadingHolder.preloads.get(node)) {
          loadingComputeds.push(node);
        }
        const captures = (node as ComputedSignalImpl<unknown>).$computeQrl$?.$captures$;
        if (Array.isArray(captures)) {
          pushValues(captures);
        }
      } else if (hasBrand(node, Brand.WrappedSignal)) {
        pushValues((node as WrappedSignalImpl<unknown>).$args$);
      }
      pending.push((node as SignalImpl<unknown>).$untrackedValue$);
    } else if (isProps) {
      pending.push((node as PropsProxy)[_VAR_PROPS], (node as PropsProxy)[_CONST_PROPS]);
    } else if (Array.isArray(node)) {
      pushValues(node);
    } else if (node instanceof Map) {
      Map.prototype.forEach.call(node, (entry, key) => {
        pending.push(key, entry);
      });
    } else if (node instanceof Set) {
      Set.prototype.forEach.call(node, (entry) => {
        pending.push(entry);
      });
    } else if (isSerializableObject(node)) {
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) {
        const field = Object.getOwnPropertyDescriptor(node, keys[i]);
        if (field && 'value' in field) {
          pending.push(field.value);
        }
      }
    }
    if (qTest && walkCheck.onLook) {
      walkCheck.onLook(value, pending.slice(heldFrom));
    }
  };

  const lookThroughEach = (values: readonly unknown[] | null | undefined) => {
    if (values) {
      for (let i = 0; i < values.length; i++) {
        lookThrough(values[i]);
      }
    }
  };
  lookThroughEach(values);
  lookThroughEach(moreValues);

  const loads = new Set<Promise<unknown>>();
  for (let i = 0; i < loadingComputeds.length; i++) {
    const load = loadingHolder.preloads.get(loadingComputeds[i]);
    if (load) {
      loads.add(load);
    }
  }
  return loads.size > 1 ? Promise.all(loads) : loads.values().next().value;
};
