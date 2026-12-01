/** QRL related utilities that you can import without importing all of Qwik. */

import { isDev } from '@qwik.dev/core/build';
import type { QRLInternal, SyncQRLInternal } from './qrl-class';
import type { QRL } from './qrl.public';
import { qwikSymbol, registerSingleton } from '../singletons';

// A map, not a mark on the error, because the rejection value may be frozen.
const failedImportSymbols = registerSingleton(
  'qrlImportSymbols',
  () => new WeakMap<object, string>()
);

export function recordQrlImportError(error: object, symbol: string): void {
  failedImportSymbols.set(error, symbol);
}

export function isQrlImportError(error: unknown): boolean {
  return failedImportSymbols.has(error as object);
}

export function getFailedImportSymbol(error: unknown): string | undefined {
  return failedImportSymbols.get(error as object);
}

/** @internal */
export const SYNC_QRL = '<sync>';

/** Sync QRL is a function which is serialized into `<script q:func="qwik/json">` tag. */
export const isSyncQrl = (value: any): value is SyncQRLInternal => {
  return isQrl(value) && value.$lazy$.$isSync$ === true;
};

export const isQrl = <T = unknown>(value: unknown): value is QRLInternal<T> => {
  return typeof value === 'function' && typeof (value as any).getSymbol === 'function';
};

export function assertQrl<T>(qrl: QRL<T>): asserts qrl is QRLInternal<T> {
  if (isDev) {
    if (!isQrl(qrl)) {
      throw new Error('Not a QRL');
    }
  }
}

export const getSymbolHash = (symbolName: string) => {
  const index = symbolName.lastIndexOf('_') + 1;
  return symbolName.slice(index);
};

const QRL_OF_BODY = /*#__PURE__*/ qwikSymbol('qrl-of-body');

/** The body carries its QRL, so a value that crossed `resolve()` can still say what it is. */
export const rememberQrlOfBody = (body: object, qrl: QRL<unknown>): void => {
  if (!(QRL_OF_BODY in body)) {
    Object.defineProperty(body, QRL_OF_BODY, { value: qrl });
  }
};

export const qrlOfBody = (body: unknown): QRLInternal<unknown> | undefined =>
  typeof body === 'function'
    ? (body as unknown as Record<symbol, QRLInternal<unknown>>)[QRL_OF_BODY]
    : undefined;
