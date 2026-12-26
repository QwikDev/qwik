import {
  vnode_getProp,
  vnode_insertFragment,
  vnode_isDescendantOf,
  vnode_isVNode,
  vnode_remove,
  vnode_setProp,
} from './vnode-utils';
import { scheduleEffects } from '../reactive-primitives/utils';
import {
  ComputedSignalImpl,
  PendingComputation,
} from '../reactive-primitives/impl/computed-signal-impl';
import { SignalImpl } from '../reactive-primitives/impl/signal-impl';
import { getStoreHandler } from '../reactive-primitives/impl/store';
import {
  AsyncSignalFlags,
  ComputedSignalFlags,
  type StoreTarget,
  NEEDS_COMPUTATION,
  type EffectSubscription,
} from '../reactive-primitives/types';
import { addCursor, type Cursor } from '../shared/cursor/cursor';
import { _flushJournal } from '../shared/cursor/cursor-flush';
import { blockEarlyCommit, getCursorData } from '../shared/cursor/cursor-props';
import { resumeCursor } from '../shared/cursor/cursor-queue';
import { requestPreload } from '../preloader/bridge';
import type { QRLInternal } from '../shared/qrl/qrl-class';
import type { Container } from '../shared/types';
import { OnRenderProp, QTargetElement } from '../shared/utils/markers';
import type { ChoreBits } from '../shared/vnode/enums/chore-bits.enum';
import type { VirtualVNode } from '../shared/vnode/virtual-vnode';
import type { VNode } from '../shared/vnode/vnode';
import { activeView, runInView, tryGetInvokeContext, type InvokeContext } from '../use/use-core';
import { isTask } from '../use/use-task';
import { VNodeFlags, type ClientContainer } from './types';
import { cleanup } from './vnode-cleanup';

/** Removes a component at once, with the work it still has scheduled. */
const discard = (container: ClientContainer, vNode: VNode) => {
  const cursor = addCursor(container, vNode, 0);
  const cursorData = getCursorData(cursor)!;
  const journal = (cursorData.$journal$ ||= []);
  cleanup(container, journal, vNode, vNode);
  vnode_remove(journal, vNode.parent as VirtualVNode, vNode, true);
  _flushJournal(journal);
  journal.length = 0;
  cursorData.$afterFlushTasks$ = null;
  // Its own cursor still runs the cleanup of its visible tasks.
  cursorData.$position$ = vNode;
  if (cursorData.$promise$) {
    cursorData.$promise$ = null;
    resumeCursor(cursor, container);
  }
};

type Effects = Set<EffectSubscription> | undefined;

/**
 * The next view, rendered outside the document while the previous one stays interactive.
 *
 * @internal
 */
export class PendingView {
  /** The component that renders the view. */
  $owner$: VNode | null = null;
  /** The new component, rendered by its own cursor. */
  $root$: VNode | null = null;
  /** Siblings that stay interactive until the new view is shown. */
  $toRemove$ = new Set<VNode>();
  $values$ = new Map<SignalImpl, unknown>();
  $stores$ = new Map<StoreTarget, Map<string, unknown> | any[]>();
  $computations$ = new Map<ComputedSignalImpl<any, any>, PendingComputation<any>>();
  $overrides$ = new Map<object, object>();
  // Each property and each computed channel has its own subscriber set.
  $versions$ = new WeakMap<Set<EffectSubscription>, number>();
  $committing$ = false;

  constructor(
    readonly $container$: ClientContainer,
    readonly $onClose$: (shown: boolean) => void
  ) {}

  /** Scope synchronous work before the view has a host. */
  run<T>(fn: () => T): T {
    return runInView(this, fn);
  }

  split<T extends object>(target: T, values: Partial<T>): T;
  split(target: object, values: StoreTarget): unknown {
    this.$overrides$.set(target, values);
    const handler = getStoreHandler(target);
    if (handler) {
      const changes = handler.$stage$(this, target, values);
      return Array.isArray(changes) ? changes : target;
    }
    const signal = target as SignalImpl;
    this.$write$(signal, values.value);
    return signal;
  }

  $write$(signal: SignalImpl, value: unknown) {
    const old = this.$values$.has(signal) ? this.$values$.get(signal) : signal.$untrackedValue$;
    this.$values$.set(signal, value);
    signal.$pendingView$ = this;
    if (old !== value) {
      scheduleEffects(this.$container$, signal, signal.$effects$, true);
    }
  }

