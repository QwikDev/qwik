import { createDOM } from '@qwik.dev/core/testing';
import { expect, test } from 'vitest';
import { Performance } from '../features/Performance/Performance';
import { DevtoolsContent } from './DevtoolsContent';
import { createDevtoolsState } from './state';

test.each(['overlay', 'vite-iframe'] as const)(
  '%s renders the registered QRL panel for a legacy Performance selection',
  async (runtimeMode) => {
    const state = createDevtoolsState({ runtimeMode });
    state.activeTab = 'performance';
    const { render, screen } = await createDOM();
    await render(<DevtoolsContent state={state} />);
    expect(screen.querySelector('h3')?.textContent).toBe('QRL Chunks');
    expect(screen.querySelector('.qrl-chunks')).toBeTruthy();
  }
);

test('the extension resolves the graph ID to the Performance component', async () => {
  const state = createDevtoolsState({ runtimeMode: 'browser-extension' });
  state.activeTab = 'qrlChunks';
  const { render, screen } = await createDOM();
  await render(<DevtoolsContent state={state} />);
  expect(screen.querySelector('h3')?.textContent).toBe('Performance');
  expect(screen.querySelector('.qrl-chunks')).toBeFalsy();
  expect(screen.textContent).toContain('No performance data found.');
});

test('an unavailable Vite-only tab still shows its extension placeholder', async () => {
  const state = createDevtoolsState({ runtimeMode: 'browser-extension' });
  state.activeTab = 'buildAnalysis';
  const { render, screen } = await createDOM();
  await render(<DevtoolsContent state={state} />);
  expect(screen.textContent).toContain('Build Analysis is only available in the in-app overlay.');
});

test('the disconnected fallback leaves the clear request for QRL Chunks', async () => {
  const state = createDevtoolsState({ runtimeMode: 'overlay' });
  state.clearPerformanceRequested = true;
  const { render } = await createDOM();
  await render(<Performance state={state} deferClear />);
  expect(state.clearPerformanceRequested).toBe(true);
});
