import { getDomContainer, whenContainerDataReady } from '../client/dom-container';
import { vnode_isDeleted } from '../client/vnode-utils';
import { BackRef } from '../reactive-primitives/backref';
import { CatchPhase, tagErrorPhase } from '../shared/error/error-handling';
import { clearAllEffects } from '../reactive-primitives/cleanup';
import { type Signal } from '../reactive-primitives/signal.public';
import { isServerPlatform } from '../shared/platform/platform';
import {
  _capturesObj,
  deserializeCaptureDeltas,
  setCaptures,
  type QRLInternal,
} from '../shared/qrl/qrl-class';
import { modulepreloadAtLowPriority } from '../preloader/bridge';
import { toImportUrl } from '../shared/platform/platform';
import { assertQrl } from '../shared/qrl/qrl-utils';
import type { QRL } from '../shared/qrl/qrl.public';
import { type Container, type HostElement } from '../shared/types';
import { TaskEvent } from '../shared/utils/markers';
import { qTest } from '../shared/utils/qdev';
import { isPromise, maybeThen, safeCall } from '../shared/utils/promises';
import { type ValueOrPromise } from '../shared/utils/types';
import { ChoreBits } from '../shared/vnode/enums/chore-bits.enum';
import { markVNodeDirty } from '../shared/vnode/vnode-dirty';
import { newInvokeContext } from './use-core';
import { useSequentialScope } from './use-sequential-scope';
import { cleanupAsyncDestroyable } from './utils/destroyable';
import { cleanupFn, trackFn } from './utils/tracker';
import { Brand, brandClass, hasBrand } from '../shared/utils/brand';
import { isBrowser, isDev } from '@qwik.dev/core/build';
import { logDoubleRun } from '../shared/qrl/double-run';
import { codeStartOf, whenCodeReady } from '../shared/qrl/wait-for-code';

/** @internal */
export const enum TaskFlags {
  VISIBLE_TASK = 1 << 0,
  TASK = 1 << 1,
  DIRTY = 1 << 2,
  RENDER_BLOCKING = 1 << 3,
  NEEDS_CLEANUP = 1 << 4,
  EVENTS_REGISTERED = 1 << 5,
  EXECUTED = 1 << 6,
}

// <docs markdown="../readme.md#Tracker">
// !!DO NOT EDIT THIS COMMENT DIRECTLY!!!
// (edit ../readme.md#Tracker instead and run `pnpm docs.sync`)
/**
 * Used to signal to Qwik which state should be watched for changes.
 *
 * The `Tracker` is passed into the `taskFn` of `useTask`. It is intended to be used to wrap state
 * objects in a read proxy which signals to Qwik which properties should be watched for changes. A
 * change to any of the properties causes the `taskFn` to rerun.
 *
 * ### Example
 *
 * The `obs` passed into the `taskFn` is used to mark `state.count` as a property of interest. Any
 * changes to the `state.count` property will cause the `taskFn` to rerun.
 *
 * ```tsx
 * const Cmp = component$(() => {
 *   const store = useStore({ count: 0, doubleCount: 0 });
 *   const signal = useSignal(0);
 *   useTask$(({ track }) => {
 *     // Any signals or stores accessed inside the task will be tracked
 *     const count = track(() => store.count);
 *     // For stores you can also pass the store and specify the property
 *     track(store, 'count');
 *     // You can also pass a signal to track() directly
 *     const signalCount = track(signal);
 *     store.doubleCount = count + signalCount;
 *   });
 *   return (
 *     <div>
 *       <span>
 *         {store.count} / {store.doubleCount}
 *       </span>
 *       <button
 *         onClick$={() => {
 *           store.count++;
 *           signal.value++;
 *         }}
 *       >
 *         +
 *       </button>
 *     </div>
 *   );
 * });
 * ```
 *
 * @public
 * @see `useTask`
 */
// </docs>
export interface Tracker {
  /**
   * Include the expression using stores / signals to track:
   *
   * ```tsx
   * track(() => store.count);
   * ```
   *
   * The `track()` function also returns the value of the scoped expression:
   *
   * ```tsx
   * const count = track(() => store.count);
   * ```
   */
  <T>(fn: () => T): T;

