import { afterEach, expect, test, vi } from 'vitest';
import { setupIframeThemeSync } from './iframe-theme';

afterEach(() => vi.unstubAllGlobals());

test('copies the current palette, reacts to theme changes, and removes its subscriptions', () => {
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
  const iframe = {
    contentDocument: {
      URL: 'http://localhost/example/.vite-inspect/',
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
  expect(element.classList.toggle).toHaveBeenCalledWith('dark', true);
  expect(element.style.setProperty).toHaveBeenCalledWith('--color-primary', 'purple');
  expect(head.appendChild).toHaveBeenCalledWith(style);
  expect(observe).toHaveBeenCalledWith(parentRoot, expect.objectContaining({ attributes: true }));
  const callback = system.addEventListener.mock.calls[0][1];
  theme = 'light';
  callback();
  expect(element.classList.toggle).toHaveBeenLastCalledWith('dark', false);
  expect(element.style.colorScheme).toBe('light');
  stop?.();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(system.removeEventListener).toHaveBeenCalledWith('change', callback);
  expect(style.remove).toHaveBeenCalledOnce();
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
