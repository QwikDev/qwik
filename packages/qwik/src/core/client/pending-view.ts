import {
  vnode_getProp,
  vnode_insertFragment,
  vnode_isDescendantOf,
  vnode_isVNode,
  vnode_remove,
  vnode_setProp,
} from './vnode-utils';
import { ComputedSignalImpl } from '../reactive-primitives/impl/computed-signal-impl';
import { SignalImpl } from '../reactive-primitives/impl/signal-impl';
import {
  StoreHandler,
  getOrCreateStore,
  getStoreHandler,
  mergeStore,
} from '../reactive-primitives/impl/store';
import type { ComputedSignalInternal, Signal } from '../reactive-primitives/signal.public';
import type { EffectSubscription, StoreTarget } from '../reactive-primitives/types';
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
import { tryGetInvokeContext, type InvokeContext } from '../use/use-core';
import { isTask } from '../use/use-task';
import { VNodeFlags, type ClientContainer } from './types';
import { cleanup } from './vnode-cleanup';

/** Removes a component at once, with the work it still has scheduled. */
const discard = (container: ClientContainer, vNode: VNode) => {
  const cursor = addCursor(container, vNode, 0);
  const cursorData = getCursorData(cursor)!;
  const journal = (cursorData.journal ||= []);
  cleanup(container, journal, vNode, vNode);
  vnode_remove(journal, vNode.parent as VirtualVNode, vNode, true);
  _flushJournal(journal);
  journal.length = 0;
  cursorData.afterFlushTasks = null;
  // Its own cursor still runs the cleanup of its visible tasks.
  cursorData.position = vNode;
  if (cursorData.promise) {
    cursorData.promise = null;
    resumeCursor(cursor, container);
  }
};

type Effects = Set<EffectSubscription> | undefined;

/** What a signal answers differently to the pending view. Its own engine only writes these. */
const READS = ['value', 'untrackedValue', 'pending', 'untrackedPending', 'error'] as const;

