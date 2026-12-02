import type { ValueOrPromise } from '../../shared/utils/types';
import { SubscriberFlags } from '../../reactive/flags';
import { defaultScheduler, type Scheduler } from '../../runtime/scheduler';
import { SubscriberKind, type ForBlockSubscriber } from '../../runtime/subscriber';
import type { Source } from '../../reactive/source';
import { runWithCollector, runWithCollector0 } from '../../reactive/tracking';
import type { Owner } from '../../runtime/owner';
import type { ForBlock } from '../for/for';
import {
  applyDomProps,
  ownedDomProps,
  patchAttrValue,
  serializeAttrExpressionValue,
  writeSerializedAttr,
} from './dom-props';
import { DomEffect, registerDomEffect } from './dom-effect';
import { readTrackedValue, type TextExpressionValue } from './text-effect';
import { fastFirstChild } from '../../runtime/fast-getters';
import { _textValue } from '../../shared/utils/character-escaping';
import { removeEvent, setEvent } from '../event/event';
import type { CapturedEventHandler, QDispatchHandler } from '../../shared/types';
import {
  CheckedAttr,
  ClassAttr,
  DangerousInnerHTMLAttr,
  EMPTY_ARRAY,
  StyleAttr,
  ValueAttr,
} from '../../utils/consts';
import { invokeCaptured } from '../../shared/qrl/qrl-captures';
import { isPromise, safeCall } from '../../shared/utils/promises';
import { handleError } from '../content/catch-boundary';

export type AttrExpressionFn<TArgs extends unknown[] = unknown[]> = (
  ...args: TArgs
) => ValueOrPromise<unknown>;
type DomPropsFn<TArgs extends unknown[] = unknown[]> = (
  ...args: TArgs
) => Record<string, unknown> | null | undefined;
export type EventExpressionFn<TArgs extends unknown[] = unknown[]> = (...args: TArgs) => unknown;
export type DomBatchFn = () => ValueOrPromise<void>;

const CACHED_UNDEFINED = Symbol();

function getAttributeCacheValue(name: string, value: unknown): unknown {
  if (
    name === ValueAttr ||
    name === CheckedAttr ||
    name === DangerousInnerHTMLAttr ||
    (value !== null && (typeof value === 'object' || typeof value === 'function'))
  ) {
    return undefined;
  }
  return value === undefined ? CACHED_UNDEFINED : value;
}

function isClassOrStyleObject(name: string, value: unknown): boolean {
  return (
    (name === ClassAttr || name === StyleAttr) &&
    value !== null &&
    typeof value === 'object' &&
    !isPromise(value)
  );
}

/** Writes the attribute unless `written` records the same value; returns the next record. */
export function patchCachedAttr(
  element: Element,
  name: string,
  value: unknown,
  written: unknown,
  styleScopedId?: string
): unknown {
  if (isClassOrStyleObject(name, value)) {
    // A new object often serializes to what is already written: compare that, not the object.
    const serialized = serializeAttrExpressionValue(name, value, styleScopedId);
    const next = serialized ?? CACHED_UNDEFINED;
    if (next !== written) {
      writeSerializedAttr(element, name, serialized);
    }
    return next;
  }
  const next = getAttributeCacheValue(name, value);
  if (next === undefined || !Object.is(next, written)) {
    patchAttrValue(element, name, value, styleScopedId);
  }
  return next;
}

abstract class AttributeEffect extends DomEffect {
  private previousValue: unknown = undefined;
  abstract readonly element: Element;

  get node(): Element {
    return this.element;
  }

  protected patchAttribute(element: Element, name: string, value: unknown, styleScopedId?: string) {
    if (isPromise(value)) {
      this.previousValue = undefined;
      return patchAttrValue(element, name, value, styleScopedId);
    }
    this.previousValue = patchCachedAttr(element, name, value, this.previousValue, styleScopedId);
  }
}

export class AttrEffect extends AttributeEffect {
  constructor(
    readonly element: Element,
    readonly name: string,
    readonly source: unknown,
    scheduler?: Scheduler,
    readonly styleScopedId?: string
  ) {
    super(scheduler);
  }

  execute(): ValueOrPromise<void> {
    return this.patchAttribute(
      this.element,
      this.name,
      readTrackedValue(this.source),
      this.styleScopedId
    );
  }
}

export class AttrExpressionEffect<TArgs extends unknown[] = unknown[]> extends AttributeEffect {
  constructor(
    readonly element: Element,
    readonly name: string,
    readonly args: TArgs,
    readonly fn: AttrExpressionFn<TArgs>,
    scheduler?: Scheduler,
    readonly styleScopedId?: string
  ) {
    super(scheduler);
  }