  /**
   * Used to track the whole object. If any property of the passed store changes, the task will be
   * scheduled to run. Also accepts signals.
   *
   * Note that the change tracking is not deep. If you want to track changes to nested properties,
   * you need to use `track` on each of them.
   *
   * ```tsx
   * track(store); // returns store
   * track(signal); // returns signal.value
   * ```
   */
  <T extends object>(obj: T): T extends Signal<infer U> ? U : T;

  /**
   * Used to track to track a specific property of an object.
   *
   * Note that the change tracking is not deep. If you want to track changes to nested properties,
   * you need to use `track` on each of them.
   *
   * ```tsx
   * track(store, 'propA'); // returns store.propA
   * ```
   */
  <T extends object, P extends keyof T>(obj: T, prop: P): T[P];
}

/** @public */
export interface TaskCtx {
  track: Tracker;
  cleanup: (callback: () => ValueOrPromise<void>) => void;
}

/** @public */
export type TaskFn = (ctx: TaskCtx) => ValueOrPromise<void | (() => ValueOrPromise<void>)>;

/** @public */
export interface TaskOptions {
  /** Block the rendering of the component until the task completes. Default is `true` */
  deferUpdates?: boolean;
}

/** @internal */
export const useTaskQrl = (qrl: QRL<TaskFn>, opts?: TaskOptions): void => {
  const { val, set, iCtx, i } = useSequentialScope<1 | Task>();
  if (val) {
    return;
  }
  assertQrl(qrl);
  set(1);

  const taskFlags =
    // enabled by default
    opts?.deferUpdates === false ? 0 : TaskFlags.RENDER_BLOCKING;

  const task = new Task(
    TaskFlags.DIRTY | TaskFlags.TASK | taskFlags,
    i,
    iCtx.$hostElement$,
    qrl,
    null
  );
  // In V2 we add the task to the sequential scope. We need to do this
  // in order to be able to retrieve it later when the parent element is
  // deleted and we need to be able to release the task subscriptions.
  set(task);
  const container = iCtx.$container$;
  const { $waitOn$: waitOn } = iCtx;
  const result = maybeThen(waitOn, () => runTask(task, container, iCtx.$hostElement$));
  if (isPromise(result)) {
    iCtx.$waitOn$ = result;
  }
};

export const runTask = (
  task: Task,
  container: Container,
  host: HostElement
): ValueOrPromise<void> => {
  const pendingTask = task.$taskPromise$;
  if (pendingTask) {
    return pendingTask;
  }
  if (qTest ? isServerPlatform() : !isBrowser) {
    return runTaskNow(task, container, host);
  }
  let waiting: ValueOrPromise<void> = undefined;
  const endWait = () => {
    if (task.$taskPromise$ === waiting) {
      task.$taskPromise$ = null;
    }
  };
  waiting = whenCodeReady(
    container,
    codeStartOf(container, task.$qrl$ as QRLInternal),
    () => {
      endWait();
      return runTaskNow(task, container, host);
    },
    (error) => {
      endWait();
      if (!vnode_isDeleted(host)) {
        container.handleError(error, host, CatchPhase.Hook);
      }
    }
  );
  if (isPromise(waiting)) {
    task.$taskPromise$ = waiting;
  }
  return waiting;
};

