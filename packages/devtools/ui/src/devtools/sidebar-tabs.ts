import type { DevtoolsTabId } from './state';
import { getTabRegistry, type DevtoolsTabConfig } from './tabs';

const STORAGE_KEY = 'qwik-devtools:visible-tabs';

/** Default sidebar order for the current host. */
export function getDefaultVisibleTabIds(isExtension = false): DevtoolsTabId[] {
  return getTabRegistry(isExtension).tabs.map((tab) => tab.id);
}

/** Hidden tabs resolved to their configs (the More panel contents), in registry order. */
export function getAvailableTabs(
  visibleTabIds: DevtoolsTabId[],
  isExtension = false
): DevtoolsTabConfig[] {
  const registry = getTabRegistry(isExtension);
  const visible = new Set(visibleTabIds.map((id) => registry.resolve(id)?.id));
  return registry.tabs.filter((tab) => !visible.has(tab.id));
}

/** Moves `draggedId` to sit just before `targetId` in the list, returning a new list. */
export function reorderVisibleTabs(
  visibleTabIds: DevtoolsTabId[],
  draggedId: DevtoolsTabId,
  targetId: DevtoolsTabId
): DevtoolsTabId[] {
  if (draggedId === targetId) {
    return visibleTabIds;
  }
  const without = visibleTabIds.filter((id) => id !== draggedId);
  const targetIndex = without.indexOf(targetId);
  if (targetIndex < 0) {
    return visibleTabIds;
  }
  without.splice(targetIndex, 0, draggedId);
  return without;
}

/** Adds (appends) or removes a tab from the ordered visible list, returning a new list. */
export function setTabVisible(
  visibleTabIds: DevtoolsTabId[],
  id: DevtoolsTabId,
  visible: boolean
): DevtoolsTabId[] {
  if (visible) {
    return visibleTabIds.includes(id) ? visibleTabIds : [...visibleTabIds, id];
  }
  return visibleTabIds.filter((tabId) => tabId !== id);
}

/** Resolve saved and live IDs against the same host, preserving their configured order. */
export function getVisibleTabs(ids: readonly string[], isExtension = false): DevtoolsTabConfig[] {
  const registry = getTabRegistry(isExtension);
  const seen = new Set<DevtoolsTabId>();
  const result: DevtoolsTabConfig[] = [];
  for (const storedId of ids) {
    const tab = registry.resolve(storedId);
    // Prefer the current tab's saved position when a legacy ID is also present.
    if (!tab || seen.has(tab.id) || (storedId !== tab.id && ids.includes(tab.id))) {
      continue;
    }
    seen.add(tab.id);
    result.push(tab);
  }
  return result;
}

/**
 * Reads the persisted visible-tabs list, or null when nothing valid is stored so the caller falls
 * back to the default. An empty list is honored (the user hid every tab). Tabs added to the
 * registry since the last save stay hidden (reachable via the More panel) until opted in.
 */
export function loadVisibleTabIds(): DevtoolsTabId[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return null;
    }
    return getVisibleTabs(parsed.filter((value): value is string => typeof value === 'string')).map(
      (tab) => tab.id
    );
  } catch {
    return null;
  }
}

/** Persists the visible-tabs list. Storage failures (private mode, quota) are ignored. */
export function saveVisibleTabIds(visibleTabIds: DevtoolsTabId[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(visibleTabIds));
  } catch {
    // ignore storage failures
  }
}