  execute(): ValueOrPromise<void> {
    return this.patchAttribute(
      this.element,
      this.name,
      invokeCaptured(this.fn, this.args, this, this.args),
      this.styleScopedId
    );
  }
}

export class PropsEffect<TArgs extends unknown[] = unknown[]> extends DomEffect {
  private prevProps: Record<string, unknown> | null = null;

  constructor(
    readonly element: Element,
    readonly args: TArgs,
    readonly fn: DomPropsFn<TArgs>,
    scheduler?: Scheduler,
    readonly styleScopedId?: string
  ) {
    super(scheduler);
  }

  get node(): Element {
    return this.element;
  }

  execute(): void {
    // A resumed element already carries the server's attributes; the first run diffs against them.
    this.prevProps ??= ownedDomProps(this.element);
    this.prevProps = applyDomProps(
      this.element,
      invokeCaptured(this.fn, this.args, this, this.args),
      this.prevProps,
      this.styleScopedId
    );
  }
}

export class EventEffect<TArgs extends unknown[] = unknown[]> extends DomEffect {
  constructor(
    readonly element: Element,
    readonly name: string,
    readonly args: TArgs,
    readonly fn: EventExpressionFn<TArgs>,
    scheduler?: Scheduler,
    readonly before: readonly QDispatchHandler[] = EMPTY_ARRAY,
    readonly after: readonly QDispatchHandler[] = EMPTY_ARRAY
  ) {
    super(scheduler);
  }

  get node(): Element {
    return this.element;
  }

  execute(): void {
    const handlers = resolveEventHandlers(
      invokeCaptured(this.fn, this.args, this, this.args),
      this.before,
      this.after
    );
    if (handlers === null) {
      removeEvent(this.element, this.name);
    } else {
      setEvent(this.element, this.name, handlers);
    }
  }
}

export class ForBlockSubscription<T = unknown> implements ForBlockSubscriber {
  readonly kind = SubscriberKind.ForBlock;
  owner: Owner | null = null;
  flags = SubscriberFlags.None;
  deps: Source[] | null = null;

  constructor(
    readonly block: ForBlock<T>,
    readonly scheduler: Scheduler = defaultScheduler
  ) {}

  run(): ValueOrPromise<void> {
    return safeCall(
      () => this.block.run(this),
      () => {},
      (error) => handleError(this.owner, error, this.block.start)
    );
  }
}

export class DomBatchEffect<T = unknown> extends DomEffect {
  declare readonly root: Element;
  declare readonly source: T;
  [key: `text${number}`]: Text | undefined;
  [key: `value${number}`]: string | number | bigint | undefined;
  [key: `attr${number}`]: unknown;

  constructor(
    readonly fn: (effect: DomBatchEffect<T>, ...initialParents: Element[]) => ValueOrPromise<void>,
    scheduler?: Scheduler,
    root?: Element,
    source?: T
  ) {
    super(scheduler);
    if (root !== undefined) {
      this.root = root;
      this.source = source!;
    }
  }

  get node(): Element | undefined {
    return this.root;
  }

  execute(): ValueOrPromise<void> {
    if (this.root === undefined) {
      return (this.fn as DomBatchFn)();
    }
    return this.fn(this);
  }

  patchText(
    target: `text${number}`,
    previous: `value${number}`,
    locate: (root: Element) => Element,
    value: ValueOrPromise<TextExpressionValue>,
    stringify = false,
    initialParent?: Element
  ): ValueOrPromise<void> {
    if (isPromise(value)) {
      return this.trackPromise(value, (resolved) => {
        this.patchText(target, previous, locate, resolved, stringify, initialParent);
      });
    }
    const nextValue = stringify
      ? String(value)
      : typeof value === 'number' || typeof value === 'bigint'
        ? value
        : _textValue(value);
    if (initialParent !== undefined) {
      initialParent.textContent = String(nextValue);
      this[previous] = nextValue;
      return;
    }
    const oldValue = this[previous];
    if (nextValue === oldValue) {
      return;
    }
    const normalized = String(nextValue);
    if (oldValue !== undefined && normalized === String(oldValue)) {
      this[previous] = nextValue;
      return;
    }
    if (oldValue === undefined) {
      locate(this.root).textContent = normalized;
      this[previous] = nextValue;
      return;
    }
    let text = this[target];
    if (text === undefined) {
      const element = locate(this.root);
      text = (fastFirstChild(element) as Text | null) ?? undefined;
      if (text === undefined) {
        text = element.ownerDocument.createTextNode(normalized);
        element.appendChild(text);
      } else {
        text.data = normalized;
      }
      this[target] = text;
    } else {
      text.data = normalized;
    }
    this[previous] = nextValue;
  }
}

