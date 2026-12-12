import type { Component, JSXOutput } from '@qwik.dev/core';
import {
  IconArrowDownTray,
  IconBoltOutline,
  IconChartBarOutline,
  IconClockOutline,
  IconCodeBracketSolid,
  IconCubeOutline,
  IconDiagram3,
  IconFolderTree,
  IconMegaphoneMini,
  IconPhotoOutline,
  IconSplit,
} from '../components/Icons/Icons';
import { Performance } from '../features/Performance/Performance';
import { QrlChunks } from '../features/QrlChunks/QrlChunks';
import type { DevtoolsState } from './state';

// Keep Qwik component references in the registry. Only IDs go into reactive state and storage.
const extensionHistory = {
  id: 'performance',
  title: 'Performance',
  renderIcon: () => <IconClockOutline class="h-6 w-6" />,
  Panel: Performance,
} as const;

const viteHistory = {
  id: 'qrlChunks',
  title: 'QRL Chunks',
  hint: extensionHistory.title,
  renderIcon: () => <IconSplit class="h-6 w-6" />,
  Panel: QrlChunks,
  viteOnly: true,
} as const;

const tabs = [
  {
    id: 'overview',
    title: 'Overview',
    renderIcon: () => <IconBoltOutline class="h-6 w-6" />,
  },
  {
    id: 'packages',
    title: 'Packages',
    renderIcon: () => <IconCubeOutline class="h-6 w-6" />,
    viteOnly: true,
  },
  {
    id: 'renderTree',
    title: 'Render Tree',
    renderIcon: () => <IconDiagram3 class="h-6 w-6" />,
  },
  {
    id: 'routes',
    title: 'Routes',
    renderIcon: () => <IconFolderTree class="h-6 w-6" />,
    viteOnly: true,
  },
  {
    id: 'assets',
    title: 'Assets',
    renderIcon: () => <IconPhotoOutline class="h-6 w-6" />,
    viteOnly: true,
  },
  {
    id: 'inspect',
    title: 'Inspect',
    renderIcon: () => <IconMegaphoneMini class="h-6 w-6" />,
    viteOnly: true,
  },
  {
    id: 'codeBreak',
    title: 'Code Break',
    renderIcon: () => <IconCodeBracketSolid class="h-6 w-6" />,
  },
  extensionHistory,
  {
    id: 'preloads',
    title: 'Preloads',
    renderIcon: () => <IconArrowDownTray class="h-6 w-6" />,
  },
  {
    id: 'buildAnalysis',
    title: 'Build Analysis',
    renderIcon: () => <IconChartBarOutline class="h-6 w-6" />,
    viteOnly: true,
  },
  viteHistory,
] as const;

export type DevtoolsTabId = (typeof tabs)[number]['id'];

export interface DevtoolsTabConfig {
  id: DevtoolsTabId;
  title: string;
  hint?: string;
  renderIcon: () => JSXOutput;
  Panel?: Component<{ state: DevtoolsState }>;
  viteOnly?: boolean;
}

export const devtoolsTabs: readonly DevtoolsTabConfig[] = tabs;

function createTabRegistry(isExtension: boolean) {
  const [history, alias] = isExtension
    ? [extensionHistory, viteHistory]
    : [viteHistory, extensionHistory];
  const visible = devtoolsTabs.filter(
    (tab) => tab.id !== alias.id && !(isExtension && tab.viteOnly)
  );
  const byId = new Map<string, DevtoolsTabConfig>(visible.map((tab) => [tab.id, tab]));
  // Saved sidebar layouts and palette recents can refer to either host's history tab.
  byId.set(alias.id, history);
  return { tabs: visible, history, resolve: (id: string) => byId.get(id) };
}

const extensionRegistry = createTabRegistry(true);
const viteRegistry = createTabRegistry(false);

export function getTabRegistry(isExtension = false) {
  return isExtension ? extensionRegistry : viteRegistry;
}
