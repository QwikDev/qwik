import { isDev, isServer } from '@qwik.dev/core/build';
import { qTest } from './utils/qdev';
import { isInDiscardedView } from '../client/pending-view';
import type { ClientContainer } from '../client/types';
import { cleanup } from '../client/vnode-cleanup';
import { vnode_getFirstChild, vnode_isDeleted, vnode_isVNode } from '../client/vnode-utils';
import { isSignal } from '../reactive-primitives/utils';
import { clearAllEffects } from '../reactive-primitives/cleanup';
import { invokeApply, newRenderInvokeContext, type RenderInvokeContext } from '../use/use-core';
import { type EventQRL, type UseOnEvent, type UseOnMap } from '../use/use-on';
import { isQwikComponent, type OnRenderFn } from './component.public';
import { assertDefined } from './error/assert';
import { type Props } from './jsx/jsx-runtime';
import { JSXNodeImpl, isJSXNode } from './jsx/jsx-node';
import type { JSXNodeInternal, JSXOutput } from './jsx/types/jsx-node';
import type { KnownEventNames } from './jsx/types/jsx-qwik-events';
import type { QRLInternal } from './qrl/qrl-class';
import { isQrl } from './qrl/qrl-utils';
import type { Container, HostElement } from './types';
import { EMPTY_OBJ } from './utils/flyweight';
import { logWarn } from './utils/log';
import {
  ELEMENT_PROPS,
  ELEMENT_SEQ_IDX,
  OnRenderProp,
  QVisibleAttr,
  USE_ON_LOCAL,
  USE_ON_LOCAL_SEQ_IDX,
  USE_ON_PLACEHOLDER_KEY,
} from './utils/markers';
import { MAX_RETRY_ON_PROMISE_COUNT, isPromise, maybeThen, safeCall } from './utils/promises';
import { isArray, type ValueOrPromise } from './utils/types';
import { getSubscriber } from '../reactive-primitives/subscriber';
import { EffectProperty } from '../reactive-primitives/types';
import { EventNameHtmlScope, getEventDataFromHtmlAttribute } from './utils/event-names';
import { isServerPlatform } from './platform/platform';
import type { ISsrNode, SSRContainer } from '../ssr/ssr-types';
import { ChoreBits } from './vnode/enums/chore-bits.enum';
import type { SignalImpl } from '../reactive-primitives/impl/signal-impl';
import { isTask } from '../use/use-task';

/**
 * Use `executeComponent` to execute a component.
 *
 * Component execution can be complex because of:
 *
 * - It can by async
 * - It can contain many tasks which need to be awaited
 * - Each task can run multiple times if they track signals which change.
 * - The JSX may be re-generated multiple times of a task needs to be rerun due to signal change.
 * - It needs to keep track of hook state.
 *
 * For `component$`: `renderHost` === `subscriptionHost` For inlined-components: the
 * `subscriptionHost` is a parent `component$` which needs to re-execute.
 *
 * @param container
 * @param renderHost - VNode into which the component is rendered into.
 * @param subscriptionHost - VNode which will be re-executed if the component needs to re-render.
 * @param componentQRL
 * @param props
 * @returns
 */
