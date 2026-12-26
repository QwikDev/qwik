import { component$, noSerialize, useSignal } from '@qwik.dev/core';
import { createHistoryIndex } from './qrl-history';
import { createDOM } from '@qwik.dev/core/testing';
import { describe, expect, test } from 'vitest';
import { QrlChunks } from './QrlChunks';
import { QrlGraph } from './QrlGraph';

const report = [
  { source: 'cart.tsx', symbol: 'add', chunk: 'shared.js', size: 100 },
  { source: 'cart.tsx', symbol: 'remove', chunk: 'shared.js', size: 100 },
  { source: 'cart.tsx', symbol: 'render', chunk: 'cart.js', size: 40 },
  { source: 'header.tsx', symbol: 'open', chunk: 'shared.js', size: 100 },
];

describe('QRL Chunks', () => {
  test('prompts the developer to visit a page when no client modules have compiled', async () => {
    const { render, screen } = await createDOM();
    await render(<QrlGraph development rows={[]} />);
    expect(screen.querySelector('[role=status]')?.textContent).toContain('Visit a page');
    expect(screen.querySelector('.qrl-path')).toBeFalsy();
  });

  test('opens in development without a file chooser or build controls', async () => {
    const { render, screen } = await createDOM();
    await render(<QrlChunks />);
    expect(screen.querySelector('input[type=file]')).toBeFalsy();
    expect(screen.querySelector('[role=status]')).toBeTruthy();
  });

  test('traces development modules by context without implying a production size', async () => {
    const { render, screen, userEvent } = await createDOM();
    const source = 'src/shop/<cart>.tsx';
    const chunk = 'src/shop/cart.tsx_Cart_click_mlxHwcjTuME.js';
    await render(
      <QrlGraph
        development
        rows={[{ source, chunk, symbol: 'Cart_click_mlxHwcjTuME', context: 'onClick$' }]}
      />
    );
    expect(screen.querySelector('.qrl-head')?.textContent).toContain('Dev module');
    expect(screen.querySelector('.qrl-path button')?.textContent).toContain('onClick$');
    expect(screen.querySelector('.qrl-path button span:last-child')?.textContent).toBe('click');
    expect(screen.querySelector('.qrl-path button')?.getAttribute('title')).toContain(
      'Cart_click_mlxHwcjTuME'
    );
    expect(screen.querySelector('cart')).toBeFalsy();
    expect(screen.querySelector('.qrl-source')?.getAttribute('title')).toBe(source);
    expect(screen.querySelector('.qrl-chunk')?.getAttribute('title')).toBe(chunk);
    expect(screen.querySelector('.qrl-chunk small')).toBeFalsy();
    expect(screen.querySelector('button[aria-label="Sort by size"]')).toBeFalsy();
    expect(screen.querySelector('button[aria-label="Shared only"]')).toBeFalsy();
    await userEvent('.qrl-source', 'click');
    expect(screen.querySelector('.qrl-trace')?.textContent).toContain(chunk);
  });

  test('shows shared.js once and traces all its symbols across files', async () => {
    const { render, screen, userEvent } = await createDOM();
    await render(<QrlChunks report={report} />);
    expect(screen.querySelector('input[type="file"]')).toBeFalsy();
    expect(screen.querySelectorAll('button[title="cart.tsx"]')).toHaveLength(1);
    expect(screen.querySelectorAll('button[title="shared.js"]')).toHaveLength(1);
    expect(screen.querySelectorAll('.qrl-path')).toHaveLength(3);
    expect(screen.querySelector('button[title="add"]')).toBeFalsy();
    await userEvent('button[title="shared.js"]', 'click');
    expect(screen.querySelectorAll('.qrl-path')).toHaveLength(3);
    expect(screen.querySelector('button[title="render"]')).toBeFalsy();
    await userEvent('button[title="open"]', 'click');
    expect(screen.querySelector('.qrl-path button[aria-pressed="true"]')?.textContent).toBe('open');
    expect(screen.querySelector('button[title="header.tsx"][data-linked]')).toBeTruthy();
    expect(screen.querySelector('button[title="shared.js"][data-linked]')).toBeTruthy();
  });

  test('traces cart.tsx to both chunks and returns to the filtered project', async () => {
    const { render, screen, userEvent } = await createDOM();
    await render(<QrlChunks report={report} />);
    await userEvent('button[aria-label="Shared only"]', 'click');
    await userEvent('button[aria-label="Zoom in"]', 'click');
    expect(screen.querySelector('.qrl-zoom span')?.textContent).toBe('120%');
    expect(screen.querySelector('button[title="cart.js"]')).toBeFalsy();
    await userEvent('button[title="cart.tsx"]', 'click');
    expect(screen.querySelectorAll('.qrl-path')).toHaveLength(3);
    await userEvent('button[title="render"]', 'click');
    expect(screen.querySelector('button[title="cart.js"][data-linked]')).toBeTruthy();
    expect(screen.querySelector('button[title="shared.js"][data-linked]')).toBeFalsy();
    await userEvent('button[title="shared.js"]', 'click');
    expect(screen.querySelector('button[title="open"]')).toBeTruthy();
    await userEvent('button[aria-label="Back to project"]', 'click');
    expect(screen.querySelector('.qrl-zoom span')?.textContent).toBe('120%');
    expect(screen.querySelector('button[title="cart.js"]')).toBeFalsy();
    expect(screen.querySelectorAll('.qrl-path')).toHaveLength(2);
    await userEvent('button[aria-label="Reset view"]', 'click');
    expect(screen.querySelector('.qrl-zoom span')?.textContent).toBe('100%');
    expect(screen.querySelectorAll('.qrl-path')).toHaveLength(3);
  });
});

