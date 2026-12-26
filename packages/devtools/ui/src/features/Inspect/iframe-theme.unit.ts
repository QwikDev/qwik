import { afterEach, expect, test, vi } from 'vitest';
import { setupIframeThemeSync } from './iframe-theme';

afterEach(() => vi.unstubAllGlobals());

function createIframeThemeFixture() {
  let theme = 'dark';
  const observe = vi.fn();
  const disconnect = vi.fn();
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe = observe;
      disconnect = disconnect;
    }
  );
  const style = { textContent: '', remove: vi.fn() };
  const element = {
    classList: { toggle: vi.fn() },
    style: { colorScheme: '', setProperty: vi.fn() },
  };
  const parentRoot = {};
  const system = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  const head = { appendChild: vi.fn() };
  const win = new EventTarget();
  const iframe = {
    contentDocument: {
      URL: 'http://localhost/example/.vite-inspect/',
      defaultView: win,
      head,
      documentElement: element,
      createElement: () => style,
    },
    ownerDocument: {
      documentElement: parentRoot,
      defaultView: {
        matchMedia: () => system,
        getComputedStyle: () => ({
          getPropertyValue: (name: string) => (name === '--theme-name' ? theme : 'purple'),
        }),
      },
    },
  } as unknown as HTMLIFrameElement;

  const stop = setupIframeThemeSync(iframe);
  return {
    stop,
    win,
    disconnect,
    observe,
    style,
    element,
    parentRoot,
    system,
    head,
    setTheme: (value: string) => (theme = value),
  };
}

test('copies the current palette, reacts to theme changes, and removes its subscriptions', () => {
  const { stop, disconnect, observe, style, element, parentRoot, system, head, setTheme } =
    createIframeThemeFixture();
  expect(element.classList.toggle).toHaveBeenCalledWith('dark', true);
  expect(element.style.setProperty).toHaveBeenCalledWith('--color-primary', 'purple');
  expect(head.appendChild).toHaveBeenCalledWith(style);
  expect(observe).toHaveBeenCalledWith(parentRoot, expect.objectContaining({ attributes: true }));
  const callback = system.addEventListener.mock.calls[0][1];
  setTheme('light');
  callback();
  expect(element.classList.toggle).toHaveBeenLastCalledWith('dark', false);
  expect(element.style.colorScheme).toBe('light');
  stop?.();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(system.removeEventListener).toHaveBeenCalledWith('change', callback);
  expect(style.remove).toHaveBeenCalledOnce();
});

test('disconnects theme subscriptions on pagehide and does so only once', () => {
  const { win, stop, disconnect, system, style } = createIframeThemeFixture();
  win.dispatchEvent(new Event('pagehide'));
  stop?.();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(system.removeEventListener).toHaveBeenCalledOnce();
  expect(style.remove).toHaveBeenCalledOnce();
});

test('keeps theme subscriptions while the page is in the back-forward cache', () => {
  const { win, stop, disconnect, system, style } = createIframeThemeFixture();
  const pagehide = new Event('pagehide');
  Object.defineProperty(pagehide, 'persisted', { value: true });
  win.dispatchEvent(pagehide);
  expect(disconnect).not.toHaveBeenCalled();
  expect(system.removeEventListener).not.toHaveBeenCalled();
  expect(style.remove).not.toHaveBeenCalled();
  stop?.();
});

test('does not modify an inaccessible or blank iframe', () => {
  expect(
    setupIframeThemeSync({ contentDocument: null, ownerDocument: {} } as HTMLIFrameElement)
  ).toBeUndefined();
  expect(
    setupIframeThemeSync({
      contentDocument: { URL: 'about:blank', head: {} },
      ownerDocument: {},
    } as HTMLIFrameElement)
  ).toBeUndefined();
});