export const executeComponent = (
  container: Container,
  renderHost: HostElement,
  subscriptionHost: HostElement | null,
  componentQRL: OnRenderFn<unknown> | QRLInternal<OnRenderFn<unknown>> | null,
  props: Props | null
): ValueOrPromise<JSXOutput> => {
  const iCtx = newRenderInvokeContext(
    container.$locale$,
    renderHost,
    container
  ) as RenderInvokeContext;
  let componentFn: (props: unknown) => ValueOrPromise<JSXOutput>;
  container.ensureProjectionResolved(renderHost);
  let isInlineComponent = false;
  if (componentQRL === null) {
    componentQRL = container.getHostProp(renderHost, OnRenderProp)!;
    isDev && assertDefined(componentQRL, 'No Component found at this location');
  }
  if (isQrl(componentQRL)) {
    props = props || container.getHostProp(renderHost, ELEMENT_PROPS) || EMPTY_OBJ;
    // TODO is this possible? JSXNode handles this, no?
    if ('children' in props) {
      delete props.children;
    }
    componentFn = componentQRL.getFn(iCtx);
  } else if (isQwikComponent(componentQRL)) {
    const qComponentFn = componentQRL as any as (
      props: Props,
      key: string | null,
      flags: number
    ) => JSXNodeInternal;
    componentFn = () => invokeApply(iCtx, qComponentFn, [props || EMPTY_OBJ, null, 0]);
  } else {
    isInlineComponent = true;
    const inlineComponent = componentQRL as (props: Props) => JSXOutput;
    componentFn = () => invokeApply(iCtx, inlineComponent, [props || EMPTY_OBJ]);
  }

  const isSsr = qTest ? isServerPlatform() : isServer;

  const executeComponentWithPromiseExceptionRetry = (retryCount = 0): ValueOrPromise<JSXOutput> =>
    safeCall<JSXOutput, JSXOutput, JSXOutput>(
      () => {
        if (retryCount > 0 && vnode_isVNode(renderHost)) {
          clearAllEffects(container, renderHost);
        }
        if (subscriptionHost) {
          iCtx.$effectSubscriber$ = getSubscriber(subscriptionHost, EffectProperty.COMPONENT);
        }
        if (!isInlineComponent) {
          container.setHostProp(renderHost, ELEMENT_SEQ_IDX, null);
          container.setHostProp(renderHost, USE_ON_LOCAL_SEQ_IDX, null);
        }

        return maybeThen(componentFn(props), (jsx) => maybeThen(iCtx.$waitOn$, () => jsx));
      },
      (jsx) => {
        // In SSR, check if the component was marked dirty (COMPONENT bit) during execution.
        // This happens when something completes and updates reactive primitives
        // while we're waiting on $waitOn$. If so, we need to re-execute the component
        // to get fresh JSX with updated values.
        if (isSsr && !isInlineComponent) {
          const ssrNode = renderHost as ISsrNode;
          if (ssrNode.dirty & ChoreBits.COMPONENT) {
            ssrNode.dirty &= ~ChoreBits.COMPONENT;
            if (retryCount < MAX_RETRY_ON_PROMISE_COUNT) {
              return executeComponentWithPromiseExceptionRetry(retryCount + 1);
            }
          }
        }

        const useOnEvents = container.getHostProp<UseOnMap>(renderHost, USE_ON_LOCAL);
        if (useOnEvents) {
          return addUseOnEvents(container, jsx, useOnEvents);
        }
        return jsx;
      },
      (err) => {
        if (isPromise(err) && retryCount < MAX_RETRY_ON_PROMISE_COUNT) {
          if (vnode_isDeleted(renderHost)) {
            clearAllEffects(container, renderHost);
          }
          return err.then(() => {
            const retry = () => executeComponentWithPromiseExceptionRetry(++retryCount);
            if (!vnode_isDeleted(renderHost)) {
              return retry();
            }
            // Retrying a discarded page would restart its loaders.
            if (
              isInlineComponent ||
              vnode_getFirstChild(renderHost) ||
              isInDiscardedView(renderHost)
            ) {
              return null;
            }
            // Finish its first render: a next task may complete what the page shows.
            const release = () => {
              cleanup(container as ClientContainer, [], renderHost);
              return null;
            };
            return safeCall(retry, release, release);
          }) as Promise<JSXOutput>;
        } else {
          if (retryCount >= MAX_RETRY_ON_PROMISE_COUNT) {
            throw new Error(`Max retry count of component execution reached`);
          }
          throw err;
        }
      }
    );
  return executeComponentWithPromiseExceptionRetry();
};

/**
 * Adds `useOn` events to the JSX output.
 *
 * @param jsx The JSX output to modify.
 * @param useOnEvents The `useOn` events to add.
 * @returns The modified JSX output.
 */
