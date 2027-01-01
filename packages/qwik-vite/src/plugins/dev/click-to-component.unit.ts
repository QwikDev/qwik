import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { createDocument } from '@qwik.dev/core/testing';
import { describe, expect, test, vi } from 'vitest';
import { getClickToSourceServer } from './click-to-source-server';

const scriptSource = readFileSync(new URL('./click-to-component.js', import.meta.url), 'utf-8');

describe('click-to-component', () => {
  test('hides the Click-to-Source notice from screen readers: the notice gets the aria-hidden attribute', () => {
    const document = createDocument();
    runInNewContext(scriptSource, {
      document,
      window: document.defaultView,
      console: { debug: () => {} },
      __HOTKEYS__: ['Alt'],
      __BASE__: '',
    });
    // domino rejects events it did not create
    const domContentLoaded = document.createEvent('Event');
    domContentLoaded.initEvent('DOMContentLoaded');
    document.dispatchEvent(domContentLoaded);

    const notice = document.getElementById('qwik-inspector-info-popup');
    expect(notice?.getAttribute('aria-hidden')).toBe('true');
  });
});

interface ListenerRecord {
  target: 'window' | 'document';
  type: string;
  fn: (event: any) => void;
  capture: boolean;
}

function mountClickToComponent(opts?: {
  hotKeys?: string[];
  base?: string;
  readyState?: DocumentReadyState;
}) {
  const listeners: ListenerRecord[] = [];
  const fetchSpy = vi.fn(() => Promise.resolve({ blob: () => Promise.resolve() }));
  const bodyStyle = new Map<string, string>();
  const overlayStyle = new Map<string, string>();

  const makeStyle = (store: Map<string, string>) => ({
    setProperty: (k: string, v: string) => store.set(k, v),
    removeProperty: (k: string) => store.delete(k),
  });

  const makeElement = (
    styleStore = new Map<string, string>(),
    attrs: Record<string, string> = {}
  ) => {
    const attrMap = new Map(Object.entries(attrs));
    const el: any = {
      id: '',
      textContent: '',
      style: makeStyle(styleStore),
      setAttribute: (k: string, v: string) => attrMap.set(k, v),
      getAttribute: (k: string) => attrMap.get(k) ?? null,
      getBoundingClientRect: () => ({ height: 20, width: 100, top: 10, left: 5 }),
      closest(selector: string) {
        if (selector === '[data-qwik-inspector]' && attrMap.has('data-qwik-inspector')) {
          return el;
        }
        return null;
      },
    };
    return el;
  };

  class FakeElement {}
  const body = {
    style: makeStyle(bodyStyle),
    appendChild: vi.fn(),
  };
  const doc: any = {
    readyState: opts?.readyState ?? 'complete',
    body,
    querySelector: () => null,
    createElement: () => makeElement(overlayStyle),
    addEventListener(type: string, fn: (event: any) => void, options?: any) {
      listeners.push({
        target: 'document',
        type,
        fn,
        capture: Boolean(typeof options === 'boolean' ? options : options?.capture),
      });
    },
  };
  const win: any = {
    addEventListener(type: string, fn: (event: any) => void, options?: any) {
      listeners.push({
        target: 'window',
        type,
        fn,
        capture: Boolean(typeof options === 'boolean' ? options : options?.capture),
      });
    },
  };

  const sandbox: any = {
    window: win,
    document: doc,
    Element: FakeElement,
    fetch: fetchSpy,
    console: { debug: vi.fn() },
    __HOTKEYS__: opts?.hotKeys ?? ['Alt'],
    __BASE__: opts?.base ?? '',
  };
  sandbox.globalThis = sandbox;
  runInNewContext(scriptSource, sandbox);

  const createInspectTarget = (inspectorValue: string) => {
    const el = Object.assign(
      new FakeElement(),
      makeElement(new Map(), { 'data-qwik-inspector': inspectorValue })
    );
    return el;
  };

  const dispatch = (type: string, event: Record<string, any>) => {
    let stoppedImmediate = false;
    let stoppedPropagation = false;
    const ev = {
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        stoppedPropagation = true;
      },
      stopImmediatePropagation() {
        stoppedImmediate = true;
        stoppedPropagation = true;
      },
      ...event,
    };
    // Capture order: window capture -> document capture
    for (const target of ['window', 'document'] as const) {
      for (const listener of listeners.filter((l) => l.target === target && l.type === type)) {
        listener.fn(ev);
        if (stoppedImmediate) {
          break;
        }
      }
      if (stoppedPropagation) {
        break;
      }
    }
    return ev;
  };

  return { dispatch, fetchSpy, createInspectTarget, listeners, bodyStyle };
}

