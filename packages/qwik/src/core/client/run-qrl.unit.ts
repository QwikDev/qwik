import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { _run, runEventHandlerQRL } from './run-qrl';
import * as qrlClass from '../shared/qrl/qrl-class';
import * as useCore from '../use/use-core';
import * as vnodeUtils from './vnode-utils';
import * as promises from '../shared/utils/promises';
import * as domContainer from './dom-container';
import { ITERATION_ITEM_MULTI, ITERATION_ITEM_SINGLE } from '../shared/utils/markers';
import { VNodeFlags } from './types';

vi.mock('../shared/qrl/qrl-class', async () => {
  const actual =
    await vi.importActual<typeof import('../shared/qrl/qrl-class')>('../shared/qrl/qrl-class');
  const capturesObj: { _: unknown[] | null } = { _: null };
  return {
    ...actual,
    deserializeCaptureDeltas: vi.fn(),
    setCaptures: vi.fn((captures: unknown[] | null) => {
      capturesObj._ = captures;
    }),
    _capturesObj: capturesObj,
  };
});

vi.mock('../shared/qrl/qrl-utils', async () => {
  const actual =
    await vi.importActual<typeof import('../shared/qrl/qrl-utils')>('../shared/qrl/qrl-utils');
  return {
    ...actual,
    assertQrl: vi.fn(),
  };
});

vi.mock('../use/use-core', async () => {
  const actual = await vi.importActual<typeof import('../use/use-core')>('../use/use-core');
  return {
    ...actual,
    newInvokeContextFromDOM: vi.fn(),
    invokeApply: vi.fn(),
  };
});

vi.mock('./dom-container', async () => {
  const actual = await vi.importActual<typeof import('./dom-container')>('./dom-container');
  return {
    ...actual,
    getDomContainer: vi.fn(),
    whenContainerDataReady: vi.fn((_container, callback) => callback()),
  };
});

vi.mock('./vnode-utils', async () => {
  const actual = await vi.importActual<typeof import('./vnode-utils')>('./vnode-utils');
  return {
    ...actual,
    vnode_ensureElementInflated: vi.fn(),
    vnode_getProp: vi.fn(),
  };
});

vi.mock('../shared/utils/promises', async () => {
  const actual = await vi.importActual<typeof import('../shared/utils/promises')>(
    '../shared/utils/promises'
  );
  return {
    ...actual,
    retryOnPromise: vi.fn((fn) => fn()),
  };
});

function createMockElement(isConnected = true): Element {
  return {
    isConnected,
    getAttribute: vi.fn(),
    setAttribute: vi.fn(),
  } as unknown as Element;
}