function addUseOnEvents(
  container: Container,
  jsx: JSXOutput,
  useOnEvents: UseOnMap
): ValueOrPromise<JSXNodeInternal<string> | null | JSXOutput> {
  const jsxElement = findFirstElementNode(jsx);
  let jsxResult = jsx;
  return maybeThen(jsxElement, (jsxElement) => {
    // headless components are components that don't render a real DOM element
    const isHeadless = !jsxElement;
    // placeholder element is a <script> element that is used to add events to the document or window
    let placeholderElement: JSXNodeInternal<string> | null = null;
    for (const key in useOnEvents) {
      if (Object.prototype.hasOwnProperty.call(useOnEvents, key)) {
        let targetElement = jsxElement;
        let eventKey = key;

        if (isHeadless) {
          // if the component is headless, we need to add the event to the placeholder element
          if (
            key === QVisibleAttr ||
            key.startsWith(EventNameHtmlScope.document) ||
            key.startsWith(EventNameHtmlScope.window)
          ) {
            if (!placeholderElement) {
              placeholderElement = createPlaceholderScriptNode();
              // A headless component that projects the document root (e.g. wrapping `<head>`/`<body>`
              // in a `<Slot/>`) would otherwise place the placeholder `<script>` as a direct child of
              // `<html>`, which is invalid. On the server let the container defer it into `<head>`.
              const isSsr = qTest ? isServerPlatform() : isServer;
              if (
                !(isSsr && (container as SSRContainer).$deferRootPlaceholder$(placeholderElement))
              ) {
                jsxResult = injectPlaceholderElement(jsxResult, placeholderElement);
              }
            }
            targetElement = placeholderElement;
          } else {
            if (isDev) {
              const sourceLocation = getUseOnSourceLocation(useOnEvents[key].qrls);
              logWarn(
                'You are trying to add an event "' +
                  key +
                  '" using `useOn` hook, ' +
                  'but a node to which you can add an event is not found. ' +
                  'Please make sure that the component outputs a DOM element.' +
                  (sourceLocation ? ` Offending \`useOn\`: ${sourceLocation}.` : '')
              );
            }
            continue;
          }
        }
        if (targetElement) {
          if (targetElement.type === 'script' && key === QVisibleAttr) {
            eventKey = 'q-d:qinit';
            if (isDev) {
              const sourceLocation = getUseOnSourceLocation(useOnEvents[key].qrls);
              logWarn(
                `You are trying to add the event "${key}" ` +
                  'using the `useVisibleTask$` hook with the "intersection-observer" strategy, ' +
                  'but this only works when the component outputs a DOM element. Falling back to ' +
                  '"document-ready" instead.' +
                  (sourceLocation ? ` Offending \`useVisibleTask$\`: ${sourceLocation}.` : '')
              );
            }
          }
          addUseOnEvent(targetElement, eventKey, useOnEvents[key]);
        }
      }
    }
    return jsxResult;
  });
}

function getUseOnSourceLocation(eventQrls: EventQRL<KnownEventNames>[]): string | null {
  for (let i = 0; i < eventQrls.length; i++) {
    const eventQrl = eventQrls[i];
    const task = eventQrl?.getCaptured()?.[0];
    if (isTask(task)) {
      const dev = task.$qrl$.dev;
      if (dev?.file) {
        return typeof dev.lo === 'number' && typeof dev.hi === 'number'
          ? `${dev.file}:${dev.lo}-${dev.hi}`
          : dev.file;
      }
    }
  }
  return null;
}

/**
 * Adds an event to the JSX element.
 *
 * @param jsxElement The JSX element to add the event to.
 * @param key The event name.
 * @param value The event value.
 */
function addUseOnEvent(jsxElement: JSXNodeInternal, key: string, value: UseOnEvent) {
  // These handlers are always there, so they go in constProps
  const props = (jsxElement.constProps ||= {} as Props);
  const qrls = value.qrls;
  const handlers = withoutUseOnHandlers(props[key], qrls).concat(qrls);
  const varProp = jsxElement.varProps[key];
  if (varProp) {
    // we need to demote the handlers to varProps
    jsxElement.varProps[key] = withoutUseOnHandlers(varProp, qrls).concat(handlers);
    props[key] = undefined;
  } else {
    props[key] = handlers;
  }

  const capture = value.capture;
  const preventdefault = value.preventdefault;
  const stoppropagation = value.stoppropagation;
  if (!capture && !preventdefault && !stoppropagation) {
    return;
  }
  const [, eventName] = getEventDataFromHtmlAttribute(key);
  capture && addUseOnModifier(jsxElement, eventName, 'capture');
  preventdefault && addUseOnModifier(jsxElement, eventName, 'preventdefault');
  stoppropagation && addUseOnModifier(jsxElement, eventName, 'stoppropagation');
}

