import { isDev, isServer } from '@qwik.dev/core/build';
import type { PendingView } from '../../client/pending-view';
import { pad, qwikDebugToString } from '../../debug';
import { assertTrue } from '../../shared/error/assert';
import { qError, QError } from '../../shared/error/error';
import type { Container, HostElement } from '../../shared/types';
import { isSameContainer } from '../../shared/utils/container';
import { qDev, qTest } from '../../shared/utils/qdev';
import { tryGetInvokeContext } from '../../use/use-core';
import { addEffect, getEffectSerializationContainer, moveEffects, scheduleEffects } from '../utils';
import type { Signal } from '../signal.public';
import { ComputedSignalFlags, type EffectSubscription } from '../types';
import type { WrappedSignalImpl } from './wrapped-signal-impl';
import { isServerPlatform } from '../../shared/platform/platform';
import { Brand, brandClass } from '../../shared/utils/brand';

const DEBUG = false;
// eslint-disable-next-line no-console
const log = (...args: any[]) => console.log('SIGNAL', ...args.map(qwikDebugToString));

/** @internal */
export class SignalImpl<T = any> implements Signal<T> {
  declare $pendingView$?: PendingView;
  declare $hostElement$?: HostElement;
  $untrackedValue$: T;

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
    scheduleEffects(this.$container$, this, this.$effects$);
  }
  /** @deprecated Use `trigger()` instead */
  force() {
    scheduleEffects(this.$container$, this, this.$effects$);
  }

  /** Publish to existing readers before attaching the new ones. */
  $merge$(copy: SignalImpl<T>, _inPlace?: boolean) {
    this.value = copy.$untrackedValue$;
    this.$effects$ = moveEffects(copy, this, copy.$effects$, this.$effects$);
  }

  protected $readTarget$(): this {
    return this.$pendingView$?.$readCopy$(this) ?? this;
  }

  protected $readValue$(): T {
    return this.$untrackedValue$;
  }

  get untrackedValue() {
    return this.$readTarget$().$readValue$();
  }
  set untrackedValue(value: T) {
    this.$untrackedValue$ = value;
  }

  get value() {
    // Important: first read, then subscribe. Otherwise, initial compute invalidation will cause the reading subscriber to be marked invalid.
    const signal = this.$readTarget$();
    const val = signal.$readValue$();
    signal.$subscribe$();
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
      addEffect(this, effectSubscriber, (this.$effects$ ||= new Set()));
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
      this.$untrackedValue$ = value;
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
