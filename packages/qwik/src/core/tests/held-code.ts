import { getPlatform, setPlatform } from '@qwik.dev/core';

/** Holds the code of the symbols `isHeld` picks until `release`, or fails it with `failure`. */
export const holdCodeOf = (isHeld: (symbol: string) => boolean, failure?: Error) => {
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
        ? failure
          ? Promise.reject(failure)
          : released.then(() => heldCode.get(symbol))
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
