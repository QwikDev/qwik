import { component$, useSignal, useVisibleTask$, type NoSerialize, type QRL } from '@qwik.dev/core';
import { IconButton } from '../../components/IconButton/IconButton';
import { IconXMark } from '../../components/Icons/Icons';
import { StatCard } from '../Performance/components/StatCard';
import { formatMs } from '../Performance/utils/formatMs';
import {
  historyPage,
  executionKinds,
  historyKey,
  type HistoryView,
  type TimingEvent,
} from './qrl-history';
import type { QrlRow } from './qrl-chunks';

export interface Selection {
  row?: QrlRow;
  event?: string;
}

const PAGE_SIZE = 20;
export const measured = (value?: number) => (value === undefined ? '—' : formatMs(value));

function Details({ event }: { event: TimingEvent }) {
  const metrics = [
    ['Wait for response', measured(event.wait)],
    ['Receive', measured(event.receive)],
    ['Download', measured(event.download)],
    ['Preparation', measured(event.preparation)],
    ['Execution', measured(event.execution)],
    ['End to end', measured(event.total)],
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
          <dd>{event.outcome}</dd>
        </div>
      )}
    </dl>
  );
}

export const HistoryDrawer = component$<{
  selection: Selection;
  history?: NoSerialize<HistoryView>;
  select$: QRL<(selection?: Selection) => void>;
}>(({ selection, history, select$ }) => {
  const panel = useSignal<HTMLElement>();
  const filter = useSignal('All');
  const page = useSignal(0);
  const expanded = useSignal(selection.event);
  const { row } = selection;
  const summary = row && history?.rows.get(historyKey(row));
  const requests = row && history?.modules.get(row.chunk);
  const shared = !!requests?.length && summary?.download === undefined;
  const records = row ? (filter.value === 'Download' ? requests : summary?.events) : history?.live;
  const events =
    !row && filter.value !== 'All'
      ? (records?.filter((record) => record.kind === filter.value) ?? [])
      : (records ?? []);
  const { pages, current, visible } = historyPage(events, page.value, PAGE_SIZE, expanded.value);
  const title = row ? 'QRL history' : 'Live Renders';

  useVisibleTask$(({ cleanup }) => {
    const element = panel.value!;
    const doc = element.ownerDocument;
    const previous = doc.activeElement as HTMLElement | null;
    element.focus({ preventScroll: true });
    element.querySelector('header')?.scrollIntoView?.({ block: 'nearest' });
    element.querySelector('.qrl-metrics')?.scrollIntoView?.({ block: 'nearest' });
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && element.contains(event.target as Node)) {
        event.stopPropagation();
        void select$();
      }
    };
    doc.addEventListener('keydown', escape, true);
    cleanup(() => {
      doc.removeEventListener('keydown', escape, true);
      previous?.focus?.({ preventScroll: true });
    });
  });

  return (
    <aside class="qrl-drawer text-sm" aria-label={title} tabIndex={-1} ref={panel}>
      <header class="border-border flex items-center justify-between border-b px-4 py-3">
        <h2 class="font-semibold">{title}</h2>
        <IconButton title="Close history" onClick$={() => select$()}>
          <IconXMark class="h-5 w-5" />
        </IconButton>
      </header>
      <div class="custom-scrollbar flex min-h-0 flex-col gap-3 overflow-y-auto p-4">
        {row ? (
          <>
            <div class="break-words">
              <code class="block text-xs font-medium">{row.symbol}</code>
              <small class="text-muted-foreground">
                {row.source} · {row.context}
              </small>
            </div>
            <div class="qrl-totals">
              <StatCard compact label="Total execution" value={measured(summary?.execution)} />
              <StatCard compact label="Average" value={measured(summary?.average)} />
              <StatCard compact label="Longest" value={measured(summary?.maximum)} />
              <StatCard compact label="Total download" value={measured(summary?.download)} />
              <StatCard compact label="End to end" value={measured(summary?.total)} />
            </div>
            <label class="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={filter.value === 'Download'}
                onChange$={(_, input) => {
                  filter.value = input.checked ? 'Download' : 'All';
                  page.value = 0;
                  expanded.value = undefined;
                }}
              />
              {shared ? 'Only shared module downloads' : 'Only downloads'}
            </label>
            <p class="text-muted-foreground text-xs">
              — Unmeasured. Only successful calls contribute to totals. Downloads are listed
              separately when no call can be confirmed.
            </p>
          </>
        ) : (
          <>
            <p class="text-muted-foreground text-xs">
              Completed QRL calls in this page, newest first. Select a call to inspect its QRL.
            </p>
            <div class="qrl-filters">
              {['All', ...executionKinds].map((kind) => (
                <button
                  type="button"
                  key={kind}
                  aria-pressed={filter.value === kind}
                  onClick$={() => {
                    filter.value = kind;
                    page.value = 0;
                  }}
                >
                  {kind}
                </button>
              ))}
            </div>
            {!!history?.ssr.length && (
              <details>
                <summary>Server render snapshot</summary>
                <p class="text-muted-foreground text-xs">
                  Server process timings are excluded from page totals.
                </p>
                {history.ssr.map((entry) => (
                  <div key={entry.id} class="flex justify-between gap-2 text-xs">
                    <code class="truncate" title={entry.component}>
                      {entry.component}
                    </code>
                    {measured(entry.duration)}
                  </div>
                ))}
              </details>
            )}
          </>
        )}
        {visible.length === 0 ? (
          <p class="text-muted-foreground py-6 text-center text-sm" role="status">
            No timing records yet.
          </p>
        ) : (
          <ol class="qrl-records">
            {visible.map((event) => {
              const isOpen = !!row && event.id === expanded.value;
              return (
                <li key={event.id}>
                  <button
                    type="button"
                    aria-expanded={row ? isOpen : undefined}
                    onClick$={() => {
                      if (row) {
                        page.value = current;
                        expanded.value = expanded.value === event.id ? undefined : event.id;
                      } else {
                        return select$({ row: event.row, event: event.id });
                      }
                    }}
                  >
                    <span class="qrl-kind" data-kind={event.kind}>
                      {event.kind}
                    </span>
                    <span class="min-w-0 flex-1 text-left">
                      {!row && (
                        <code class="block truncate" title={event.row?.symbol}>
                          {event.row?.symbol}
                        </code>
                      )}
                      <span class="text-muted-foreground text-xs">+{formatMs(event.start)}</span>
                    </span>
                    <strong>{measured(event.execution ?? event.download)}</strong>
                    <span aria-hidden="true">{row ? (isOpen ? '−' : '+') : '→'}</span>
                  </button>
                  {isOpen && <Details event={event} />}
                </li>
              );
            })}
          </ol>
        )}
        {pages > 1 && (
          <div class="qrl-filters justify-between">
            <button
              type="button"
              disabled={!current}
              onClick$={() => {
                expanded.value = undefined;
                page.value = current - 1;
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
              onClick$={() => {
                expanded.value = undefined;
                page.value = current + 1;
              }}
            >
              Older
            </button>
          </div>
        )}
      </div>
    </aside>
  );
});
