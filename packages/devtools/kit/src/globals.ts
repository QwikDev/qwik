import { ViteDevServer } from 'vite';
import type { ParsedStructure } from './types';
import type { QwikDevtoolsHook } from './hook-types';
import type { QwikDevtoolsPerfPhase } from './protocol/perf';

interface EventEmitter {
  on: (name: string, handler: (data: any) => void) => void;
  send: (name: string, ...args: any[]) => void;
}

export interface ViteClientContext extends EventEmitter {
  off?: (name: string, handler: (data: any) => void) => void;
}
export type ViteServerContext = ViteDevServer;

export const CLIENT_CTX = '__qwik_client_ctx__';
export const SERVER_CTX = '__qwik_server_ctx__';
export const SERVER_RPC = '__qwik_server_rpc__';
export const CLIENT_RPC = '__qwik_client_rpc__';

// Devtools global state types
export type QwikPerfPhaseRemembered = QwikDevtoolsPerfPhase;

export interface QwikPerfErrorRemembered {
  name: string;
  message: string;
}

export interface QwikPerfEntryRemembered {
  id: number;
  component: string;
  phase: QwikPerfPhaseRemembered;
  duration: number;
  start: number;
  end: number;
  error?: QwikPerfErrorRemembered;
  viteId?: string;
  context?: string;
  version?: number;
  outcome?: 'returned' | 'threw' | 'rejected' | 'invoked';
  totalDuration?: number;
  maximumDuration?: number;
  callCount?: number;
  renderCount?: number;
  ssrCount?: number;
}

export interface QwikPerfStoreRemembered {
  ssr: QwikPerfEntryRemembered[];
  csr: QwikPerfEntryRemembered[];
  /** Non-enumerable page history, omitted from extension snapshots. */
  executions?: QwikPerfEntryRemembered[];
  /** Completed calls evicted from the detail log, independent of the clear generation. */
  executionOffset?: number;
  availabilityRevision?: number;
  unavailableModules?: Map<string, number>;
  /** Versions actually evaluated from unversioned URLs after a hot update. */
  bareModules?: Map<string, number>;
  generation?: number;
  clear?(): void;
}

export type QwikPreloadStatus = 'pending' | 'loaded' | 'error' | 'unknown';
export type QwikPreloadSource = 'initial-dom' | 'mutation' | 'performance' | 'qrl-correlation';
export type QwikPreloadOriginKind =
  | 'current-project'
  | 'vite-plugin-injected'
  | 'node_modules'
  | 'virtual-module'
  | 'generated'
  | 'external'
  | 'unknown';
export type QwikPreloadPhase = 'csr' | 'ssr' | 'unknown';
export type QwikPreloadMatchMode =
  | 'href'
  | 'normalized-href'
  | 'chunk-hash'
  | 'resource-name'
  | 'none';
export type QwikPreloadLoadMatchQuality = 'best-effort' | 'none';

export interface QwikPreloadQrlRequestRemembered {
  symbol: string;
  href?: string;
  normalizedHref?: string;
  requestedAt: number;
  originKind?: QwikPreloadOriginKind;
  phase?: QwikPreloadPhase;
  matchedEntryId?: number;
}

export interface QwikPreloadEntryRemembered {
  id: number;
  href: string;
  normalizedHref: string;
  rel: string;
  as: string;
  resourceType: string;
  status: QwikPreloadStatus;
  source: QwikPreloadSource;
  originKind: QwikPreloadOriginKind;
  phase: QwikPreloadPhase;
  discoveredAt: number;
  requestedAt?: number;
  completedAt?: number;
  importDuration?: number;
  loadDuration?: number;
  duration?: number;
  transferSize?: number;
  decodedBodySize?: number;
  initiatorType?: string;
  qrlSymbol?: string;
  qrlRequestedAt?: number;
  qrlToLoadDuration?: number;
  loadMatchQuality?: QwikPreloadLoadMatchQuality;
  matchedBy: QwikPreloadMatchMode;
  error?: string;
}

export type QwikSsrPreloadSnapshotRemembered = Partial<QwikPreloadEntryRemembered> &
  Pick<QwikPreloadEntryRemembered, 'href'>;

export interface QwikModuleTiming {
  chunk: string;
  version: number;
  start: number;
  duration: number;
  wait?: number;
  receive?: number;
  transferSize?: number;
}

export interface QwikModuleTimings {
  generation: number;
  entries: QwikModuleTiming[];
  offset: number;
  previous: Map<string, Pick<QwikModuleTiming, 'chunk' | 'version' | 'duration'>>;
  sessionId?: string;
  sessionStart?: number;
  add: (entry: PerformanceResourceTiming) => void;
  clear: (newSession?: boolean) => void;
}

export interface QwikPreloadStoreRemembered {
  /** Page-local occurrences, independent of the merged Preloads view. */
  moduleTimings?: QwikModuleTimings;
  entries: QwikPreloadEntryRemembered[];
  qrlRequests: QwikPreloadQrlRequestRemembered[];
  startedAt: number;
  clear: () => void;
  _id: number;
  _initialized: boolean;
  _byHref: Record<string, number>;
  _byId: Record<number, QwikPreloadEntryRemembered>;
}

export interface DevtoolsRenderStats {
  /**
   * In-memory performance store written by devtools instrumentation. (Populated at runtime;
   * optional in types.)
   */
  perf?: QwikPerfStoreRemembered;
}
export interface ComponentDevtoolsState {
  symbol?: string;
  hooks: ParsedStructure[];
  stats: DevtoolsRenderStats;
}

export interface QwikDevtoolsWindowGlobal {
  version: number;
  componentState?: Record<string, ComponentDevtoolsState>;
  perf?: QwikPerfStoreRemembered;
  preloads?: QwikPreloadStoreRemembered;
  ssrPreloads?: QwikSsrPreloadSnapshotRemembered[];
  hook?: QwikDevtoolsHook;
  dataProvider?: unknown;
  pageDataSource?: unknown;
}

declare global {
  interface Window {
    /**
     * Single page-scoped Qwik DevTools root. All browser-visible devtools state lives under this
     * object rather than as independent `window` properties.
     */
    __QWIK_DEVTOOLS__?: QwikDevtoolsWindowGlobal;
  }
}

declare global {
  // SSR collector lives on `process` (preferred) or `globalThis` via dynamic properties.
  // We type the `process` case here to avoid `any` in plugin code.
  namespace NodeJS {
    interface Process {
      __QWIK_SSR_PERF__?: QwikPerfEntryRemembered[];
      __QWIK_SSR_PRELOADS__?: QwikSsrPreloadSnapshotRemembered[];
      __QWIK_SSR_PERF_SET__?: Set<string>;
      __QWIK_SSR_PERF_ID__?: number;
      __QWIK_SSR_PERF_INDEX__?: Record<string, number>;
    }
  }
}
