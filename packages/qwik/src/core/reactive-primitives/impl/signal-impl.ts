import { isDev, isServer } from '@qwik.dev/core/build';
import { pad, qwikDebugToString } from '../../debug';
import { assertTrue } from '../../shared/error/assert';
import { qError, QError } from '../../shared/error/error';
import type { Container } from '../../shared/types';
import { isSameContainer } from '../../shared/utils/container';
import { qDev, qTest } from '../../shared/utils/qdev';
import { tryGetInvokeContext } from '../../use/use-core';
import {
  ensureContainsBackRef,
  ensureContainsSubscription,
  getEffectSerializationContainer,
  scheduleEffects,
} from '../utils';
import type { Signal } from '../signal.public';
import { ComputedSignalFlags, type EffectSubscription } from '../types';
import type { WrappedSignalImpl } from './wrapped-signal-impl';
import { isServerPlatform } from '../../shared/platform/platform';
import { Brand, brandClass } from '../../shared/utils/brand';
import { noteWrite } from '../../shared/serdes/loading-holder';

const DEBUG = false;
// eslint-disable-next-line no-console
const log = (...args: any[]) => console.log('SIGNAL', ...args.map(qwikDebugToString));

/** @internal */
export class SignalImpl<T = any> implements Signal<T> {
  readonly $untrackedValue$: T;

  /** Store a list of effects which are dependent on this signal. */
  $effects$: undefined | Set<EffectSubscription> = undefined;
  $container$: Container | null = null;
  $wrappedSignal$: WrappedSignalImpl<T> | null = null;

  constructor(container: Container | null | undefined, value: T) {
    this.$container$ = container || tryGetInvokeContext()?.$container$ || null;
    this.$untrackedValue$ = value;
    DEBUG && log('new', this);
  }

  /**
   * Use this to trigger running subscribers, for example when the calculated value has mutated but
   * remained the same object
   */
  trigger() {
    noteWrite(this.$untrackedValue$);
    scheduleEffects(this.$container$, this, this.$effects$);
  }
  /** @deprecated Use `trigger()` instead */
  force() {
    noteWrite(this.$untrackedValue$);
    scheduleEffects(this.$container$, this, this.$effects$);
  }

  // We need this to be getter/setter so subclasses can override them
  get untrackedValue() {
    return this.$untrackedValue$;
  }
  set untrackedValue(value: T) {
    writeSignalValue(this, value);
  }

  get value() {
    // Important: first read, then subscribe. Otherwise, initial compute invalidation will cause the reading subscriber to be marked invalid.
    const val = this.untrackedValue;
    this.$subscribe$();
    return val;
  }

  /** Subscribes the current reader to this signal. */
  $subscribe$(): void {
    const ctx = tryGetInvokeContext();
    if (!ctx) {
      DEBUG && log('read->no-ctx', pad('\n' + this.toString(), '  '));
      return;
    }
    if (this.$container$ === null) {
      // Grab the container now we have access to it
      this.$container$ = ctx.$container$!;
    } else {
      isDev &&
        assertTrue(
          !ctx.$container$ || isSameContainer(ctx.$container$, this.$container$),
          'Do not use signals across containers'
        );
    }
    const effectSubscriber = ctx.$effectSubscriber$;
    if (effectSubscriber) {
      // Let's make sure that we have a reference to this effect.
      // Adding reference is essentially adding a subscription, so if the signal
      // changes we know who to notify.
      const effects = (this.$effects$ ||= new Set());

      ensureContainsSubscription(effects, effectSubscriber);
      // But when effect is scheduled in needs to be able to know which signals
      // to unsubscribe from. So we need to store the reference from the effect back
      // to this signal.
      ensureContainsBackRef(effectSubscriber, this);

      if (qTest ? isServerPlatform() : isServer) {
        getEffectSerializationContainer(ctx.$container$, this.$container$)?.$recordEffect$?.(
          this,
          effectSubscriber
        );
      }
      DEBUG && log('read->sub', pad('\n' + this.toString(), '  '));
    } else {
      DEBUG && log('read no sub', pad('\n' + this.toString(), '  '));
    }
  }

  set value(value) {
    if (value !== this.$untrackedValue$) {
      DEBUG &&
        log(
          'Signal.set',
          this.$untrackedValue$,
          '->',
          value,
          pad('\n' + this.toString(), '  '),
          this.$effects$ ? 'subs: ' + this.$effects$.size : 'no subs'
        );
      writeSignalValue(this, value);
      scheduleEffects(this.$container$, this, this.$effects$);
    }
  }

  // prevent accidental use as value
  valueOf() {
    if (qDev) {
      throw qError(QError.cannotCoerceSignal);
    }
  }

  toString() {
    if (isDev) {
      try {
        return (
          `[${this.constructor.name}${(this as any).$flags$ & ComputedSignalFlags.INVALID ? ' INVALID' : ''} ${this.$untrackedValue$}]` +
          (Array.from(this.$effects$ || [])
            .map((e) => '\n -> ' + pad(qwikDebugToString(e.consumer), '    '))
            .join('\n') || '')
        );
      } catch (e) {
        return `[${this.constructor.name} <cannot stringify>]`;
      }
    } else {
      return this.constructor.name;
    }
  }
  toJSON() {
    return { value: this.$untrackedValue$ };
  }
}
brandClass(SignalImpl, Brand.Signal);

export const writeSignalValue = <T>(signal: SignalImpl<T>, value: T): void => {
  (signal as { $untrackedValue$: T }).$untrackedValue$ = value;
  noteWrite(value);
};

// Only for a restore, or a value derived from args the walk reads.
export const writeUncountedSignalValue = <T>(signal: SignalImpl<T>, value: T): void => {
  (signal as { $untrackedValue$: T }).$untrackedValue$ = value;
};
