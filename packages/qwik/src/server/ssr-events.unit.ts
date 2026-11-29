import { describe, expect, it } from 'vitest';
import { createVisibleTaskHandlerQrl, VisibleTask, VisibleTaskSubscription } from '@qwik.dev/core';
import { createQRL } from '../core/shared/qrl/qrl-class';
import { _qrlSync } from '../core/shared/qrl/qrl.public';
import { createSerializationContext } from '@qwik.dev/core/internal/serializer';
import { serializeSsrEvent } from './ssr-events';

describe('SSR event attributes', () => {
  it('keeps sync handlers synchronous even when captures are moved', () => {
    const serializationCtx = createSerializationContext(null, () => '');
    const sync = _qrlSync((event: Event) => event.preventDefault(), 'link_sync$_segment_1_hash1');

    // a sync handler has no captures to move; wrapping it in _run loses sync dispatch
    expect(serializeSsrEvent(serializationCtx, 'q-e:click', sync, true)).toEqual(
      '#link_sync$_segment_1_hash1'
    );
  });

  it('wraps only the handler whose captures were moved', () => {
    const serializationCtx = createSerializationContext(null, () => '');
    const direct = createQRL('./listener.js', 'direct', () => {}, null, null);
    const moved = createQRL('./listener.js', 'moved', () => {}, null, null).m();

    expect(serializeSsrEvent(serializationCtx, 'q-e:click', [direct, moved], false)).toBe(
      'listener.js#direct|mock-chunk#_run#0#listener.js'
    );
  });

  it('lists only the core chunk when the handler has no chunk file of its own', () => {
    const serializationCtx = createSerializationContext(null, () => '');
    const moved = createQRL('_', 'moved', () => {}, null, null).m();

    expect(serializeSsrEvent(serializationCtx, 'q-e:click', moved, false)).toBe(
      'mock-chunk#_run#0'
    );
  });

  it('registers the wrapped handler itself so the preloader fetches its chunk', () => {
    const serializationCtx = createSerializationContext(null, () => '');
    const handler = createQRL('./listener.js', 'handler', () => {}, null, [{ id: 'capture' }]);

    serializeSsrEvent(serializationCtx, 'q-e:click', handler, false);

    expect([...serializationCtx.$eventQrls$]).toEqual([handler]);
  });

  it('wraps capture-less handlers when the container needs an invoke context', () => {
    const serializationCtx = createSerializationContext(null, () => '');
    const direct = createQRL('./listener.js', 'direct', () => {}, null, null);

    expect(serializeSsrEvent(serializationCtx, 'q-e:click', direct, true)).toBe(
      'mock-chunk#_run#0#listener.js'
    );
  });

  it('keeps capture references as root ids', () => {
    const serializationCtx = createSerializationContext(null, () => '');
    serializationCtx.$addRoot$({ id: 'existing' });
    const first = { id: 'first' };
    const second = { id: 'second' };
    const handler = createQRL('./listener.js', '_handler', () => {}, null, [first, second]);

    expect(serializeSsrEvent(serializationCtx, 'q-e:click', handler, false)).toBe(
      'listener.js#_handler#1 1'
    );
    expect(serializationCtx.$roots$).toEqual([{ id: 'existing' }, first, second]);
  });

  it('escapes the handler reference for the attribute', () => {
    const serializationCtx = createSerializationContext(null, () => '');
    const handler = createQRL('./a"b<c.js', 'direct', () => {}, null, null);

    expect(serializeSsrEvent(serializationCtx, 'q-e:click', handler, false)).toBe(
      'a&quot;b&lt;c.js#direct'
    );
  });

  const visibleTaskHandler = (...captured: unknown[]) =>
    createVisibleTaskHandlerQrl(captured as VisibleTaskSubscription[]);
  const visibleTask = (symbol: string) =>
    new VisibleTaskSubscription(
      new VisibleTask(
        undefined,
        createQRL('./task.js', symbol, () => {}, null, null)
      )
    );
  const symbols = (qrls: Iterable<{ getSymbol(): string }>) =>
    Array.from(qrls, (qrl) => qrl.getSymbol());

  it.each(['q-e:qvisible', 'q-d:qinit', 'q-d:qidle'])(
    'tells the preloader about the visible tasks a %s handler runs, after the handler',
    (key) => {
      const serializationCtx = createSerializationContext(null, () => '');

      serializeSsrEvent(
        serializationCtx,
        key,
        visibleTaskHandler(visibleTask('first'), visibleTask('second')),
        false
      );

      expect(symbols(serializationCtx.$eventQrls$)).toEqual(['_visibleTask', 'first', 'second']);
    }
  );

  it('writes the same attribute for a visible task handler as before', () => {
    const serializationCtx = createSerializationContext(null, () => '');

    expect(
      serializeSsrEvent(
        serializationCtx,
        'q-e:qvisible',
        visibleTaskHandler(visibleTask('t')),
        false
      )
    ).toBe('mock-chunk#_visibleTask#0');
  });

  it('skips what the visible task handler captures when it is not a visible task', () => {
    const serializationCtx = createSerializationContext(null, () => '');

    serializeSsrEvent(serializationCtx, 'q-e:qvisible', visibleTaskHandler({}), false);

    expect(symbols(serializationCtx.$eventQrls$)).toEqual(['_visibleTask']);
  });
});
