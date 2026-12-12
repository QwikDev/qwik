import {
  $,
  component$,
  useComputed$,
  useSignal,
  useTask$,
  useVisibleTask$,
  type QRL,
  type Signal,
} from '@qwik.dev/core';
import { IconMagnifyingGlass } from '../../components/Icons/Icons';
import type { QrlRow } from './qrl-chunks';
import { buildQrlGraph, type GraphFocus } from './qrl-graph';
import { enableNavigation, zoomAt } from './qrl-viewport';

type Graph = ReturnType<typeof buildQrlGraph>;
type Node = Graph['sources'][number];
// Keep the generated hash and extension visible when labels overflow.
const CHUNK_SUFFIX_LENGTH = 11;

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
  open$: QRL<(target: GraphFocus, symbol?: string) => void>;
}>(({ graph, focus, selected, open$, development }) => {
  const output = development ? 'Dev module' : 'Output chunk';
  const active =
    graph.links.find((link) => link.symbol === selected.value) ??
    (!focus ? graph.links.find((link) => link.to.shared && link.from.start === 0) : undefined) ??
    graph.links[0];
  if (!active) {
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
        <span>{focus || development ? 'QRL symbol' : 'QRLs'}</span>
        <span>{output}</span>
      </div>
      <div class="qrl-map">
        {(['source', 'chunk'] as const).map((kind) =>
          (kind === 'source' ? graph.sources : graph.chunks).map(
            ({ name, start, span, size, shared }) => {
              const split = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1;
              const file = name.slice(split) || name;
              return (
                <button
                  key={kind + name}
                  type="button"
                  class={`qrl-node qrl-${kind}`}
                  style={{ gridRow: `${start + 1} / span ${span}` }}
                  title={name}
                  aria-label={`${kind === 'source' ? 'Source file' : output} ${name}`}
                  aria-current={focus?.kind === kind ? 'true' : undefined}
                  data-linked={active[kind] === name ? 'true' : undefined}
                  onClick$={() =>
                    open$({ kind, name }, active[kind] === name ? active.symbol : undefined)
                  }
                >
                  {kind === 'chunk' && file.length > 16 ? (
                    <code class="flex overflow-hidden">
                      <span class="truncate">{file.slice(0, -CHUNK_SUFFIX_LENGTH)}</span>
                      <span class="shrink-0">{file.slice(-CHUNK_SUFFIX_LENGTH)}</span>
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
        {graph.links.map(({ source, chunk, symbol, context, count, from, to }, index) => {
          const showSymbol = focus || (development && count === 1);
          const shortName = development ? symbol.slice(symbol.lastIndexOf('_') + 1) : symbol;
          const label = showSymbol
            ? context
              ? `${context} ${symbol}`
              : symbol
            : countLabel(count, 'QRL');
          return (
            <div
              class="qrl-path"
              key={source + ':' + symbol}
              data-linked={
                active.source === source && active.symbol === symbol ? 'true' : undefined
              }
              style={{
                gridRow: String(index + 1),
                strokeWidth: Math.min(5, 1.3 + Math.log2(count)),
              }}
            >
              <Connector index={index} node={from} />
              <button
                type="button"
                aria-label={`${source} → ${label} → ${chunk}`}
                aria-pressed={focus ? active.symbol === symbol : undefined}
                title={label}
                onClick$={() => {
                  if (focus) {
                    selected.value = symbol;
                  } else {
                    return open$({ kind: 'source', name: source }, symbol);
                  }
                }}
              >
                {showSymbol && context ? (
                  <>
                    <span class="truncate">{context}</span>
                    <span class="truncate text-xs opacity-80">{shortName}</span>
                  </>
                ) : (
                  <span class="truncate">{label}</span>
                )}
              </button>
              <Connector index={index} node={to} />
            </div>
          );
        })}
      </div>
      {focus && (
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
  development?: boolean;
}

export const QrlGraph = component$<QrlGraphProps>(({ rows, development }) => {
  const query = useSignal('');
  const sharedOnly = useSignal(false);
  const bySize = useSignal(false);
  const focus = useSignal<GraphFocus>();
  const selected = useSignal<string>();
  const zoom = useSignal(100);
  const viewport = useSignal<HTMLDivElement>();
  const position = useSignal({ left: 0, top: 0 });
  const graph = useComputed$(() =>
    buildQrlGraph(rows, {
      query: query.value,
      sharedOnly: sharedOnly.value,
      bySize: bySize.value,
      focus: focus.value,
    })
  );

  const open = $((target?: GraphFocus, symbol?: string) => {
    const view = viewport.value;
    if (!focus.value && view) {
      position.value = { left: view.scrollLeft, top: view.scrollTop };
    }
    selected.value = symbol;
    focus.value = target;
  });

  useTask$(({ track }) => {
    const current = track(() => rows);
    const target = focus.value;
    if (
      development &&
      target &&
      !current.some(
        (row) =>
          row[target.kind] === target.name && (!selected.value || selected.value === row.symbol)
      )
    ) {
      focus.value = undefined;
      selected.value = undefined;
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
          <span>Compiled during this dev session</span>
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
            <div class="qrl-zoom border-border flex items-center rounded-md border">
              <button
                type="button"
                aria-label="Zoom out"
                disabled={zoom.value <= 40}
                onClick$={() => zoomAt(viewport.value!, zoom, -20)}
              >
                −
              </button>
              <span class="text-center text-xs tabular-nums">{zoom.value}%</span>
              <button
                type="button"
                aria-label="Zoom in"
                disabled={zoom.value >= 220}
                onClick$={() => zoomAt(viewport.value!, zoom, 20)}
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
                zoom.value = 100;
                viewport.value!.style.removeProperty('--zoom');
                viewport.value!.scrollTo(0, 0);
              }}
            >
              Reset
            </button>
          </>
        )}
      </div>
      <div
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
            />
          )}
        </div>
      </div>
      {!target && (
        <p class="text-muted-foreground text-xs">
          Select a file or {development ? 'module' : 'chunk'} to trace its QRLs. Drag to pan and
          scroll to zoom.
        </p>
      )}
    </>
  );
});
