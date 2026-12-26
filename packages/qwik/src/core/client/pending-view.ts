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
import { getStoreHandler } from '../reactive-primitives/impl/store';
import type { ComputedSignalInternal, Signal } from '../reactive-primitives/signal.public';
import {
  ComputedSignalFlags,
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
import { activeView, tryGetInvokeContext, type InvokeContext } from '../use/use-core';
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

const getSource = (target: object) => getStoreHandler(target) ?? (target as SignalImpl<unknown>);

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
  /** The signals and stores that the view reads from a copy. */
  $copies$: Map<object, any> = new Map();
  /** Explicit overrides stay private even if the visible page writes. */
  $overrides$ = new Map<object, object>();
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
  split<T extends object>(target: T, values: Partial<T>): T;
  split(target: object, values?: Record<string, unknown>): unknown {
    let copy = this.$copies$.get(target);
    if (copy) {
      return copy;
    }
    const source = getSource(target);
    copy = source.$copy$(this.$container$, values!, target);
    if (values) {
      this.$overrides$.set(target, values);
    }
    this.$copies$.set(target, copy);
    this.$ownSignals$.add(copy);
    source.$pendingView$ = this;
    source.$splitEffects$(this, values!);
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

  $scopeFor$(ctx: InvokeContext, inherited: boolean) {
    const reader = ctx.$effectSubscriber$?.consumer;
    if (reader instanceof ComputedSignalImpl) {
      return this.$ownSignals$.has(reader);
    }
    const host = ctx.$hostElement$ ?? reader?.$hostElement$;
    return host ? this.$contains$(host as VNode) : inherited;
  }

  $write$(source: object, key: string, value: any, remove = false) {
    if (this.$ownSignals$.has(source) || this.$container$.$pendingView$ !== this) {
      return false;
    }
    const own = activeView() === this;
    const overrides = this.$overrides$.get(source);
    if (!own && (!overrides || Object.hasOwn(overrides, key))) {
      return false;
    }
    const copy = this.$copies$.get(source) ?? this.split(source, {});
    if (remove) {
      delete copy[key];
    } else {
      copy[key] = value;
    }
    return own;
  }

  $readCopy$<T extends object>(target: T, state = false): T | undefined {
    const own = activeView() === this;
    let copy = this.$copies$.get(target);
    if (
      !copy &&
      own &&
      target instanceof ComputedSignalImpl &&
      target.$flags$ & ComputedSignalFlags.INVALID &&
      target.$untrackedValue$ === NEEDS_COMPUTATION &&
      !target.$current$?.$promise$ &&
      !this.$ownSignals$.has(target)
    ) {
      copy = this.split(target);
      copy.$origin$ = target;
    }
    if (!copy) {
      return;
    }
    const reader = tryGetInvokeContext()?.$effectSubscriber$?.consumer;
    if (copy instanceof ComputedSignalImpl && copy.$origin$) {
      if (!own) {
        const wait = (copy.$wait$ ||= new Promise<void>((resolve) => (copy.$release$ = resolve)));
        if (!state) {
          throw wait;
        }
        copy.$origin$.$untrackedPending$ = copy.$untrackedPending$;
        return;
      }
      if (reader instanceof ComputedSignalImpl) {
        (copy.$parents$ ||= new Set()).add(reader);
      }
    } else if (reader instanceof ComputedSignalImpl) {
      if (own) {
        reader.$separate$();
      } else {
        this.split(reader);
      }
    }
    return own ? copy : undefined;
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
    for (const [target, copy] of this.$copies$) {
      getSource(target).$pendingView$ = undefined;
      if (!shown && !(copy instanceof ComputedSignalImpl && copy.$wait$)) {
        copy.$dispose?.();
        this.$copies$.delete(target);
      } else if (target instanceof ComputedSignalImpl) {
        target.$prepareMerge$(copy);
      }
    }
    this.$onClose$(shown);
    for (const [target, copy] of this.$copies$) {
      getSource(target).$merge$(copy, !root, target);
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