test('opens per-QRL history without resetting zoom or requesting a new execution', async () => {
  const { render, screen, userEvent } = await createDOM();
  await render(<QrlGraph development rows={report} />);
  expect(screen.querySelectorAll('.qrl-path')).toHaveLength(4);
  await userEvent('button[aria-label="Zoom in"]', 'click');
  await userEvent('button[title="add"]', 'click');
  expect(screen.querySelector('aside')?.textContent).toContain('No page timings');
  expect(screen.querySelector('aside')?.textContent).not.toMatch(
    /Execute|Replay|Preparation|End to end/
  );
  await userEvent('button[title="Close history"]', 'click');
  expect(screen.querySelector('aside')).toBeFalsy();
  expect(screen.querySelector('.qrl-zoom span')?.textContent).toBe('120%');
  expect(screen.querySelector('button[aria-label="Live Renders"]')).toBeFalsy();
  expect(screen.querySelector('button[aria-label="Clear history"]')).toBeTruthy();
});

test('static reports do not show live timing controls', async () => {
  const { render, screen } = await createDOM();
  await render(<QrlChunks report={report} />);
  expect(screen.querySelector('button[aria-label="Live Renders"]')).toBeFalsy();
  expect(screen.querySelector('button[aria-label="Clear history"]')).toBeFalsy();
});

test('opens a render mark on its own call and separates the server snapshot from page timings', async () => {
  const { render, screen, userEvent } = await createDOM();
  const component = { ...report[2], context: 'component$' };
  const handler = { ...report[0], context: 'onClick$' };
  const rows = [component, handler];
  const call = { id: 1, component: 'render', start: 0, end: 2, duration: 2 };
  const index = createHistoryIndex(rows, undefined, [
    { ...call, phase: 'ssr', viteId: 'cart.tsx_render', duration: 17, end: 17 },
  ]);
  const history = index.update(
    [
      { ...call, phase: 'csr', viteId: component.chunk },
      { ...call, phase: 'csr', viteId: handler.chunk, component: 'add', id: 2 },
    ],
    []
  );
  await render(<QrlGraph development rows={rows} history={noSerialize(history)} />);
  await userEvent('.qrl-mark[data-kind="Render"]', 'click');
  expect(screen.querySelector('aside')?.textContent).toContain('Server render');
  expect(screen.querySelector('aside')?.textContent).toContain('17ms');
  expect(screen.querySelector('.qrl-totals')?.textContent).not.toContain('17ms');
  expect(screen.querySelector('.qrl-records [aria-expanded="true"]')?.textContent).toContain(
    'Render'
  );
  expect(screen.querySelectorAll('.qrl-records li')).toHaveLength(1);
  await userEvent('button[title="Close history"]', 'click');
  await userEvent('button[title="onClick$ add"]', 'click');
  expect(screen.querySelector('aside')?.textContent).not.toContain('Server render');
  expect(screen.querySelector('.qrl-records')?.textContent).toContain('Event');
  expect(screen.querySelector('.qrl-metrics')).toBeFalsy();
});