describe('click-to-component client script', () => {
  test('registers immediately when DOMContentLoaded already fired and handles Alt+click without prior keydown', async () => {
    const { dispatch, fetchSpy, createInspectTarget } = mountClickToComponent({
      readyState: 'complete',
    });
    const target = createInspectTarget('/src/root.tsx:2:33');

    const ev = dispatch('click', { target, altKey: true });

    expect(ev.defaultPrevented).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith('/src/root.tsx?editor:2:33', {
      method: 'POST',
      cache: 'no-cache',
    });
  });

  test('opens editor on consecutive Alt+clicks while Alt remains held', () => {
    const { dispatch, fetchSpy, createInspectTarget } = mountClickToComponent();
    const first = createInspectTarget('/src/a.tsx:1:1');
    const second = createInspectTarget('/src/b.tsx:4:2');

    dispatch('keydown', { code: 'AltLeft', altKey: true });
    dispatch('click', { target: first, altKey: true });
    dispatch('click', { target: second, altKey: true });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy).toHaveBeenNthCalledWith(1, '/src/a.tsx?editor:1:1', {
      method: 'POST',
      cache: 'no-cache',
    });
    expect(fetchSpy).toHaveBeenNthCalledWith(2, '/src/b.tsx?editor:4:2', {
      method: 'POST',
      cache: 'no-cache',
    });
  });

  test('omits location suffix instead of sending ?editorundefined when line/col is absent', () => {
    const { dispatch, fetchSpy, createInspectTarget } = mountClickToComponent();
    const target = createInspectTarget('/src/no-loc.tsx');

    dispatch('click', { target, altKey: true });

    expect(fetchSpy).toHaveBeenCalledWith('/src/no-loc.tsx?editor', {
      method: 'POST',
      cache: 'no-cache',
    });
  });

  test('normalizes relative and Windows drive paths with Vite base', () => {
    const { dispatch, fetchSpy, createInspectTarget } = mountClickToComponent({ base: '/docs' });

    dispatch('click', { target: createInspectTarget('src/routes/index.tsx:5:3'), altKey: true });
    dispatch('click', {
      target: createInspectTarget('C:\\repo\\src\\Button.tsx:10:2'),
      altKey: true,
    });

    expect(fetchSpy).toHaveBeenNthCalledWith(1, '/docs/src/routes/index.tsx?editor:5:3', {
      method: 'POST',
      cache: 'no-cache',
    });
    expect(fetchSpy).toHaveBeenNthCalledWith(2, '/docs/@fs/C:/repo/src/Button.tsx?editor:10:2', {
      method: 'POST',
      cache: 'no-cache',
    });
  });

  test('listens on window capture so click interception runs before document-level qwikloader handlers', () => {
    const { listeners } = mountClickToComponent();
    const clickListener = listeners.find((l) => l.type === 'click');
    expect(clickListener).toMatchObject({ target: 'window', capture: true });
  });

  test('waits for DOMContentLoaded when readyState is loading', () => {
    const { dispatch, fetchSpy, createInspectTarget } = mountClickToComponent({
      readyState: 'loading',
    });
    const target = createInspectTarget('/src/root.tsx:1:1');

    dispatch('click', { target, altKey: true });
    expect(fetchSpy).not.toHaveBeenCalled();

    dispatch('DOMContentLoaded', {});
    dispatch('click', { target, altKey: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test('ignores normal clicks even when pressedKeys holds a stale modifier after a missed keyup', () => {
    const { dispatch, fetchSpy, createInspectTarget } = mountClickToComponent();
    const target = createInspectTarget('/src/root.tsx:1:1');

    dispatch('keydown', { code: 'AltLeft', altKey: true });
    const ev = dispatch('click', { target, altKey: false });

    expect(ev.defaultPrevented).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('supports combined modifier and non-modifier hotkeys', () => {
    const { dispatch, fetchSpy, createInspectTarget } = mountClickToComponent({
      hotKeys: ['Alt', 'KeyE'],
    });
    const target = createInspectTarget('/src/root.tsx:1:1');

    dispatch('click', { target, altKey: true });
    expect(fetchSpy).not.toHaveBeenCalled();

    dispatch('keydown', { code: 'KeyE', altKey: true });
    dispatch('click', { target, altKey: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test('clears the progress cursor when fetch rejects and does not cancel clicks on data-qwik-inspector="false"', async () => {
    const { dispatch, fetchSpy, createInspectTarget, bodyStyle } = mountClickToComponent();
    const skippedEvent = dispatch('click', { target: createInspectTarget('false'), altKey: true });
    expect(skippedEvent.defaultPrevented).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();

    fetchSpy.mockRejectedValueOnce(new Error('network down'));
    dispatch('click', { target: createInspectTarget('/src/root.tsx:3:4'), altKey: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(bodyStyle.has('cursor')).toBe(false);
  });

  test('supports consecutive clicks while a combined non-modifier hotkey remains held', () => {
    const { dispatch, fetchSpy, createInspectTarget } = mountClickToComponent({
      hotKeys: ['Alt', 'KeyE'],
    });
    const first = createInspectTarget('/src/a.tsx:1:1');
    const second = createInspectTarget('/src/b.tsx:2:2');

    dispatch('keydown', { code: 'KeyE', altKey: true });
    dispatch('click', { target: first, altKey: true });
    dispatch('click', { target: second, altKey: true });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  test('encodes spaces, #, ?, and literal % sequences so percent-escaped filenames survive decoding', () => {
    const { dispatch, fetchSpy, createInspectTarget } = mountClickToComponent();

    dispatch('click', {
      target: createInspectTarget('/src/100% #1?v=2 my%20comp.tsx:8:2'),
      altKey: true,
    });

    expect(fetchSpy).toHaveBeenCalledWith('/src/100%25%20%231%3Fv=2%20my%2520comp.tsx?editor:8:2', {
      method: 'POST',
      cache: 'no-cache',
    });
  });

  test('round-trips both my%20component.tsx and my component.tsx with getClickToSourceServer', async () => {
    const workDir = mkdtempSync(path.join(os.tmpdir(), 'qwik-click-roundtrip-'));
    try {
      const rootDir = path.join(workDir, 'app');
      const srcDir = path.join(rootDir, 'src');
      mkdirSync(srcDir, { recursive: true });
      const spaceFile = path.join(srcDir, 'my component.tsx');
      const literalPercentFile = path.join(srcDir, 'my%20component.tsx');
      writeFileSync(spaceFile, 'export const Space = () => <div />;\n');
      writeFileSync(literalPercentFile, 'export const Percent = () => <div />;\n');

      const launchEditor = vi.fn();
      const handler = getClickToSourceServer(
        { config: { root: rootDir, base: '/dev%20tools/' } } as any,
        { os: process.platform, dynamicImport: (id: string) => import(id) } as any,
        rootDir,
        srcDir,
        { launchEditor, throttleMs: 0 }
      );

      const { dispatch, fetchSpy, createInspectTarget } = mountClickToComponent({
        base: '/dev%20tools',
      });
      dispatch('click', {
        target: createInspectTarget('/src/my%20component.tsx:2:4'),
        altKey: true,
      });
      dispatch('click', {
        target: createInspectTarget('/src/my component.tsx:3:5'),
        altKey: true,
      });

      const urls = fetchSpy.mock.calls.map(([url]) => url as string);
      expect(urls).toEqual([
        '/dev%20tools/src/my%2520component.tsx?editor:2:4',
        '/dev%20tools/src/my%20component.tsx?editor:3:5',
      ]);

      for (const url of urls) {
        const res = {
          statusCode: 200,
          setHeader: vi.fn(),
          end: vi.fn(),
        };
        await handler(
          {
            method: 'POST',
            url,
            headers: { host: 'localhost:5173', origin: 'http://localhost:5173' },
          } as any,
          res as any,
          vi.fn()
        );
        expect(res.statusCode).toBe(200);
      }

      expect(launchEditor).toHaveBeenNthCalledWith(
        1,
        `${path.resolve(literalPercentFile)}:2:4`,
        undefined,
        expect.any(Function)
      );
      expect(launchEditor).toHaveBeenNthCalledWith(
        2,
        `${path.resolve(spaceFile)}:3:5`,
        undefined,
        expect.any(Function)
      );
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });

  test('keeps non-modifier pressedKeys intact when clicking an element without data-qwik-inspector', () => {
    const { dispatch, fetchSpy, createInspectTarget } = mountClickToComponent({
      hotKeys: ['Alt', 'KeyE'],
    });
    const inspected = createInspectTarget('/src/root.tsx:1:1');

    dispatch('keydown', { code: 'KeyE', altKey: true });
    dispatch('click', { target: {}, altKey: true });
    expect(fetchSpy).not.toHaveBeenCalled();

    dispatch('click', { target: inspected, altKey: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
