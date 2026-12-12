import { describe, expect, it } from 'vitest';
import { computeEventRows, computePerfViewModel, describeSsrRenders } from './computePerfViewModel';
import type { QwikPerfStoreRemembered } from '@qwik.dev/devtools/kit';
import type { PerfGroupedCsrItem } from './transformPerformanceData';

describe('computePerfViewModel', () => {
  it('excludes event, hook and standalone calls from render metrics and retains their real labels', () => {
    const click = {
      id: 1,
      component: 'Cart_component_button_q_e_click_abc',
      context: 'onClick$',
      phase: 'csr' as const,
      duration: 23,
      start: 0,
      end: 23,
      totalDuration: 46,
      callCount: 2,
    };
    const task = { ...click, component: 'Cart_component_useTask_xyz', context: 'useTask$' };
    const standalone = { ...click, component: 'save_abc', context: '$' };
    const csr = [click, task, standalone];
    const empty = computePerfViewModel({ ssr: [], csr });
    expect(empty.overview).toMatchObject({
      totalRenderTime: 0,
      totalCalls: 0,
      slowestComponent: undefined,
    });
    expect(empty.components).toEqual([]);

    const render = {
      ...click,
      component: 'Cart_component_abc',
      context: 'component$',
      callCount: 1,
      totalDuration: 3,
    };
    const vm = computePerfViewModel({ ssr: [], csr: [...csr, render] });
    expect(vm.overview).toMatchObject({ totalRenderTime: 3, totalCalls: 1, avgTime: 3 });
    expect(vm.components).toHaveLength(1);
    expect(computeEventRows(vm.components[0].csrItems)).toEqual([
      { eventName: 'onClick$', time: 46, calls: 2 },
      { eventName: 'useTask$', time: 46, calls: 2 },
      { eventName: 'render', time: 3, calls: 1 },
    ]);
  });

  it('divides cumulative time by completed calls and keeps the latest duration separate', () => {
    const entry = {
      id: 1,
      component: 'Cart_component_abc',
      phase: 'csr' as const,
      duration: 2,
      start: 8,
      end: 10,
      renderCount: 2,
      totalDuration: 10,
    };
    const vm = computePerfViewModel({ ssr: [], csr: [entry] });
    expect(vm.overview).toMatchObject({ totalRenderTime: 10, avgTime: 5, totalCalls: 2 });
    expect(computeEventRows(vm.components[0].csrItems)[0].time).toBe(10);
    expect(vm.components[0].csrItems[0].duration).toBe(2);
  });

  it('does not infer a total or an average from the last of several calls on an old host', () => {
    const vm = computePerfViewModel({
      ssr: [],
      csr: [
        {
          id: 1,
          component: 'Cart_component_abc',
          phase: 'csr',
          duration: 2,
          start: 8,
          end: 10,
          renderCount: 2,
        },
      ],
    });
    expect(vm.overview.totalRenderTime).toBeNaN();
    expect(vm.overview.avgTime).toBeNaN();
    expect(vm.overview.slowestComponent).toBeUndefined();
  });

  it('keeps client-only symbols in a server-rendered application', () => {
    const vm = computePerfViewModel({
      ssr: [{ id: 1, component: 'App_component_abc', phase: 'ssr', duration: 4, start: 0, end: 4 }],
      csr: [
        { id: 2, component: 'Cart_component_abc', phase: 'csr', duration: 2, start: 8, end: 10 },
      ],
    });
    expect(vm.overview.totalRenderTime).toBe(2);
    expect(vm.components.map((c) => c.componentName)).toEqual(['Cart', 'App']);
  });

  it('prefers ssr list when present and groups csr via _component_ prefix', () => {
    const ssrButton = {
      id: 1,
      component: 'Button_component_hash',
      phase: 'ssr' as const,
      duration: 0,
      start: 0,
      end: 0,
      ssrCount: 1,
    };

    const data: QwikPerfStoreRemembered = {
      ssr: [ssrButton],
      csr: [
        {
          id: 10,
          component: 'Button_component_qwikContainer_useComputed_abc',
          phase: 'csr',
          duration: 4,
          start: 0,
          end: 4,
          renderCount: 2,
          totalDuration: 4,
        },
        {
          id: 11,
          component: 'Button_component_hash',
          phase: 'csr',
          duration: 6,
          start: 0,
          end: 6,
          renderCount: 1,
        },
      ],
    };

    const vm = computePerfViewModel(data);
    expect(vm.components.map((c) => c.componentName)).toEqual(['Button']);
    expect(vm.components[0].calls).toBe(3);
    expect(vm.components[0].totalTime).toBe(10);
  });

  it('falls back to csr-only grouping by componentName when ssr is empty', () => {
    const data: QwikPerfStoreRemembered = {
      ssr: [],
      csr: [
        {
          id: 1,
          component: 'A_component_x_useEffect_1',
          phase: 'csr',
          duration: 1,
          start: 0,
          end: 1,
        },
        {
          id: 2,
          component: 'A_component_x_onClick_2',
          phase: 'csr',
          duration: 2,
          start: 0,
          end: 2,
          renderCount: 3,
          totalDuration: 2,
        },
        {
          id: 3,
          component: 'B_component_y',
          phase: 'csr',
          duration: 5,
          start: 0,
          end: 5,
        },
      ],
    };

    const vm = computePerfViewModel(data);
    expect(vm.components.map((c) => c.componentName).sort()).toEqual(['A', 'B']);
    const a = vm.components.find((c) => c.componentName === 'A')!;
    expect(a.totalTime).toBe(3);
    expect(a.calls).toBe(4);
  });
});

describe('computeEventRows', () => {
  it('uses render when eventName is missing and uses renderCount as calls fallback', () => {
    const items: PerfGroupedCsrItem[] = [
      {
        id: 1,
        component: 'A_component_x',
        componentName: 'A',
        phase: 'csr',
        duration: 2,
        start: 0,
        end: 2,
      },
      {
        id: 2,
        component: 'A_component_x_useEffect_1',
        componentName: 'A',
        eventName: 'useEffect',
        phase: 'csr',
        duration: 1,
        start: 0,
        end: 1,
        renderCount: 3,
        totalDuration: 1,
      },
    ];

    const rows = computeEventRows(items);
    const byName = new Map(rows.map((r) => [r.eventName, r]));
    expect(byName.get('render')?.calls).toBe(1);
    expect(byName.get('render')?.time).toBe(2);
    expect(byName.get('useEffect')?.calls).toBe(3);
    expect(byName.get('useEffect')?.time).toBe(1);
  });
});

describe('describeSsrRenders', () => {
  const entry = { id: 1, component: 'App_component_abc', phase: 'ssr' as const, start: 0, end: 0 };

  it('shows the server render time next to the render count', () => {
    expect(describeSsrRenders({ ...entry, duration: 40.11, renderCount: 2, ssrCount: 2 })).toBe(
      'SSR: 40ms × 2'
    );
  });

  it('shows no count for components that were only set up, never rendered', () => {
    expect(describeSsrRenders({ ...entry, duration: 0, ssrCount: 2 })).toBe('SSR: -');
    expect(describeSsrRenders(undefined)).toBe('SSR: -');
  });
});