/** Everyone reads the original again. */
const restoreReads = (target: object) => {
  if (target instanceof SignalImpl) {
    for (const key of READS.values()) {
      delete (target as any)[key];
    }
    delete (target as any).promise;
  } else {
    delete (getStoreHandler(target as StoreTarget) as { get?: unknown }).get;
  }
};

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
  /** The component that `$root$` replaces. */
  $previous$: VNode | null = null;
  /** The signals and stores that the view reads from a copy. */
  $copies$: Map<object, any> = new Map();
  /** The copies, and the computeds that the view was the first to read. */
  $ownSignals$: Set<unknown> = new Set();

  constructor(
    readonly $container$: ClientContainer,
    readonly $onClose$: (shown: boolean) => void
  ) {}

  /**
   * Gives the view its own copy of a computed, or of some fields of a signal or a store. Everyone
   * else keeps reading the original until the view is shown.
   */
  split<T>(target: Signal<T>): ComputedSignalInternal<T>;
  split<T extends object>(target: T, values: Partial<T>): void;
  split(target: object, values?: Record<string, unknown>): unknown {
    let copy = this.$copies$.get(target);
    if (copy) {
      return copy;
    }
    const container = this.$container$;
    if (target instanceof SignalImpl) {
      const computed = target instanceof ComputedSignalImpl;
      copy = computed ? target.$copy$() : new SignalImpl(container, values!.value);
      this.$copies$.set(target, copy);
      this.$ownSignals$.add(copy);
      const proto = Object.getPrototypeOf(target);
      for (const key of READS.values()) {
        Object.defineProperty(target, key, {
          configurable: true,
          get: () => (this.$isReader$() ? copy[key] : Reflect.get(proto, key, target)),
          set: (value) => Reflect.set(proto, key, value, target),
        });
      }
      if (computed) {
        target.promise = () => (this.$isReader$() ? copy.promise() : proto.promise.call(target));
        this.$splitReaders$(target.$loadingEffects$);
        this.$splitReaders$(target.$errorEffects$);
      }
      this.$splitReaders$(target.$effects$);
    } else {
      const handler = getStoreHandler(target as StoreTarget)!;
      copy = getOrCreateStore(values!, handler.$flags$, container);
      this.$copies$.set(target, copy);
      handler.get = (raw, key) =>
        key in values! && this.$isReader$()
          ? copy[key]
          : StoreHandler.prototype.get.call(handler, raw, key);
      for (const key in values) {
        this.$splitReaders$(handler.$effects$?.get(key));
      }
    }
    return copy;
  }

  /** The computeds of the visible page have a result for each page too. */
  $splitReaders$(effects: Effects) {
    if (!effects) {
      return;
    }
    for (const { consumer } of effects) {
      if (consumer instanceof ComputedSignalImpl && !this.$ownSignals$.has(consumer)) {
        this.split(consumer);
      }
    }
  }

  /** The component or element that the running code reads for. */
  $getReader$(ctx: InvokeContext | undefined = tryGetInvokeContext()): VNode | undefined {
    const consumer = ctx?.$effectSubscriber$?.consumer;
    return (ctx?.$hostElement$ ||
      (isTask(consumer)
        ? consumer.$el$
        : consumer instanceof SignalImpl
          ? (consumer as { $hostElement$?: unknown }).$hostElement$
          : consumer)) as VNode | undefined;
  }

  /** Whether the running code belongs to the view. */
  $isReader$(): boolean {
    const ctx = tryGetInvokeContext();
    const consumer = ctx?.$effectSubscriber$?.consumer;
    if (this.$ownSignals$.has(consumer)) {
      return true;
    }
    const reader = this.$getReader$(ctx);
    // Without a context the code runs after an `await`, which only the view is likely to do now.
    const isOwn = reader ? this.$contains$(reader) : !consumer;
    if (consumer instanceof ComputedSignalImpl) {
      isOwn ? this.$ownSignals$.add(consumer) : this.split(consumer);
    }
    return isOwn;
  }

  $contains$(vNode: VNode): boolean {
    const root = this.$root$;
    return !!root && (vNode === root || vnode_isDescendantOf(vNode, root));
  }

  /** Renders the first component that the owner creates outside the document. */
  $render$(owner: VNode, vNode: VNode, chore: ChoreBits): boolean {
    if (this.$owner$ !== owner || this.$root$) {
      return false;
    }
    this.$root$ = vNode;
    vNode.flags |= VNodeFlags.HasTargetElement;
    vnode_setProp(vNode, QTargetElement, this.$container$.document.createDocumentFragment());
    vNode.dirty |= chore;
    // Its visible tasks need the document.
    blockEarlyCommit(getCursorData(addCursor(this.$container$, vNode, 0))!, vNode);
    return true;
  }

  /** Whether `vNode`, which a diff no longer needs, has to stay. */
  $keep$(vNode: VNode): boolean {
    const root = this.$root$;
    if (vNode === root || vNode === this.$previous$) {
      return true;
    }
    if (this.$previous$ || vNode.parent !== root?.parent) {
      return false;
    }
    this.$previous$ = vNode;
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
    // The root can go away with a parent, together with the previous component.
    if (root && !(root.flags & VNodeFlags.Deleted)) {
      const unused = shown ? this.$previous$ : root;
      if (unused) {
        discard(container, unused);
      }
      if (shown) {
        const fragment = root.props![QTargetElement] as DocumentFragment;
        root.flags &= ~VNodeFlags.HasTargetElement;
        vnode_setProp(root, QTargetElement, null);
        vnode_insertFragment(root, fragment);
      }
    }
    for (const [target, copy] of this.$copies$.entries()) {
      restoreReads(target);
      if (shown && target instanceof ComputedSignalImpl) {
        target.$prepareMerge$(copy);
      }
    }
    this.$onClose$(shown);
    for (const [target, copy] of this.$copies$.entries()) {
      if (!shown) {
        copy.$dispose?.();
      } else if (target instanceof SignalImpl) {
        target.$merge$(copy, !root);
      } else {
        mergeStore(target as StoreTarget, copy);
      }
    }
    if (!shown) {
      // The visible page can read what the view was the first to compute.
      for (const signal of this.$ownSignals$.values()) {
        if (signal instanceof ComputedSignalImpl) {
          signal.invalidate();
        }
      }
    }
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
  const store = getStoreHandler(source as StoreTarget);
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