describe('_run', () => {
  let mockEvent: Event;
  let mockElement: Element;
  let mockContainer: any;
  let mockContext: any;
  let mockQrl: any;

  beforeEach(() => {
    mockEvent = new Event('click');
    mockElement = createMockElement();
    mockContainer = {
      document: {},
      handleError: vi.fn(),
      $getObjectById$: vi.fn(),
    };
    mockContext = {
      $container$: mockContainer,
      $hostElement$: {
        flags: 0,
      },
    };
    mockQrl = Object.assign(vi.fn(), { resolved: true });

    vi.mocked(domContainer.getDomContainer).mockReturnValue(mockContainer);
    vi.mocked(useCore.newInvokeContextFromDOM).mockReturnValue(mockContext);
    vi.mocked(domContainer.whenContainerDataReady).mockImplementation((_container, callback) =>
      callback()
    );
    vi.mocked(qrlClass.deserializeCaptureDeltas).mockReturnValue([mockQrl]);

    qrlClass._capturesObj._ = [mockQrl];
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should return early if element is not connected', () => {
    const disconnectedElement = createMockElement(false);

    const result = _run.call('', mockEvent, disconnectedElement);

    expect(result).toBeUndefined();
    expect(useCore.newInvokeContextFromDOM).not.toHaveBeenCalled();
  });

  it('should create invoke context from DOM', () => {
    _run.call('', mockEvent, mockElement);

    expect(useCore.newInvokeContextFromDOM).toHaveBeenCalledWith(
      mockEvent,
      mockElement,
      mockContainer
    );
  });

  it('should deserialize captures when this is a string', () => {
    const capturesString = 'serialized-captures';

    _run.call(capturesString, mockEvent, mockElement);

    expect(qrlClass.deserializeCaptureDeltas).toHaveBeenCalledWith(mockContainer, capturesString);
    expect(qrlClass.setCaptures).toHaveBeenCalled();
  });

  it('should not deserialize captures when this is not a string', () => {
    _run.call(undefined as any, mockEvent, mockElement);

    expect(qrlClass.deserializeCaptureDeltas).not.toHaveBeenCalled();
  });

  it('should get QRL from first capture', () => {
    const mockQrlFromCaptures = Object.assign(vi.fn(), { resolved: true });
    vi.mocked(qrlClass.deserializeCaptureDeltas).mockReturnValue([mockQrlFromCaptures]);

    _run.call('captures', mockEvent, mockElement);

    expect(qrlClass._capturesObj._![0]).toBe(mockQrlFromCaptures);
  });

  it('should handle empty captures string', () => {
    _run.call('', mockEvent, mockElement);

    expect(qrlClass.deserializeCaptureDeltas).toHaveBeenCalledWith(mockContainer, '');
  });

  it('should work with connected element and valid captures', () => {
    const capturesString = 'valid-captures';

    _run.call(capturesString, mockEvent, mockElement);

    expect(useCore.newInvokeContextFromDOM).toHaveBeenCalledWith(
      mockEvent,
      mockElement,
      mockContainer
    );
    expect(qrlClass.deserializeCaptureDeltas).toHaveBeenCalledWith(mockContainer, capturesString);
    expect(qrlClass.setCaptures).toHaveBeenCalled();
  });

  it('should handle click event on connected element', () => {
    const clickEvent = new Event('click');
    const buttonElement = createMockElement();

    _run.call('test-captures', clickEvent, buttonElement);

    expect(useCore.newInvokeContextFromDOM).toHaveBeenCalledWith(
      clickEvent,
      buttonElement,
      mockContainer
    );
  });

  it('should handle element being disconnected during event', () => {
    const disconnectedElement = createMockElement(false);

    const result = _run.call('captures', mockEvent, disconnectedElement);

    expect(result).toBeUndefined();
    expect(qrlClass.deserializeCaptureDeltas).not.toHaveBeenCalled();
  });

  it('should handle different event types', () => {
    const mouseEvent = new Event('mouseover');

    _run.call('mouse-captures', mouseEvent, mockElement);

    expect(useCore.newInvokeContextFromDOM).toHaveBeenCalledWith(
      mouseEvent,
      mockElement,
      mockContainer
    );
  });

  it('should handle keyboard events', () => {
    const keyboardEvent = new Event('keydown');

    _run.call('keyboard-captures', keyboardEvent, mockElement);

    expect(useCore.newInvokeContextFromDOM).toHaveBeenCalledWith(
      keyboardEvent,
      mockElement,
      mockContainer
    );
    expect(qrlClass.deserializeCaptureDeltas).toHaveBeenCalledWith(
      mockContainer,
      'keyboard-captures'
    );
  });

  it('should handle complex capture strings', () => {
    const complexCaptures = 'complex|serialized|captures|with|pipes';

    _run.call(complexCaptures, mockEvent, mockElement);

    expect(qrlClass.deserializeCaptureDeltas).toHaveBeenCalledWith(mockContainer, complexCaptures);
    expect(qrlClass.setCaptures).toHaveBeenCalled();
  });

  it('should wait for container data readiness before creating context', async () => {
    let ready!: () => void;
    vi.mocked(domContainer.whenContainerDataReady).mockImplementation(
      (_container, callback: any) =>
        new Promise((resolve) => {
          ready = () => resolve(callback());
        })
    );

    const result = _run.call('captures', mockEvent, mockElement);

    expect(useCore.newInvokeContextFromDOM).not.toHaveBeenCalled();
    ready();
    await result;

    expect(useCore.newInvokeContextFromDOM).toHaveBeenCalledWith(
      mockEvent,
      mockElement,
      mockContainer
    );
  });
});

