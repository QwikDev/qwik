import type { JSXOutput } from '@qwik.dev/core';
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
import type { DevtoolsTabId } from './state';

export interface DevtoolsTabConfig {
  id: DevtoolsTabId;
  title: string;
  hint?: string;
  renderIcon: () => JSXOutput;
  /** Tab requires the Vite plugin overlay and is not available in the extension. */
  viteOnly?: boolean;
}

/** Resolve stored IDs and commands to the history view supported by this host. */
export function resolveTabId<T extends string>(
  id: T,
  isExtension: boolean
): T | 'performance' | 'qrlChunks' {
  if (id === 'performance' || id === 'qrlChunks') {
    return isExtension ? 'performance' : 'qrlChunks';
  }
  return id;
}

export function isTabAvailable(tab: DevtoolsTabConfig, isExtension: boolean): boolean {
  return !(isExtension && tab.viteOnly) && resolveTabId(tab.id, isExtension) === tab.id;
}

export const devtoolsTabs: DevtoolsTabConfig[] = [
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
  {
    id: 'performance',
    title: 'Performance',
    renderIcon: () => <IconClockOutline class="h-6 w-6" />,
  },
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
  {
    id: 'qrlChunks',
    title: 'QRL Chunks',
    hint: 'Performance',
    renderIcon: () => <IconSplit class="h-6 w-6" />,
    viteOnly: true,
  },
];