test('explains missing execution timings and retained totals in the drawer', async () => {
  const { render, screen, userEvent } = await createDOM();
  const row = { ...report[2], context: 'component$', timingUnavailable: true };
  const history = createHistoryIndex([row]).update([], []);
  await render(
    <QrlGraph development rows={[row]} history={noSerialize({ ...history, truncated: true })} />
  );
  await userEvent('button[title="component$ render"]', 'click');
  const drawer = screen.querySelector('aside')!;
  expect(drawer.textContent).toContain('Execution timing is unavailable for this export.');
  expect(drawer.textContent).toContain('Downloads are still recorded.');
  expect(drawer.textContent).toContain('Only recent events are shown.');
  expect(drawer.textContent).not.toContain('Totals include earlier events.');
});

test('moves through QRL history in both directions without losing records', async () => {
  const { render, screen, userEvent } = await createDOM();
  const row = { ...report[2], context: 'component$' };
  const history = createHistoryIndex([row]).update([], []);
  const summary = [...history.rows.values()][0];
  for (let i = 1; i <= 52; i++) {
    summary.events.push({ id: String(i), kind: 'Render', start: i, end: i + 1, execution: 1 });
  }
  const App = component$(() => {
    const cleared = useSignal(false);
    return (
      <>
        <button
          id="refill"
          onClick$={() => {
            cleared.value = false;
          }}
        >
          Refill
        </button>
        <QrlGraph
          development
          rows={[row]}
          history={cleared.value ? undefined : noSerialize(history)}
          clear$={() => {
            cleared.value = true;
          }}
        />
      </>
    );
  });
  await render(<App />);
  await userEvent('button[title="component$ render"]', 'click');
  const check = (page: number, newest: number) => {
    expect(screen.querySelector('.qrl-pagination span')?.textContent).toBe(page + ' / 3');
    expect(screen.querySelector('.qrl-records button')?.textContent).toContain('+' + newest + 'ms');
    expect(screen.querySelectorAll('.qrl-records button')).toHaveLength(Math.min(20, newest));
  };
  const older = '.qrl-pagination button:last-child';
  const newer = '.qrl-pagination button:first-child';
  check(1, 52);
  await userEvent(older, 'click');
  check(2, 32);
  await userEvent(older, 'click');
  check(3, 12);
  await userEvent(newer, 'click');
  check(2, 32);
  await userEvent(newer, 'click');
  check(1, 52);
  const mark = 'button[aria-label="Inspect Render 52 for render"]';
  await userEvent(mark, 'click');
  expect(screen.querySelector('.qrl-metrics')).toBeTruthy();
  await userEvent(older, 'click');
  check(2, 32);
  await userEvent(mark, 'click');
  check(1, 52);
  expect(screen.querySelector('.qrl-metrics')).toBeTruthy();
  await userEvent(older, 'click');
  await userEvent('button[aria-label="Clear history"]', 'click');
  expect(screen.querySelector('aside')?.textContent).toContain('No page timings yet.');
  await userEvent('#refill', 'click');
  check(1, 52);
});

test('marks only thrown and rejected calls as errors', async () => {
  const { render, screen } = await createDOM();
  const row = { ...report[0], context: 'onClick$' };
  const calls = (['invoked', 'returned', 'threw', 'rejected'] as const).map((outcome, i) => ({
    id: i + 1,
    component: row.symbol,
    phase: 'csr' as const,
    viteId: row.chunk,
    start: i,
    end: i,
    duration: 0,
    outcome,
  }));
  const history = createHistoryIndex([row]).update(calls, []);
  await render(<QrlGraph development rows={[row]} history={noSerialize(history)} />);
  expect(screen.querySelectorAll('.qrl-mark').length).toBe(4);
  expect(screen.querySelectorAll('.qrl-mark[data-error="true"]').length).toBe(2);
});
