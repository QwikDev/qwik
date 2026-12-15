import { getPlatform, setPlatform } from '@qwik.dev/core';
import { vi } from 'vitest';

export const holdCodeOf = (isHeld: (symbol: string) => boolean) => {
  const backChannel: Map<string, unknown> = (globalThis as any).__qrl_back_channel__;
  const heldCode = new Map<string, unknown>();
  for (const [symbol, code] of backChannel) {
    if (isHeld(symbol)) {
      heldCode.set(symbol, code);
      backChannel.delete(symbol);
    }
  }
  const platform = getPlatform();
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  setPlatform({
    ...platform,
    importSymbol: (element, url, symbol) =>
      heldCode.has(symbol)
        ? released.then(() => heldCode.get(symbol))
        : platform.importSymbol(element, url, symbol),
  });
  return {
    release,
    restore: () => {
      release();
      for (const [symbol, code] of heldCode) {
        backChannel.set(symbol, code);
      }
      setPlatform(platform);
    },
  };
};

export const recordQErrors = (document: Document) => {
  const qErrors: { importError?: string; symbol?: string }[] = [];
  const nodeCustomEvent = globalThis.CustomEvent;
  vi.stubGlobal('CustomEvent', document.createEvent('CustomEvent').constructor);
  const record = (event: Event) => qErrors.push((event as CustomEvent).detail);
  document.addEventListener('qerror', record);
  return {
    qErrors,
    stop: () => {
      document.removeEventListener('qerror', record);
      vi.stubGlobal('CustomEvent', nodeCustomEvent);
    },
  };
};
