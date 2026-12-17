import { component$, useSignal, useVisibleTask$, type NoSerialize, type QRL } from '@qwik.dev/core';
import { IconButton } from '../../components/IconButton/IconButton';
import { IconXMark } from '../../components/Icons/Icons';
import { StatCard } from '../Performance/components/StatCard';
import { formatMs } from '../Performance/utils/formatMs';
import { historyPage, historyKey, type HistoryView, type TimingEvent } from './qrl-history';
import type { QrlRow } from './qrl-chunks';

export interface Selection {
  row: QrlRow;
  event?: string;
}

const PAGE_SIZE = 20;
export const measured = (value?: number) => (value === undefined ? '—' : formatMs(value));

function Details({ event }: { event: TimingEvent }) {
  const metrics = [
    ['Wait for response', measured(event.wait)],
    ['Receive', measured(event.receive)],
    ['Download', measured(event.download)],
    ['Execution', measured(event.execution)],
  ];
  return (
    <dl class="qrl-metrics">
      {metrics.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
      {event.transferSize !== undefined && (
        <div>
          <dt>Transferred</dt>
          <dd>{event.transferSize.toLocaleString()} B</dd>
        </div>
      )}
      {event.outcome && (
        <div>
          <dt>Result</dt>
          <dd>
            {event.outcome === 'invoked' ? 'Invoked (settlement not tracked)' : event.outcome}
          </dd>
        </div>
      )}
    </dl>
  );
}

export const HistoryDrawer = component$<{
  selection: Selection;
  history?: NoSerialize<HistoryView>;
  onClose$: QRL<() => void>;
}>(({ selection, history, onClose$ }) => {
  const panel = useSignal<HTMLElement>();
  const downloadsOnly = useSignal(false);
  const page = useSignal(0);
  const scrollArea = useSignal<HTMLDivElement>();
  const expanded = useSignal(selection.event);
  const { row } = selection;
  const summary = history?.rows.get(historyKey(row));
  const requests = history?.modules.get(row.chunk);
  const shared = !!requests?.length && summary?.download === undefined;
  const events = (downloadsOnly.value ? requests : summary?.events) ?? [];
  const { pages, current, visible } = historyPage(events, page.value, PAGE_SIZE, expanded.value);

  useVisibleTask$(({ cleanup }) => {
    const element = panel.value!;
    const doc = element.ownerDocument;
    const previous = doc.activeElement as HTMLElement | null;
    element.focus({ preventScroll: true });
    const list = scrollArea.value;
    const details = list?.querySelector('.qrl-metrics');
    if (list && details) {
      list.scrollTop += Math.max(
        0,
        details.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom
      );
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && element.contains(event.target as Node)) {
        event.stopPropagation();
        void onClose$();
      }
    };
    doc.addEventListener('keydown', escape, true);
    cleanup(() => {
      doc.removeEventListener('keydown', escape, true);
      previous?.focus?.({ preventScroll: true });
    });
  });

  return (
    <aside
      class="qrl-drawer overscroll-contain text-sm"
      aria-label="QRL history"
      tabIndex={-1}
      ref={panel}
    >
      <header class="border-border flex items-center justify-between border-b px-4 py-3">
        <h2 class="font-semibold">QRL history</h2>
        <IconButton title="Close history" onClick$={onClose$}>
          <IconXMark class="h-5 w-5" />
        </IconButton>
      </header>
      <div
        ref={scrollArea}
        class="custom-scrollbar flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain p-4"
      >
        <div class="break-words">
          <code class="block text-xs font-medium">{row.symbol}</code>
          <small class="text-muted-foreground">
            {row.source} · {row.context}
          </small>
        </div>
        {summary?.timingUnavailable && (
          <p role="status">
            Execution timing is unavailable for this export. Downloads are still recorded.
          </p>
        )}
        <div class="qrl-totals">
          <StatCard compact label="Total execution" value={measured(summary?.execution)} />
          <StatCard compact label="Average" value={measured(summary?.average)} />
          <StatCard compact label="Longest" value={measured(summary?.maximum)} />
          <StatCard compact label="Total download" value={measured(summary?.download)} />
        </div>
        {summary?.serverRender !== undefined && (
          <StatCard
            compact
            label="Server render"
            value={measured(summary.serverRender)}
            subtitle="Latest server snapshot, excluded from page totals."
          />
        )}
        <label class="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={downloadsOnly.value}
            onChange$={(_, input) => {
              downloadsOnly.value = input.checked;
              page.value = 0;
              expanded.value = undefined;
            }}
          />
          {shared ? 'Only shared module downloads' : 'Only downloads'}
        </label>
        <p class="text-muted-foreground text-xs">
          — Unmeasured. Only successful calls contribute to execution totals.
          {history?.truncated && ' Only recent events are shown.'}
        </p>
        {visible.length === 0 ? (
          <p class="text-muted-foreground py-6 text-center text-sm" role="status">
            {downloadsOnly.value ? 'No downloads yet.' : 'No page timings yet.'}
          </p>
        ) : (
          <ol class="qrl-records">
            {visible.map((event) => {
              const isOpen = event.id === expanded.value;
              return (
                <li key={event.id}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick$={() => {
                      page.value = current;
                      expanded.value = isOpen ? undefined : event.id;
                    }}
                  >
                    <span class="qrl-kind" data-kind={event.kind}>
                      {event.kind}
                    </span>
                    <span class="text-muted-foreground min-w-0 flex-1 text-left text-xs">
                      +{formatMs(event.start)}
                    </span>
                    <strong>{measured(event.execution ?? event.download)}</strong>
                    <span aria-hidden="true">{isOpen ? '−' : '+'}</span>
                  </button>
                  {isOpen && <Details event={event} />}
                </li>
              );
            })}
          </ol>
        )}
      </div>
      {pages > 1 && (
        <footer class="qrl-pagination border-border shrink-0 justify-between border-t px-4 py-3">
          <button
            type="button"
            disabled={!current}
            value={current - 1}
            onClick$={(_, button) => {
              expanded.value = undefined;
              page.value = Number(button.value);
              scrollArea.value!.scrollTop = 0;
            }}
          >
            Newer
          </button>
          <span>
            {current + 1} / {pages}
          </span>
          <button
            type="button"
            disabled={current + 1 === pages}
            value={current + 1}
            onClick$={(_, button) => {
              expanded.value = undefined;
              page.value = Number(button.value);
              scrollArea.value!.scrollTop = 0;
            }}
          >
            Older
          </button>
        </footer>
      )}
    </aside>
  );
});
