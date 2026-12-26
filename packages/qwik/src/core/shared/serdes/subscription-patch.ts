import type { EffectSubscription } from '../../reactive-primitives/types';
import { Brand, brandClass } from '../utils/brand';

export const enum SubscriptionPatchChannel {
  Pending = 'pending',
  Error = 'error',
}

/** @internal */
export class SubscriptionPatch {
  declare channel?: SubscriptionPatchChannel;

  declare rootId: number;
  declare subscriptions: Set<EffectSubscription> | Map<string | symbol, Set<EffectSubscription>>;

  constructor(
    rootId: number = 0,
    subscriptions:
      | Set<EffectSubscription>
      | Map<string | symbol, Set<EffectSubscription>> = new Set(),
    channel?: SubscriptionPatchChannel
  ) {
    this.rootId = rootId;
    this.subscriptions = subscriptions;
    if (__EXPERIMENTAL__.pendingBoundary && channel !== undefined) {
      this.channel = channel;
    }
  }
}
brandClass(SubscriptionPatch, Brand.SubscriptionPatch);
