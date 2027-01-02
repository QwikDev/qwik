import {
  $,
  component$,
  useComputed$,
  useSignal,
  useTask$,
  useVisibleTask$,
  type NoSerialize,
  type QRL,
  type Signal,
} from '@qwik.dev/core';
import { IconMagnifyingGlass } from '../../components/Icons/Icons';
import type { QrlRow } from './qrl-chunks';
import {
  indexQrlProject,
  selectQrlLinks,
  rankQrlLinks,
  layoutQrlGraph,
  type GraphFocus,
} from './qrl-graph';
import { HistoryDrawer, measured, type Selection } from './HistoryDrawer';
import { historyKey, type HistoryView } from './qrl-history';
import { enableNavigation, zoomAt, ZOOM } from './qrl-viewport';

type Graph = ReturnType<typeof layoutQrlGraph>;
type Node = Graph['sources'][number];
const RECENT_MARKS = 8;
const sortLabels = {
  project: 'Project order',
  execution: 'Execution ↓',
  average: 'Average ↓',
  maximum: 'Longest ↓',
  download: 'Download ↓',
};
type Sort = keyof typeof sortLabels;

function Connector({ node, index }: { node: Node; index: number }) {
  const y = (node.start + node.span / 2 - index) * 100;
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
      <path d={`M0 ${y} C50 ${y} 50 50 100 50`} vector-effect="non-scaling-stroke" />
    </svg>
  );
}

function countLabel(count: number, name: string) {
  return `${count.toLocaleString()} ${name}${count === 1 ? '' : 's'}`;
}

const Paths = component$<{
  graph: Graph;
  focus?: GraphFocus;
  development?: boolean;
  selected: Signal<string | undefined>;
  history?: NoSerialize<HistoryView>;
  select$: QRL<(selection: Selection) => void>;
  open$: QRL<(target: GraphFocus, key?: string) => void>;
}>(({ graph, focus, selected, open$, development, history, select$ }) => {
  const output = development ? 'Dev module' : 'Output chunk';
  const active = selected.value
    ? graph.links.find((link) => link.key === selected.value)
    : ((!focus ? graph.links.find((link) => link.to.shared && link.from.start === 0) : undefined) ??
      graph.links[0]);
  if (!graph.links.length) {
    return (
      <p class="text-muted-foreground p-8 text-center text-sm" role="status">
        No matching QRLs. Try another search or reset the filters.
      </p>
    );
  }
  return (
    <>
      <div class="qrl-head text-muted-foreground text-sm font-medium">
        <span>Source file</span>
        <span>{development ? 'QRL symbol · Execution' : focus ? 'QRL symbol' : 'QRLs'}</span>
        <span>{output}</span>
      </div>
      <div class="qrl-map">
        {(['source', 'chunk'] as const).map((kind) =>
          (kind === 'source' ? graph.sources : graph.chunks).map(
            ({ name, start, span, size, shared }) => {
              const split = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1;
              const file = name.slice(split) || name;
              const suffix = file.lastIndexOf('_') + 1;
              return (
                <button
                  key={kind + name}
                  type="button"
                  class={`qrl-node qrl-${kind}`}
                  style={{ gridRow: `${start + 1} / span ${span}` }}
                  title={name}
                  aria-label={`${kind === 'source' ? 'Source file' : output} ${name}`}
                  aria-current={focus?.kind === kind ? 'true' : undefined}
                  data-linked={active?.[kind] === name ? 'true' : undefined}
                  onClick$={() =>
                    open$({ kind, name }, active?.[kind] === name ? active?.key : undefined)
                  }
                >
                  {kind === 'chunk' && suffix > 0 ? (
                    <code class="flex overflow-hidden">
                      <span class="qrl-prefix truncate">{file.slice(0, suffix)}</span>
                      <span class="max-w-full shrink-0 truncate">{file.slice(suffix)}</span>
                    </code>
                  ) : (
                    <code class="block truncate">{file}</code>
                  )}
                  {kind === 'source' && split > 0 && (
                    <small class="block truncate">{name.slice(0, split)}</small>
                  )}
                  {size !== undefined && (
                    <small class="block truncate" title="Code length of the whole output chunk">
                      Size {size.toLocaleString()}
                      {shared && <span class="qrl-shared"> · Shared</span>}
                    </small>
                  )}
                </button>
              );
            }
          )
        )}
        {graph.links.map(({ source, chunk, symbol, context, count, from, to, key }, index) => {
          const row = { source, chunk, symbol, context };
          const linked = active?.key === key;
          const summary = history?.rows.get(key);
          const recent = summary?.events.slice(-RECENT_MARKS) ?? [];
          const showSymbol = focus || development;
          const shortName = development
            ? (symbol.match(/(?:^|_)([^_]+)_[A-Za-z0-9]+$/)?.[1] ?? symbol)
            : symbol;
          const label = showSymbol
            ? context
              ? `${context} ${symbol}`
              : symbol
            : countLabel(count, 'QRL');
          return (
            <div
              class="qrl-path"
              key={key}
              data-linked={linked ? 'true' : undefined}
              style={{
                gridRow: String(index + 1),
                strokeWidth: Math.min(5, 1.3 + Math.log2(count)),
              }}
            >
              <Connector index={index} node={from} />
              <div class="qrl-symbol">
                <button
                  class="qrl-label"
                  type="button"
                  aria-label={`${source} → ${label} → ${chunk}`}
                  aria-pressed={focus || development ? linked : undefined}
                  title={label}
                  onClick$={() => {
                    if (development) {
                      return select$({ row });
                    } else if (focus) {
                      selected.value = key;
                    } else {
                      return open$({ kind: 'source', name: source }, key);
                    }
                  }}
                >
                  {showSymbol && context ? (
                    <>
                      <span class="truncate">{context}</span>
                      <span class="truncate text-xs opacity-80">{shortName}</span>
                    </>
                  ) : (
                    <span class="truncate">{showSymbol ? shortName : label}</span>
                  )}
                </button>
                {development && (
                  <div class="qrl-recent">
                    {recent.map(({ id, kind, execution, download, outcome }) => (
                      <button
                        key={id}
                        type="button"
                        class="qrl-mark"
                        data-kind={kind}
                        data-error={
                          outcome === 'threw' || outcome === 'rejected' ? 'true' : undefined
                        }
                        title={kind + ' · ' + measured(execution ?? download)}
                        aria-label={'Inspect ' + kind + ' ' + id + ' for ' + symbol}
                        onClick$={() => select$({ row, event: id })}
                      />
                    ))}
                    <span title="Cumulative successful execution time">
                      {measured(summary?.execution)}
                    </span>
                  </div>
                )}
              </div>
              <Connector index={index} node={to} />
            </div>
          );
        })}
      </div>
      {focus && active && (
        <p class="qrl-trace" aria-live="polite">
          <code>{active.source}</code> →{' '}
          <code>
            {active.context && active.context + ' '}
            {active.symbol}
          </code>{' '}
          → <code>{active.chunk}</code>
        </p>
      )}
    </>
  );
});

