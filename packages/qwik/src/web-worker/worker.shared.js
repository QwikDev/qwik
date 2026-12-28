import { setPlatform } from '@qwik.dev/core';
import { _deserialize, _getSingleton } from '@qwik.dev/core/internal';

const getSymbolHash = (symbolName) => {
  const index = symbolName.lastIndexOf('_');
  return index > -1 ? symbolName.slice(index + 1) : symbolName;
};

const createWorkerPlatform = (qrlBaseUrl, resolveModuleUrl) => {
  return {
    isServer: true,
    async importSymbol(_containerEl, url, symbolName) {
      const hash = getSymbolHash(symbolName);
      const regSym = _getSingleton('regSymbols')?.get(hash);
      if (regSym) {
        return regSym;
      }

      if (!url || !qrlBaseUrl) {
        throw new Error(`Dynamic import ${symbolName} not found`);
      }

      const moduleUrl = new URL(url, qrlBaseUrl);
      const importUrl = resolveModuleUrl ? resolveModuleUrl(moduleUrl) : moduleUrl;
      const module = await import(/* @vite-ignore */ importUrl.href);
      const symbol = module[symbolName] ?? _getSingleton('regSymbols')?.get(hash);
      if (symbol === undefined) {
        throw new Error(`Dynamic import ${symbolName} not found`);
      }
      return symbol;
    },
    raf: () => Promise.resolve(),
    chunkForSymbol(symbolName, chunk) {
      return [symbolName, chunk ?? '_'];
    },
  };
};

export const createBrowserWorkerPlatform = (qrlBaseUrl) => {
  return createWorkerPlatform(qrlBaseUrl);
};

export const createNodeWorkerPlatform = (qrlBaseUrl) => {
  return createWorkerPlatform(qrlBaseUrl, (moduleUrl) => {
    const baseUrl = new URL(qrlBaseUrl);
    // On Windows, resolving a path on another host opens a network connection.
    if (
      baseUrl.protocol !== 'file:' ||
      moduleUrl.protocol !== 'file:' ||
      moduleUrl.host !== baseUrl.host
    ) {
      throw new Error('Worker imports must reference build files');
    }

    const { realpathSync } = process.getBuiltinModule('node:fs');
    const { pathToFileURL } = process.getBuiltinModule('node:url');
    const buildUrl = pathToFileURL(realpathSync(baseUrl) + '/');
    const resolvedUrl = pathToFileURL(realpathSync(moduleUrl));
    if (!resolvedUrl.href.startsWith(buildUrl.href)) {
      throw new Error('Worker import outside the build directory');
    }
    return resolvedUrl;
  });
};

export const setBrowserWorkerPlatform = (qrlBaseUrl) => {
  setPlatform(createBrowserWorkerPlatform(qrlBaseUrl));
};

export const setNodeWorkerPlatform = (qrlBaseUrl) => {
  setPlatform(createNodeWorkerPlatform(qrlBaseUrl));
};

export const runWorkerMessage = async (data, postMessage, invokeThis) => {
  const requestId = data[0];
  try {
    const [qrl, ...args] = await _deserialize(data[1]);

    const output = await qrl.apply(invokeThis ?? null, args);
    postMessage([requestId, true, output]);
  } catch (err) {
    postMessage([requestId, false, err]);
  }
};