export function createLazyDomBatchEffect<T>(
  root: Element,
  source: T,
  fn: (effect: DomBatchEffect<T>, ...initialParents: Element[]) => ValueOrPromise<void>,
  scheduler?: Scheduler,
  ...initialParents: Element[]
): DomBatchEffect<T> {
  const effect = registerDomEffect(new DomBatchEffect(fn, scheduler, root, source));
  runWithCollector(effect, fn, effect, ...initialParents);
  return effect;
}

export class ResumedDomBatchEffect extends DomEffect {
  declare readonly node: undefined;

  constructor(
    readonly effects: DomEffect[],
    scheduler?: Scheduler
  ) {
    super(scheduler);
  }

  execute(): ValueOrPromise<void> {
    let pending: Promise<void>[] | undefined;
    for (let i = 0; i < this.effects.length; i++) {
      const effect = this.effects[i];
      let value: ValueOrPromise<void>;
      try {
        value = effect.execute();
      } catch (error) {
        // the batch has no node of its own, and one failure must not skip the rest
        value = handleError(this.owner, error, effect.node);
      }
      if (isPromise(value)) {
        (pending ??= []).push(value);
      }
    }
    return pending === undefined ? undefined : Promise.all(pending).then(() => undefined);
  }
}

export function createAttrEffect(
  element: Element,
  name: string,
  source: unknown,
  scheduler?: Scheduler,
  styleScopedId?: string
): AttrEffect {
  return registerDomEffect(new AttrEffect(element, name, source, scheduler, styleScopedId));
}

export function createAttrExpressionEffect<TArgs extends unknown[]>(
  element: Element,
  name: string,
  args: TArgs,
  fn: AttrExpressionFn<TArgs>,
  scheduler?: Scheduler,
  styleScopedId?: string
): AttrExpressionEffect<TArgs> {
  return registerDomEffect(
    new AttrExpressionEffect(element, name, args, fn, scheduler, styleScopedId)
  );
}

export function createPropsEffect<TArgs extends unknown[]>(
  element: Element,
  args: TArgs,
  fn: DomPropsFn<TArgs>,
  scheduler?: Scheduler,
  styleScopedId?: string
): PropsEffect<TArgs> {
  return registerDomEffect(new PropsEffect(element, args, fn, scheduler, styleScopedId));
}

export function createEventEffect<TArgs extends unknown[]>(
  element: Element,
  name: string,
  args: TArgs,
  fn: EventExpressionFn<TArgs>,
  scheduler?: Scheduler,
  before: readonly QDispatchHandler[] = EMPTY_ARRAY,
  after: readonly QDispatchHandler[] = EMPTY_ARRAY
): EventEffect<TArgs> {
  return registerDomEffect(new EventEffect(element, name, args, fn, scheduler, before, after));
}

export function createDomBatchEffect(fn: DomBatchFn, scheduler?: Scheduler): DomBatchEffect {
  const effect = registerDomEffect(new DomBatchEffect(fn, scheduler));
  runWithCollector0(effect, fn);
  return effect;
}

export function resolveEventHandlers(
  value: unknown,
  before: readonly QDispatchHandler[] = EMPTY_ARRAY,
  after: readonly QDispatchHandler[] = EMPTY_ARRAY
): QDispatchHandler | QDispatchHandler[] | null {
  if (before.length === 0 && after.length === 0 && !isEventHandlerList(value)) {
    return value == null || value === false ? null : (value as QDispatchHandler);
  }

  const handlers: QDispatchHandler[] = [];
  appendEventHandlers(handlers, before);
  appendEventHandlers(handlers, value);
  appendEventHandlers(handlers, after);
  return handlers.length === 0 ? null : handlers.length === 1 ? handlers[0] : handlers;
}

function appendEventHandlers(handlers: QDispatchHandler[], value: unknown): void {
  if (isEventHandlerList(value)) {
    for (let i = 0; i < value.length; i++) {
      appendEventHandlers(handlers, value[i]);
    }
    return;
  }
  if (value != null && value !== false) {
    handlers.push(value as QDispatchHandler);
  }
}

const isEventHandlerList = (value: unknown): value is unknown[] =>
  Array.isArray(value) && (value as CapturedEventHandler)._qRun === undefined;
