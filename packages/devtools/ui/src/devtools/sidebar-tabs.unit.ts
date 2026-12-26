import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
  getAvailableTabs,
  getDefaultVisibleTabIds,
  getVisibleTabs,
  loadVisibleTabIds,
  reorderVisibleTabs,
  saveVisibleTabIds,
  setTabVisible,
} from './sidebar-tabs';
import { createDevtoolsState } from './state';
import { devtoolsTabs } from './tabs';

const registryIds = devtoolsTabs.map((tab) => tab.id).filter((id) => id !== 'performance');
const firstViteOnly = devtoolsTabs.find((tab) => tab.viteOnly)!;

describe('sidebar tabs model', () => {
  test('default visible tabs follow the Vite registry order', () => {
    expect(getDefaultVisibleTabIds()).toEqual(registryIds);
  });

  test('Build Analysis and QRL Chunks have separate tabs in Vite DevTools', () => {
    const ids = getDefaultVisibleTabIds();
    expect(getVisibleTabs(ids, false)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'buildAnalysis', title: 'Build Analysis' }),
        expect.objectContaining({ id: 'qrlChunks', title: 'QRL Chunks' }),
      ])
    );
    expect(ids).toContain('preloads');
    expect(ids).not.toContain('performance');
    expect(getAvailableTabs([]).map((tab) => tab.id)).not.toContain('performance');
    const state = createDevtoolsState({ runtimeMode: 'browser-extension' });
    const extension = getVisibleTabs(state.visibleTabIds, true).map((tab) => tab.id);
    expect(extension).toContain('performance');
    expect(extension).toContain('preloads');
    expect(getAvailableTabs(state.visibleTabIds, true)).toEqual([]);
    expect(extension).not.toContain('buildAnalysis');
    expect(extension).not.toContain('qrlChunks');
  });

  test.each([
    [false, 'performance', 'qrlChunks'],
    [true, 'qrlChunks', 'performance'],
  ] as const)(
    'maps legacy history IDs consistently across the sidebar and More (extension=%s)',
    (isExtension, alias, id) => {
      expect(getVisibleTabs([alias], isExtension).map((tab) => tab.id)).toEqual([id]);
      expect(getVisibleTabs([alias, 'overview', id], isExtension).map((tab) => tab.id)).toEqual([
        'overview',
        id,
      ]);
      expect(getAvailableTabs([alias], isExtension).map((tab) => tab.id)).not.toContain(id);
    }
  );

  test('getDefaultVisibleTabIds returns a fresh array each call', () => {
    const first = getDefaultVisibleTabIds();
    first.pop();
    expect(getDefaultVisibleTabIds()).toHaveLength(registryIds.length);
  });

  test('getVisibleTabs resolves ids to configs, preserving the given order', () => {
    const tabs = getVisibleTabs(['qrlChunks', 'overview'], false);
    expect(tabs.map((tab) => tab.id)).toEqual(['qrlChunks', 'overview']);
  });

  test('getVisibleTabs keeps vite-only tabs in the overlay but drops them in the extension', () => {
    expect(getVisibleTabs([firstViteOnly.id], false).map((tab) => tab.id)).toEqual([
      firstViteOnly.id,
    ]);
    expect(getVisibleTabs([firstViteOnly.id], true)).toEqual([]);
  });

  test('available tabs are the registry minus the visible ones, in registry order', () => {
    expect(getAvailableTabs(['qrlChunks', 'overview']).map((tab) => tab.id)).toEqual(
      registryIds.filter((id) => id !== 'qrlChunks' && id !== 'overview')
    );
    expect(getAvailableTabs(getDefaultVisibleTabIds())).toEqual([]);
  });

  test('setTabVisible removes, appends, and is a no-op for an already-visible tab', () => {
    expect(setTabVisible(['overview', 'qrlChunks'], 'overview', false)).toEqual(['qrlChunks']);
    expect(setTabVisible(['overview'], 'qrlChunks', true)).toEqual(['overview', 'qrlChunks']);
    expect(setTabVisible(['overview'], 'overview', true)).toEqual(['overview']);
  });

  test('reorderVisibleTabs moves a tab before the target, in both directions', () => {
    expect(
      reorderVisibleTabs(['overview', 'qrlChunks', 'preloads'], 'preloads', 'overview')
    ).toEqual(['preloads', 'overview', 'qrlChunks']);
    expect(
      reorderVisibleTabs(['overview', 'qrlChunks', 'preloads'], 'overview', 'preloads')
    ).toEqual(['qrlChunks', 'overview', 'preloads']);
  });

  test('reorderVisibleTabs is a no-op for the same tab or a target not in the list', () => {
    expect(reorderVisibleTabs(['overview', 'qrlChunks'], 'overview', 'overview')).toEqual([
      'overview',
      'qrlChunks',
    ]);
    expect(reorderVisibleTabs(['overview', 'qrlChunks'], 'overview', 'routes')).toEqual([
      'overview',
      'qrlChunks',
    ]);
  });
});

describe('visible tabs persistence', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: Storage }).localStorage = {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => void store.set(key, value),
      removeItem: (key) => void store.delete(key),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    };
  });

  afterEach(() => {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  });

  test('save then load round-trips the visible list', () => {
    saveVisibleTabIds(['qrlChunks', 'overview']);
    expect(loadVisibleTabIds()).toEqual(['qrlChunks', 'overview']);
  });

  test('saved Performance keeps its position unless QRL Chunks has its own position', () => {
    saveVisibleTabIds(['preloads', 'performance', 'overview']);
    expect(loadVisibleTabIds()).toEqual(['preloads', 'qrlChunks', 'overview']);
    saveVisibleTabIds(['performance', 'preloads', 'qrlChunks', 'overview']);
    expect(loadVisibleTabIds()).toEqual(['preloads', 'qrlChunks', 'overview']);
    saveVisibleTabIds(['overview']);
    expect(loadVisibleTabIds()).toEqual(['overview']);
  });

  test('load returns null when nothing is stored', () => {
    expect(loadVisibleTabIds()).toBeNull();
  });

  test('load honors a persisted empty list (user hid every tab)', () => {
    saveVisibleTabIds([]);
    expect(loadVisibleTabIds()).toEqual([]);
  });

  test('load returns null for malformed json', () => {
    localStorage.setItem('qwik-devtools:visible-tabs', '{not json');
    expect(loadVisibleTabIds()).toBeNull();
  });

  test('load normalizes stored ids, dropping unknown and duplicate entries', () => {
    localStorage.setItem(
      'qwik-devtools:visible-tabs',
      JSON.stringify(['overview', 'ghost', 7, 'qrlChunks', 'overview'])
    );
    expect(loadVisibleTabIds()).toEqual(['overview', 'qrlChunks']);
  });
});