const runTaskNow = (
  task: Task,
  container: Container,
  host: HostElement,
  isRetry = false
): ValueOrPromise<void> => {
  const handleError = (reason: unknown) => {
    tagErrorPhase(reason, CatchPhase.Hook);
    container.handleError(reason, host, CatchPhase.Hook);
  };

  let taskPromise: Promise<void> | null = null;
  const result = maybeThen(cleanupAsyncDestroyable(task, handleError), () => {
    const isRerun = !isRetry && task.$flags$ & TaskFlags.EXECUTED;
    if (isRerun && vnode_isDeleted(host)) {
      return;
    }
    // Clear DIRTY here, not before awaiting cleanup, so only invalidations
    // during the new run trigger a reschedule.
    task.$flags$ = (task.$flags$ & ~TaskFlags.DIRTY) | TaskFlags.EXECUTED;
    const iCtx = newInvokeContext(container.$locale$, host, TaskEvent);
    iCtx.$container$ = container;
    let invalidated = false;
    const isCurrent = () => !invalidated && !vnode_isDeleted(host);
    const handleRunError = (error: unknown) => {
      if (isCurrent()) {
        handleError(error);
      }
    };
    const taskFn = task.$qrl$.getFn(iCtx, () => {
      if (invalidated) {
        return false;
      }
      clearAllEffects(container, task);
    }) as TaskFn;

    const track = trackFn(task, container, isCurrent);
    const [cleanup, registerDestroy] = cleanupFn(task, handleError);

    const taskApi: TaskCtx = { track, cleanup };
    const bodyResult = safeCall(
      () => taskFn(taskApi),
      cleanup,
      (err: unknown) => {
        // If a Promise is thrown, that means we need to re-run the task.
        if (isPromise(err)) {
          return err.then(() => {
            if (!invalidated && task.$taskPromise$ === taskPromise) {
              task.$interruptRun$ = undefined;
              task.$taskPromise$ = null;
              isDev && !isServerPlatform() && logDoubleRun(err, task.$qrl$);
              return runTaskNow(task, container, host, true);
            }
          }, handleRunError);
        } else {
          handleRunError(err);
        }
      }
    );
    const runResult = maybeThen(bodyResult, () => {
      if (vnode_isDeleted(host)) {
        return cleanupAsyncDestroyable(task, handleError);
      }
    });
    if (!isPromise(runResult) || isServerPlatform()) {
      return runResult;
    }
    registerDestroy();
    return new Promise<void>((resolve, reject) => {
      task.$interruptRun$ = () => {
        if (!invalidated) {
          invalidated = true;
          queueMicrotask(resolve);
        }
      };
      runResult.then(resolve, reject);
      if (task.$flags$ & TaskFlags.DIRTY) {
        task.$interruptRun$();
      }
    });
  });

  if (isPromise(result)) {
    taskPromise = result.finally(() => {
      if (task.$taskPromise$ === taskPromise) {
        task.$interruptRun$ = undefined;
        task.$taskPromise$ = null;
        if (task.$flags$ & TaskFlags.DIRTY) {
          markVNodeDirty(container, host, ChoreBits.TASKS);
        }
      }
    });
    task.$taskPromise$ = taskPromise;
    return taskPromise;
  }

  return result;
};

/** @internal */
export class Task<T = unknown, B = T> extends BackRef {
  $destroyPromise$: Promise<void> | undefined;
  declare $interruptRun$?: () => void;
  $taskPromise$: Promise<void> | null = null;

  constructor(
    public $flags$: TaskFlags,
    public $index$: number,
    public $hostElement$: HostElement,
    public $qrl$: QRLInternal<T>,
    public $destroy$: (() => void) | null
  ) {
    super();
  }
}
brandClass(Task, Brand.Task);
/** @internal */
export const isTask = (value: any): value is Task => {
  return hasBrand(value, Brand.Task);
};

/**
 * Used internally as a qwikloader event handler to schedule a task. The `this` context is the
 * captures part of the QRL, provided by qwikloader.
 *
 * @internal
 */
export function scheduleTask(this: string, _event: Event, element: Element) {
  if (!element.isConnected) {
    // The element can leave the page while this handler loads
    return;
  }
  const container = getDomContainer(element);
  return whenContainerDataReady(container, () => {
    if (typeof this === 'string') {
      setCaptures(deserializeCaptureDeltas(container, this));
    }
    const task = _capturesObj._![0] as Task;
    const markTaskDirty = () => {
      if (!task.$hostElement$) {
        // A Catch tore the host down; the task has nothing left to run against.
        return;
      }
      if (task.$flags$ & (TaskFlags.DIRTY | TaskFlags.EXECUTED)) {
        // the trigger event only performs the initial run
        return;
      }
      task.$flags$ |= TaskFlags.DIRTY;
      markVNodeDirty(container, task.$hostElement$, ChoreBits.TASKS);
    };
    if (task.$qrl$.resolved) {
      return markTaskDirty();
    }
    const chunk = task.$qrl$.$chunk$;
    if (chunk) {
      modulepreloadAtLowPriority(element.ownerDocument, toImportUrl(container.element, chunk));
    }
    // Load first, so the body runs right after the render it observes commits.
    // A failed load still schedules the task, so runTask retries and reports it.
    const loaded = task.$qrl$.resolve().then(markTaskDirty, markTaskDirty);
    // qwikloader would hold the element's other handlers until it loads; tests await it.
    return qTest ? loaded : undefined;
  });
}