  $record$(signal: ComputedSignalImpl<any, any>, shared = false) {
    let record = this.$computations$.get(signal);
    if (!record) {
      record = new PendingComputation(signal, this);
      record.$shared$ = shared;
      this.$computations$.set(signal, record);
      signal.$pendingView$ = this;
      if (!shared) {
        const value = this.$splitReaders$(signal.$effects$);
        const pending = this.$splitReaders$(signal.$loadingEffects$);
        const error = this.$splitReaders$(signal.$errorEffects$);
        if (value || pending || error) {
          this.$schedule$(record);
        }
      }
    }
    return record;
  }

  $share$(record: PendingComputation<any>) {
    const signal = record.$signal$;
    this.$computations$.delete(signal);
    signal.$adopt$(record);
    signal.$pendingView$ = undefined;
  }

  $readComputation$(signal: ComputedSignalImpl<any, any>, status: boolean) {
    const record = this.$computations$.get(signal);
    if (activeView() !== this) {
      if (record?.$shared$ && record.$current$?.$promise$) {
        if (status) {
          return record;
        }
        // A can continue once a late dependency makes this run private.
        throw (record.$wait$ ||= new Promise<void>((resolve) => (record.$release$ = resolve)));
      }
      return;
    }
    if (!record && signal.$flags$ & ComputedSignalFlags.INVALID && !signal.$current$?.$promise$) {
      return this.$record$(signal, true);
    }
    return record;
  }

  /** Keep existing subscriptions on the producer, including readers of the old branch. */
  $splitReaders$(effects: Effects) {
    let observed = false;
    if (effects) {
      for (const { consumer } of effects) {
        if (consumer instanceof ComputedSignalImpl) {
          const record = this.$computations$.get(consumer);
          if (record?.$shared$ && record.$current$?.$promise$) {
            this.$share$(record);
          }
          this.$record$(consumer);
        } else if (consumer.$hostElement$ && this.$contains$(consumer.$hostElement$ as VNode)) {
          observed = true;
        }
      }
    }
    return observed;
  }

  private $schedule$(record: PendingComputation<any>) {
    queueMicrotask(() => {
      if (this.$computations$.get(record.$signal$) === record) {
        record.$signal$.$pullPending$(record);
      }
    });
  }

  $scopeFor$(ctx: InvokeContext, inherited: boolean) {
    const effect = ctx.$effectSubscriber$;
    const reader = effect?.consumer;
    if (reader instanceof ComputedSignalImpl) {
      return this.$computations$.get(reader)?.$subscriber$ === effect;
    }
    const host = ctx.$hostElement$ ?? reader?.$hostElement$;
    return host ? this.$contains$(host as VNode) : inherited;
  }

  $accepts$(
    effect: EffectSubscription,
    pending: boolean | undefined,
    effects: Set<EffectSubscription>
  ) {
    const reader = effect.consumer;
    if (reader instanceof ComputedSignalImpl) {
      const record = this.$computations$.get(reader);
      if (this.$committing$ && record) {
        return false;
      }
      if (record?.$subscriber$ === effect) {
        if (
          pending !== false &&
          (!record.$deps$.has(effects) ||
            record.$deps$.get(effects) !== this.$versions$.get(effects))
        ) {
          record.$flags$ |= ComputedSignalFlags.INVALID;
          if (record.$flags$ & AsyncSignalFlags.ASYNC_MODE) {
            this.$schedule$(record);
          } else {
            reader.$pullPending$(record);
          }
        }
        return false;
      }
      return !pending;
    }
    if (pending === undefined) {
      return true;
    }
    const host = reader.$hostElement$ ?? reader;
    return this.$contains$(host as VNode) === pending;
  }

  $contains$(vNode: VNode): boolean {
    const root = this.$root$;
    return !!root && (vNode === root || vnode_isDescendantOf(vNode, root));
  }

  /** Renders the first component that the owner creates outside the document. */
  $render$(vNode: VNode, chore: ChoreBits) {
    this.$root$ = vNode;
    vNode.flags |= VNodeFlags.HasTargetElement;
    vnode_setProp(vNode, QTargetElement, this.$container$.document.createDocumentFragment());
    vNode.dirty |= chore;
    // Its visible tasks need the document.
    blockEarlyCommit(getCursorData(addCursor(this.$container$, vNode, 0))!, vNode);
  }