/**
 * Returns the handlers as an array, without the `useOn` handlers at its end.
 *
 * A JSX node that is reused across renders (or resumed from SSR) still ends with the `useOn`
 * handlers of the previous render, maybe as other QRL instances.
 */
function withoutUseOnHandlers(handlers: unknown, qrls: EventQRL<KnownEventNames>[]): unknown[] {
  const list = handlers == null ? [] : isArray(handlers) ? handlers : [handlers];
  const start = list.length - qrls.length;
  const endsWithUseOnHandlers =
    start >= 0 && qrls.every((qrl, i) => isSameHandler(list[start + i], qrl));
  return endsWithUseOnHandlers ? list.slice(0, start) : list;
}

/** Whether both are the same QRL: the same symbol with the same captured values. */
function isSameHandler(handler: unknown, qrl: EventQRL<KnownEventNames>): boolean {
  if (handler === qrl) {
    return true;
  }
  // element handlers can also be nested arrays or empty
  if (!isQrl(handler) || !isQrl(qrl) || handler.getSymbol() !== qrl.getSymbol()) {
    return false;
  }
  const captured = handler.getCaptured();
  const qrlCaptured = qrl.getCaptured();
  if (!captured || !qrlCaptured) {
    return captured === qrlCaptured;
  }
  return (
    captured.length === qrlCaptured.length && captured.every((value, i) => value === qrlCaptured[i])
  );
}

function addUseOnModifier(
  jsxElement: JSXNodeInternal,
  eventName: string,
  modifier: keyof Omit<UseOnEvent, 'qrls'>
) {
  const key = `${modifier}:${eventName}`;
  const varProps = jsxElement.varProps;
  if (varProps === EMPTY_OBJ) {
    jsxElement.varProps = {};
  }
  jsxElement.varProps[key] = true;
}

/**
 * Finds the first element node in the JSX output.
 *
 * @param jsx The JSX output to search.
 * @returns The first element node or null if no element node is found.
 */
function findFirstElementNode(jsx: JSXOutput): ValueOrPromise<JSXNodeInternal<string> | null> {
  const queue: any[] = [jsx];
  while (queue.length) {
    const jsx = queue.shift();
    if (isJSXNode(jsx)) {
      if (typeof jsx.type === 'string') {
        return jsx as JSXNodeInternal<string>;
      }
      queue.push(jsx.children);
    } else if (isArray(jsx)) {
      queue.push(...jsx);
    } else if (isPromise<JSXOutput>(jsx)) {
      return maybeThen(jsx, (jsx) => findFirstElementNode(jsx));
    } else if (isSignal(jsx)) {
      return findFirstElementNode((jsx as SignalImpl).untrackedValue);
    }
  }
  return null;
}

/**
 * Injects a placeholder <script> element into the JSX output.
 *
 * This is necessary for headless components (components that don't render a real DOM element) to
 * have an anchor point for `useOn` event listeners that target the document or window.
 *
 * @param jsx The JSX output of the component.
 * @param placeholder The placeholder element to inject.
 * @returns The JSX output with the placeholder as its last sibling.
 */
function injectPlaceholderElement(jsx: JSXOutput, placeholder: JSXNodeInternal<string>): JSXOutput {
  return isArray(jsx) ? [...jsx, placeholder] : [jsx, placeholder];
}

/** @returns An empty <script> element for adding qwik metadata attributes to */
function createPlaceholderScriptNode(): JSXNodeInternal<string> {
  return new JSXNodeImpl('script', null, { hidden: '' }, null, 0, USE_ON_PLACEHOLDER_KEY);
}
