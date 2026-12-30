import { ensureMaterialized, vnode_isElementVNode, vnode_isVNode } from '../client/vnode-utils';
import type { Container } from '../shared/types';
import { SignalImpl } from './impl/signal-impl';
import { WrappedSignalImpl } from './impl/wrapped-signal-impl';
import { StoreHandler, getStoreHandler } from './impl/store';
import { ComputedSignalImpl } from './impl/computed-signal-impl';
import { _PROPS_HANDLER } from '../shared/utils/constants';
import { BackRef, _EFFECT_BACK_REF } from './backref';
import { ComputedSignalFlags, type Consumer, type EffectSubscription } from './types';
import { isPropsProxy, type PropsProxyHandler } from '../shared/jsx/props-proxy';

export function clearAllEffects(container: Container, consumer: Consumer): void {
  if (vnode_isVNode(consumer) && vnode_isElementVNode(consumer)) {
    ensureMaterialized(consumer);
  }
  const effects = (consumer as BackRef)[_EFFECT_BACK_REF];
  if (!effects) {
    return;
  }

  for (const [, effect] of effects) {
    clearEffectSubscription(container, effect);
  }
  effects.clear();
}

export function clearEffectSubscription(container: Container, effect: EffectSubscription) {
  const consumer = effect.consumer;
  if (consumer instanceof WrappedSignalImpl) {
    // Its cached value is unreachable by its sources now, so the next read must re-track
    consumer.$flags$ |= ComputedSignalFlags.INVALID;
  }
  const backRefs = effect.backRef;
  if (!backRefs) {
    return;
  }
  for (const producer of backRefs) {
    if (producer instanceof SignalImpl) {
      producer.$effects$?.delete(effect);
      if (producer instanceof ComputedSignalImpl) {
        producer.$loadingEffects$?.delete(effect);
        producer.$errorEffects$?.delete(effect);
        producer.$scheduleEagerCleanup$();
      } else if (producer instanceof WrappedSignalImpl && !producer.$effects$?.size) {
        producer.$hostElement$ = undefined;
        clearAllEffects(container, producer);
      }
    } else if (isPropsProxy(producer)) {
      const propsHandler = producer[_PROPS_HANDLER];
      clearStoreOrProps(propsHandler, effect);
    } else if (container.$storeProxyMap$.has(producer)) {
      const target = container.$storeProxyMap$.get(producer)!;
      const storeHandler = getStoreHandler(target)!;
      clearStoreOrProps(storeHandler, effect);
    }
  }
  backRefs.clear();
}

function clearStoreOrProps(producer: StoreHandler | PropsProxyHandler, effect: EffectSubscription) {
  const effects = producer?.$effects$;
  if (effects) {
    for (const [prop, propEffects] of effects.entries()) {
      if (propEffects.delete(effect) && !propEffects.size) {
        effects.delete(prop);
      }
    }
  }
}