describe('runEventHandlerQRL', () => {
  let mockEvent: Event;
  let mockElement: Element;
  let mockContainer: any;
  let mockContext: any;
  let mockHostElement: any;
  let mockQrl: any;

  beforeEach(() => {
    mockEvent = new Event('click');
    mockElement = createMockElement();
    mockContainer = {
      document: {},
      handleError: vi.fn(),
      $getObjectById$: vi.fn(),
    };
    mockHostElement = { flags: 0 };
    mockContext = {
      $container$: mockContainer,
      $hostElement$: mockHostElement,
    };
    mockQrl = Object.assign(vi.fn(), { resolved: true });

    vi.mocked(domContainer.getDomContainer).mockReturnValue(mockContainer);
    vi.mocked(useCore.newInvokeContextFromDOM).mockReturnValue(mockContext);
    vi.mocked(domContainer.whenContainerDataReady).mockImplementation((_container, callback) =>
      callback()
    );
    vi.mocked(useCore.invokeApply).mockReturnValue(undefined);
    vi.mocked(vnodeUtils.vnode_getProp).mockReturnValue(null);
    vi.mocked(promises.retryOnPromise).mockImplementation((fn) => fn());
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should return early if element is not connected', () => {
    const disconnectedElement = createMockElement(false);

    const result = runEventHandlerQRL(mockQrl, mockEvent, disconnectedElement, mockContext);

    expect(result).toBeUndefined();
    expect(vnodeUtils.vnode_ensureElementInflated).not.toHaveBeenCalled();
    expect(useCore.invokeApply).not.toHaveBeenCalled();
  });

  it('should create invoke context from DOM when ctx is not provided', () => {
    runEventHandlerQRL(mockQrl, mockEvent, mockElement);

    expect(useCore.newInvokeContextFromDOM).toHaveBeenCalledWith(
      mockEvent,
      mockElement,
      mockContainer
    );
  });

  it('should use provided ctx without creating a new one', () => {
    runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

    expect(useCore.newInvokeContextFromDOM).not.toHaveBeenCalled();
  });

  it('should call vnode_ensureElementInflated with container and hostElement', () => {
    runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

    expect(vnodeUtils.vnode_ensureElementInflated).toHaveBeenCalledWith(
      mockContainer,
      mockHostElement
    );
  });

  it('should call invokeApply with the handler, event and element', () => {
    runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

    expect(useCore.invokeApply).toHaveBeenCalledWith(mockContext, mockQrl, [
      mockEvent,
      mockElement,
    ]);
  });

  it.each([false, true])('keeps sync handlers synchronous with iteration=%s', (iteration) => {
    const handler = vi.fn();
    const qrl = qrlClass.createQRL('', 'sync', handler);
    if (iteration) {
      mockHostElement.flags = VNodeFlags.HasIterationItems;
      vi.mocked(vnodeUtils.vnode_getProp).mockReturnValueOnce('item');
    }
    vi.mocked(useCore.invokeApply).mockImplementation((_context, callback, args) =>
      callback(...args!)
    );

    expect(runEventHandlerQRL(qrl, mockEvent, mockElement, mockContext)).toBeUndefined();
    expect(handler).toHaveBeenCalledWith(mockEvent, mockElement, ...(iteration ? ['item'] : []));
  });

  it('reports sync handler lookup failures through the event error boundary', () => {
    const error = new Error('missing sync handler');
    const qrl = qrlClass.createQRL('', '<sync>', () => {});
    vi.spyOn(qrl.$lazy$, '$load$').mockImplementation(() => {
      throw error;
    });
    vi.mocked(useCore.invokeApply).mockImplementation((_context, callback, args) =>
      callback(...args!)
    );
    vi.mocked(promises.retryOnPromise).mockImplementation((callback, onError) => {
      try {
        return callback();
      } catch (error) {
        return onError!(error);
      }
    });

    runEventHandlerQRL(qrl, mockEvent, mockElement, mockContext);

    expect(mockContainer.handleError).toHaveBeenCalledWith(error, mockHostElement, 'event');
  });

  it('should not call invokeApply when host element is deleted', () => {
    mockHostElement.flags = VNodeFlags.Deleted;

    runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

    expect(useCore.invokeApply).not.toHaveBeenCalled();
  });

  it('should forward errors to container.handleError via retryOnPromise error handler', () => {
    const error = new Error('test error');
    vi.mocked(promises.retryOnPromise).mockImplementation((_fn, errorHandler) => {
      errorHandler!(error);
      return undefined;
    });

    runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

    expect(mockContainer.handleError).toHaveBeenCalledWith(error, mockHostElement, 'event');
  });

  it('should return the value from retryOnPromise', () => {
    const mockPromise = Promise.resolve();
    vi.mocked(promises.retryOnPromise).mockReturnValue(mockPromise as any);

    const result = runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

    expect(result).toBe(mockPromise);
  });

  describe('event order', () => {
    const createLazyHandler = (name: string, logs: string[]) => {
      let finish!: () => void;
      let fail!: (error: Error) => void;
      const chunk = new Promise<any>((resolve, reject) => {
        finish = () => resolve({ [name]: () => void logs.push(name) });
        fail = reject;
      });
      const load = vi.fn(() => chunk);
      return {
        qrl: qrlClass.createQRL<() => void>(`${name}.js`, name, null, load, null),
        load,
        finish,
        fail,
      };
    };

    beforeEach(() => {
      vi.mocked(useCore.invokeApply).mockImplementation((_context, callback, args) =>
        callback?.(...(args ?? []))
      );
    });

    it("GIVEN two events whose handlers are not loaded WHEN the second event's chunk loads first THEN both chunks load at once and the handlers run in event order", async () => {
      const logs: string[] = [];
      const leave = createLazyHandler('leave', logs);
      const over = createLazyHandler('over', logs);

      const runs = [leave, over].map(({ qrl }) =>
        runEventHandlerQRL(qrl, mockEvent, mockElement, mockContext)
      );
      expect(leave.load).toHaveBeenCalled();
      expect(over.load).toHaveBeenCalled();

      over.finish();
      await new Promise((resolve) => setTimeout(resolve));
      expect(logs).toEqual([]);

      leave.finish();
      await Promise.all(runs);
      expect(logs).toEqual(['leave', 'over']);
    });

    it("GIVEN a first event whose chunk fails to load WHEN a second event's chunk loads THEN the second handler still runs", async () => {
      const logs: string[] = [];
      const broken = createLazyHandler('broken', logs);
      const next = createLazyHandler('next', logs);
      vi.spyOn(console, 'error').mockImplementation(() => {});

      const brokenRun = runEventHandlerQRL(broken.qrl, mockEvent, mockElement, mockContext);
      const nextRun = runEventHandlerQRL(next.qrl, mockEvent, mockElement, mockContext);
      next.finish();
      broken.fail(new Error('offline'));

      await expect(brokenRun).rejects.toThrow('offline');
      await nextRun;
      expect(broken.load).toHaveBeenCalledTimes(1);
      expect(logs).toEqual(['next']);
    });

    it("GIVEN an earlier event whose chunk is loading WHEN the same handler's event fires again after its chunk loaded THEN its two runs stay in order", async () => {
      const logs: string[] = [];
      const slow = createLazyHandler('slow', []);
      const repeated = createLazyHandler('repeated', []);
      vi.mocked(useCore.invokeApply).mockImplementation((_context, callback, args) => {
        const result = callback?.(...(args ?? []));
        args && logs.push((args[0] as Event).type);
        return result;
      });
      const run = (qrl: typeof slow.qrl, type: string) =>
        runEventHandlerQRL(qrl, new Event(type), mockElement, mockContext);

      const runs = [run(slow.qrl, 'click'), run(repeated.qrl, 'first')];
      repeated.finish();
      await repeated.qrl.resolve();
      runs.push(run(repeated.qrl, 'second'));
      slow.finish();
      await Promise.all(runs);
      expect(logs).toEqual(['click', 'first', 'second']);
    });

    it("GIVEN a handler that is not loaded WHEN its event fires THEN its chunk loads within the event's context", async () => {
      let context: unknown;
      vi.mocked(useCore.invokeApply).mockImplementation((ctx, callback, args) => {
        context = ctx;
        const result = callback?.(...(args ?? []));
        context = undefined;
        return result;
      });
      const lazy = createLazyHandler('lazy', []);
      let loadContext: unknown;
      const load = lazy.load.getMockImplementation()!;
      lazy.load.mockImplementation(() => {
        loadContext = context;
        return load();
      });

      const run = runEventHandlerQRL(lazy.qrl, mockEvent, mockElement, mockContext);
      expect(loadContext).toBe(mockContext);

      lazy.finish();
      await run;
    });

    it('GIVEN a handler still running WHEN a later event fires THEN its handler does not wait for the first to finish', async () => {
      const logs: string[] = [];
      let finishFirst!: () => void;
      const first = qrlClass.createQRL<() => Promise<void>>(
        'first.js',
        'first',
        null,
        async () => ({
          first: () => new Promise<void>((resolve) => (finishFirst = resolve)),
        }),
        null
      );
      const next = createLazyHandler('next', logs);
      next.finish();

      const firstRun = runEventHandlerQRL(first, mockEvent, mockElement, mockContext);
      await runEventHandlerQRL(next.qrl, mockEvent, mockElement, mockContext);
      expect(logs).toEqual(['next']);

      finishFirst();
      await firstRun;
    });

    it("GIVEN a lifecycle event whose chunk is loading WHEN a click's chunk loads first THEN the click does not wait", async () => {
      const logs: string[] = [];
      const visible = createLazyHandler('visible', logs);
      const click = createLazyHandler('click', logs);

      const visibleRun = runEventHandlerQRL(
        visible.qrl,
        new Event('qvisible'),
        mockElement,
        mockContext
      );
      const clickRun = runEventHandlerQRL(click.qrl, mockEvent, mockElement, mockContext);
      click.finish();
      await clickRun;
      expect(logs).toEqual(['click']);

      visible.finish();
      await visibleRun;
    });

    it('GIVEN an earlier event whose chunk is loading WHEN the handler of a later event is already loaded THEN it runs synchronously', async () => {
      const logs: string[] = [];
      const slow = createLazyHandler('slow', logs);

      const slowRun = runEventHandlerQRL(slow.qrl, mockEvent, mockElement, mockContext);
      runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);
      expect(mockQrl).toHaveBeenCalled();

      slow.finish();
      await slowRun;
    });
  });

  describe('with iteration items', () => {
    it('should set InflatedIterationItems flag on first access', () => {
      mockHostElement.flags = VNodeFlags.HasIterationItems;

      runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

      expect(mockHostElement.flags & VNodeFlags.InflatedIterationItems).toBeTruthy();
    });

    it('should use container.$getObjectById$ as getObj when not yet inflated', () => {
      mockHostElement.flags = VNodeFlags.HasIterationItems;

      runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

      expect(vnodeUtils.vnode_getProp).toHaveBeenCalledWith(
        mockHostElement,
        ITERATION_ITEM_SINGLE,
        mockContainer.$getObjectById$
      );
    });

    it('should use null getObj when InflatedIterationItems already set', () => {
      mockHostElement.flags = VNodeFlags.HasIterationItems | VNodeFlags.InflatedIterationItems;

      runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

      expect(vnodeUtils.vnode_getProp).toHaveBeenCalledWith(
        mockHostElement,
        ITERATION_ITEM_SINGLE,
        null
      );
    });

    it('should not wrap handler when no iteration props are found', () => {
      mockHostElement.flags = VNodeFlags.HasIterationItems;
      vi.mocked(vnodeUtils.vnode_getProp).mockReturnValue(null);

      runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

      expect(useCore.invokeApply).toHaveBeenCalledWith(mockContext, mockQrl, [
        mockEvent,
        mockElement,
      ]);
    });

    it('should wrap handler to pass single iteration item as extra argument', () => {
      mockHostElement.flags = VNodeFlags.HasIterationItems;
      const singleItem = { id: 42 };
      vi.mocked(vnodeUtils.vnode_getProp).mockReturnValueOnce(singleItem);
      vi.mocked(useCore.invokeApply).mockImplementation((_ctx, handler) => {
        (handler as any)();
        return undefined;
      });

      runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

      expect(mockQrl).toHaveBeenCalledWith(mockEvent, mockElement, singleItem);
    });

    it('should wrap handler to spread multi iteration items as extra arguments', () => {
      mockHostElement.flags = VNodeFlags.HasIterationItems;
      const multiItems = ['x', 'y', 'z'];
      vi.mocked(vnodeUtils.vnode_getProp)
        .mockReturnValueOnce(null) // ITERATION_ITEM_SINGLE
        .mockReturnValueOnce(multiItems); // ITERATION_ITEM_MULTI
      vi.mocked(useCore.invokeApply).mockImplementation((_ctx, handler) => {
        (handler as any)();
        return undefined;
      });

      runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

      expect(mockQrl).toHaveBeenCalledWith(mockEvent, mockElement, ...multiItems);
    });

    it('should check ITERATION_ITEM_MULTI when single item prop is null', () => {
      mockHostElement.flags = VNodeFlags.HasIterationItems;
      vi.mocked(vnodeUtils.vnode_getProp).mockReturnValue(null);

      runEventHandlerQRL(mockQrl, mockEvent, mockElement, mockContext);

      expect(vnodeUtils.vnode_getProp).toHaveBeenCalledWith(
        mockHostElement,
        ITERATION_ITEM_MULTI,
        expect.anything()
      );
    });
  });
});
