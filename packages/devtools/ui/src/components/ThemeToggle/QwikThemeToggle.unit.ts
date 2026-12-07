import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

test('keeps each selected theme when local storage cannot be read or written', async () => {
  const { getBrowserTheme, setTheme } = await import('./QwikThemeToggle');
  const setAttribute = vi.fn();
  const removeAttribute = vi.fn();
  vi.stubGlobal('document', {
    firstElementChild: { setAttribute, removeAttribute },
  });
  const storageError = new Error('storage is unavailable');
  const denyStorage = () => {
    throw storageError;
  };
  vi.stubGlobal('localStorage', {
    getItem: denyStorage,
    setItem: denyStorage,
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

  expect(getBrowserTheme()).toBe('auto');
  expect(() => setTheme('dark')).not.toThrow();
  expect(setAttribute).toHaveBeenCalledWith('data-theme', 'dark');
  expect(getBrowserTheme()).toBe('dark');
  setTheme('light');
  expect(getBrowserTheme()).toBe('light');
  setTheme('auto');
  expect(removeAttribute).toHaveBeenCalledWith('data-theme');
  expect(getBrowserTheme()).toBe('auto');
  expect(warn).toHaveBeenCalledWith(
    '[Qwik DevTools] Failed to persist theme preference:',
    storageError
  );
});

test('uses the active theme over stale storage and reads the saved theme after recovery', async () => {
  const { getBrowserTheme, setTheme } = await import('./QwikThemeToggle');
  let storedTheme = 'light';
  const getItem = vi.fn(() => storedTheme);
  const setItem = vi.fn((_key: string, theme: string) => {
    storedTheme = theme;
  });
  const storageError = new Error('storage is unavailable');
  setItem.mockImplementationOnce(() => {
    throw storageError;
  });
  vi.stubGlobal('document', { firstElementChild: null });
  vi.stubGlobal('localStorage', { getItem, setItem });
  vi.spyOn(console, 'warn').mockImplementation(() => {});

  expect(getBrowserTheme()).toBe('light');
  setTheme('dark');
  expect(storedTheme).toBe('light');
  expect(getBrowserTheme()).toBe('dark');

  setTheme('light');
  expect(storedTheme).toBe('light');
  getItem.mockImplementationOnce(() => {
    throw storageError;
  });
  expect(getBrowserTheme()).toBe('light');

  storedTheme = 'auto';
  expect(getBrowserTheme()).toBe('auto');
});