interface QrlGraphProps {
  rows: QrlRow[];
  history?: NoSerialize<HistoryView>;
  clear$?: QRL<() => void>;
  development?: boolean;
}

export const QrlGraph = component$<QrlGraphProps>(({ rows, development, history, clear$ }) => {
  const query = useSignal('');
  const sharedOnly = useSignal(false);
  const bySize = useSignal(false);
  const focus = useSignal<GraphFocus>();
  const selected = useSignal<string>();
  const zoom = useSignal(ZOOM.initial);
  const sort = useSignal<Sort>('project');
  const drawer = useSignal<Selection>();
  const selectionId = useSignal(0);
  const select = $((selection: Selection) => {
    selected.value = historyKey(selection.row);
    selectionId.value++;
    drawer.value = selection;
  });
  const viewport = useSignal<HTMLDivElement>();
  const position = useSignal({ left: 0, top: 0 });
  const project = useComputed$(() => indexQrlProject(rows));
  const matches = useComputed$(() =>
    selectQrlLinks(project.value, {
      development,
      query: query.value,
      sharedOnly: sharedOnly.value,
      bySize: bySize.value,
      focus: focus.value,
    })
  );
  const ranked = useComputed$(({ previous }) => {
    const metric = sort.value;
    if (metric === 'project') {
      return matches.value;
    }
    const summaries = history?.rows;
    return rankQrlLinks(
      matches.value,
      (row) => summaries?.get(row.key)?.[metric],
      previous as ReturnType<typeof selectQrlLinks> | undefined
    );
  });
  const graph = useComputed$(() => layoutQrlGraph(ranked.value, project.value.shared));

  const open = $((target?: GraphFocus, key?: string) => {
    const view = viewport.value;
    if (!focus.value && view) {
      position.value = { left: view.scrollLeft, top: view.scrollTop };
    }
    drawer.value = undefined;
    selected.value = key;
    focus.value = target;
  });

  useTask$(({ track }) => {
    const current = track(() => rows);
    const target = focus.value;
    if (
      development &&
      selected.value &&
      !current.some((row) => historyKey(row) === selected.value)
    ) {
      drawer.value = undefined;
      selected.value = undefined;
    }
    if (development && target && !current.some((row) => row[target.kind] === target.name)) {
      focus.value = undefined;
    }
  });

  useVisibleTask$(({ track, cleanup }) => {
    const target = track(() => focus.value);
    const view = viewport.value!;
    if (target) {
      view.style.removeProperty('--zoom');
      const selected = view.querySelector<HTMLButtonElement>('.qrl-path button[aria-pressed=true]');
      view.scrollTo(0, (selected?.offsetTop ?? 0) - view.clientHeight / 2);
      selected?.focus({ preventScroll: true });
    } else {
      view.style.setProperty('--zoom', String(zoom.value / 100));
      view.scrollTo(position.value.left, position.value.top);
      cleanup(enableNavigation(view, zoom));
    }
  });

  const { sources, chunks, total, shared } = graph.value;
  const target = focus.value;
  return (
    <>
      <div
        class="qrl-summary text-muted-foreground flex flex-wrap items-center gap-x-5 gap-y-1 text-sm"
        aria-live="polite"
      >
        <span>{countLabel(sources.length, 'source file')}</span>
        <span>{countLabel(total, 'QRL')}</span>
        <span>{countLabel(chunks.length, development ? 'dev module' : 'chunk')}</span>
        {development ? (
          <span>Compiled this session · Timings from this page</span>
        ) : (
          <span title="Output chunks with QRLs from more than one source file">
            {shared} shared
          </span>
        )}
      </div>
      <div class="qrl-toolbar flex min-w-0 flex-wrap items-center gap-2 text-sm">
        {target ? (
          <>
            <button type="button" aria-label="Back to project" onClick$={() => open()}>
              ← Back to project
            </button>
            <code class="min-w-0 truncate" title={target.name}>
              {target.name}
            </code>
          </>
        ) : (
          <>
            <label class="border-border flex min-w-0 flex-1 items-center gap-2 rounded-md border px-3">
              <IconMagnifyingGlass class="text-muted-foreground h-4 w-4 shrink-0" />
              <input
                type="search"
                class="min-w-0 flex-1 py-2"
                aria-label="Search QRLs"
                placeholder={
                  development ? 'Search files, QRLs or modules' : 'Search files, QRLs or chunks'
                }
                value={query.value}
                onInput$={(_, input) => {
                  query.value = input.value;
                  viewport.value!.scrollTo(0, 0);
                }}
              />
            </label>
            {!development && (
              <button
                type="button"
                aria-label="Shared only"
                aria-pressed={sharedOnly.value}
                onClick$={() => {
                  sharedOnly.value = !sharedOnly.value;
                  viewport.value!.scrollTo(0, 0);
                }}
              >
                Shared only
              </button>
            )}
            {!development && (
              <button
                type="button"
                aria-label="Sort by size"
                aria-pressed={bySize.value}
                onClick$={() => {
                  bySize.value = !bySize.value;
                  viewport.value!.scrollTo(0, 0);
                }}
              >
                Size ↓
              </button>
            )}
            {development && (
              <select
                class="bg-background border-border h-9 rounded-md border px-2"
                aria-label="Sort QRLs"
                value={sort.value}
                onChange$={(_, control) => {
                  sort.value = control.value as Sort;
                  viewport.value!.scrollTo(0, 0);
                }}
              >
                {Object.entries(sortLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
            <div class="qrl-zoom border-border flex items-center rounded-md border">
              <button
                type="button"
                aria-label="Zoom out"
                disabled={zoom.value <= ZOOM.min}
                onClick$={() => zoomAt(viewport.value!, zoom, -ZOOM.step)}
              >
                −
              </button>
              <span class="text-center text-xs tabular-nums">{zoom.value}%</span>
              <button
                type="button"
                aria-label="Zoom in"
                disabled={zoom.value >= ZOOM.max}
                onClick$={() => zoomAt(viewport.value!, zoom, ZOOM.step)}
              >
                +
              </button>
            </div>
            <button
              type="button"
              aria-label="Reset view"
              onClick$={() => {
                query.value = '';
                sharedOnly.value = false;
                bySize.value = false;
                sort.value = 'project';
                zoom.value = ZOOM.initial;
                viewport.value!.style.removeProperty('--zoom');
                viewport.value!.scrollTo(0, 0);
              }}
            >
              Reset
            </button>
          </>
        )}
        {development && (
          <button type="button" aria-label="Clear history" onClick$={clear$}>
            Clear history
          </button>
        )}
      </div>
      <div
        data-development={development ? 'true' : undefined}
        class="qrl-viewport custom-scrollbar"
        ref={viewport}
        role="region"
        aria-label={target ? 'QRL details' : 'Project graph'}
        data-overview={!target ? 'true' : undefined}
      >
        <div class="qrl-sheet">
          {development && !rows.length ? (
            <p class="text-muted-foreground p-8 text-center text-sm" role="status">
              No client QRLs compiled yet. Visit a page in your app to see its modules.
            </p>
          ) : (
            <Paths
              key={target ? target.kind + target.name : 'overview'}
              graph={graph.value}
              focus={target}
              selected={selected}
              development={development}
              open$={open}
              history={history}
              select$={select}
            />
          )}
        </div>
      </div>
      {!target && (
        <p class="text-muted-foreground text-xs">
          {development &&
            'Select a QRL or a mark for history. Filled marks show calls, outlines show downloads. '}
          Select a file or {development ? 'module' : 'chunk'} to trace its QRLs. Drag to pan and
          Ctrl + scroll to zoom.
        </p>
      )}
      {development && drawer.value && (
        <HistoryDrawer
          key={history ? selectionId.value : 'empty'}
          history={history}
          selection={drawer.value}
          onClose$={() => {
            drawer.value = undefined;
          }}
        />
      )}
    </>
  );
});
