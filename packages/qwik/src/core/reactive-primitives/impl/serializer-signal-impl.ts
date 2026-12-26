import { qwikDebugToString } from '../../debug';
import type { QRLInternal } from '../../shared/qrl/qrl-class';
import type { Container } from '../../shared/types';
import { trackSignal, untrack } from '../../use/use-core';
import type { SerializerArg } from '../types';
import {
  EffectProperty,
  NEEDS_COMPUTATION,
  SerializationSignalFlags,
  ComputedSignalFlags,
  type ComputeQRL,
} from '../types';
import { scheduleEffects, throwIfQRLNotResolved } from '../utils';
import { ComputedSignalImpl, PendingComputation, type Computation } from './computed-signal-impl';
import { Brand, brandClass } from '../../shared/utils/brand';

const DEBUG = false;
// eslint-disable-next-line no-console
const log = (...args: any[]) => console.log('SERIALIZER SIGNAL', ...args.map(qwikDebugToString));

/**
 * A signal which provides a non-serializable value. It works like a computed signal, but it is
 * handled slightly differently during serdes.
 *
 * @public
 */
export class SerializerSignalImpl<T, S> extends ComputedSignalImpl<T> {
  constructor(container: Container | null, argQrl: QRLInternal<SerializerArg<T, S>>) {
    super(
      container,
      argQrl as unknown as ComputeQRL<T>,
      ComputedSignalFlags.INVALID | SerializationSignalFlags.SERIALIZATION_STRATEGY_ALWAYS
    );
  }
  $didInitialize$: boolean = false;

  override $adopt$(record: PendingComputation<T>, inPlace?: boolean) {
    this.$didInitialize$ = !!record.$didInitialize$;
    super.$adopt$(record, inPlace);
  }

  $computeIfNeeded$(state: Computation<T> & { $didInitialize$?: boolean } = this) {
    if (state.$flags$ & ComputedSignalFlags.CHECK) {
      // The update fn decides itself whether anything changed, so skip the source walk
      state.$flags$ = (state.$flags$ & ~ComputedSignalFlags.CHECK) | ComputedSignalFlags.INVALID;
    }
    if (!(state.$flags$ & ComputedSignalFlags.INVALID)) {
      return;
    }
    throwIfQRLNotResolved(this.$computeQrl$);

    const arg = untrack((this.$computeQrl$ as any as QRLInternal<SerializerArg<T, S>>).resolved!);

    const { deserialize, initial } = arg;
    const update = (arg as any).update as ((current: T) => T) | undefined;
    const currentValue =
      state.$untrackedValue$ === NEEDS_COMPUTATION ? initial : state.$untrackedValue$;

    const untrackedValue = trackSignal(
      () =>
        state.$didInitialize$
          ? update?.(currentValue as T) || currentValue
          : deserialize(currentValue as Awaited<S>),
      this,
      EffectProperty.VNODE,
      this.$container$!,
      undefined,
      state instanceof PendingComputation ? state.$subscriber$ : undefined
    );
    state.$didInitialize$ = true;

    // Needs to invalidate only after all possible Promise throws happened
    state.$flags$ &= ~ComputedSignalFlags.INVALID;

    DEBUG && log('SerializerSignal.$compute$', untrackedValue);
    // We allow forcing the update of the signal without changing the value, for example when the deserialized value is the same reference as the old value but its internals have changed. In that case we want to trigger effects that depend on this signal, even though the value is the same.
    const didChange =
      (state.$didInitialize$ && untrackedValue !== 'undefined') ||
      untrackedValue !== state.$untrackedValue$;
    if (didChange) {
      state.$untrackedValue$ = untrackedValue as T;
      scheduleEffects(this.$container$, this, this.$effects$, state !== this);
    }
    if (state instanceof PendingComputation && state.$shared$) {
      state.$view$.$share$(state);
    }
  }
}
brandClass(SerializerSignalImpl, Brand.SerializerSignal);