  /** Whether `vNode`, which a diff no longer needs, has to stay. */
  $keep$(vNode: VNode): boolean {
    const root = this.$root$;
    if (!root || vNode.parent !== root.parent) {
      return false;
    }
    if (vNode !== root) {
      this.$toRemove$.add(vNode);
    }
    return true;
  }

  /** Called after the changes of `cursor` were flushed. */
  $flushed$(cursor: Cursor) {
    if (this.$root$ ? this.$root$ === cursor : this.$owner$) {
      this.$close$(true);
    }
  }

  /** Called for an error that no boundary around `host` handles. */
  $failed$(host: VNode | null) {
    if (host && this.$contains$(host)) {
      this.cancel();
    }
  }

  /** Shows a view that has no component of its own to wait for. */
  show() {
    if (!this.$root$) {
      this.$close$(true);
    }
  }

  /** Drops the view. The previous one never changed, so it just stays. */
  cancel() {
    this.$close$(false);
  }

  $close$(shown: boolean) {
    const container = this.$container$;
    if (container.$pendingView$ !== this) {
      return;
    }
    container.$pendingView$ = null;
    const root = this.$root$;
    // Removing a parent also removes both views.
    if (root && !(root.flags & VNodeFlags.Deleted)) {
      if (shown) {
        for (const previous of this.$toRemove$) {
          discard(container, previous);
        }
        const fragment = root.props![QTargetElement] as DocumentFragment;
        root.flags &= ~VNodeFlags.HasTargetElement;
        vnode_setProp(root, QTargetElement, null);
        vnode_insertFragment(root, fragment);
      } else {
        discard(container, root);
      }
    }
    this.$committing$ = shown;
    this.$onClose$(shown);
    for (const [signal, record] of this.$computations$) {
      if (
        (!shown && !(record.$shared$ && record.$wait$)) ||
        (record.$untrackedValue$ === NEEDS_COMPUTATION &&
          !record.$current$ &&
          !record.$untrackedError$)
      ) {
        signal.$discard$(record);
        this.$computations$.delete(signal);
        signal.$pendingView$ = undefined;
      }
    }
    for (const [signal, value] of this.$values$) {
      if (shown) {
        signal.value = value;
      }
      signal.$pendingView$ = undefined;
    }
    for (const [store, changes] of this.$stores$) {
      getStoreHandler(store)!.$finish$(store, changes, shown);
    }
    for (const [signal, record] of this.$computations$) {
      signal.$adopt$(record, !root);
    }
    for (const [signal] of this.$computations$) {
      signal.$pendingView$ = undefined;
    }
    this.$computations$.clear();
    this.$overrides$.clear();
    this.$stores$.clear();
    this.$values$.clear();
  }
}

const preloadCode = (container: Container, effects: Effects) => {
  if (!effects) {
    return;
  }
  for (const { consumer } of effects) {
    let qrl: QRLInternal | null | undefined;
    if (isTask(consumer)) {
      qrl = consumer.$qrl$;
    } else if (consumer instanceof ComputedSignalImpl) {
      qrl = consumer.$computeQrl$;
    } else if (vnode_isVNode(consumer)) {
      qrl = vnode_getProp(consumer, OnRenderProp, container.$getObjectById$);
    }
    if (qrl?.$chunk$) {
      requestPreload(qrl.$chunk$, 1);
    }
    if (consumer instanceof SignalImpl) {
      preloadCode(container, consumer.$effects$);
    }
  }
};

/**
 * Requests the code that a change of `source` runs, so the change does not wait for it later.
 *
 * @internal
 */
export const _preloadReaders = (source: object) => {
  // shortcut: includes readers of the page that goes away, skip them if they slow the next one
  if (source instanceof SignalImpl) {
    return preloadCode(source.$container$!, source.$effects$);
  }
  const store = getStoreHandler(source);
  if (store?.$effects$) {
    for (const effects of store.$effects$.values()) {
      preloadCode(store.$container$!, effects);
    }
  }
};

/** @internal */
export const _openView = (container: Container, onClose: (shown: boolean) => void): PendingView => {
  const client = container as ClientContainer;
  client.$pendingView$?.cancel();
  return (client.$pendingView$ = new PendingView(client, onClose));
};

/**
 * Marks the current component as the one that renders the pending view.
 *
 * @internal
 */
export const _usePendingOutlet = () => {
  const ctx = tryGetInvokeContext()!;
  const view = (ctx.$container$ as ClientContainer).$pendingView$;
  if (view) {
    view.$owner$ = ctx.$hostElement$ as VNode;
  }
};
