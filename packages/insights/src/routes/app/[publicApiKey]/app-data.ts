import { and, count, desc, eq, gte, max } from 'drizzle-orm';
import { errorTable, getDB } from '~/db';
import { getSlowEdges, getSymbolDetails } from '~/db/query';
import { loadReportScope } from '~/db/report-scope';
import { dbGetManifestStats } from '~/db/sql-manifest';
import { getRoutes } from '~/db/sql-routes';
import { comparePerformance, getManifestPerformance, groupSymbolChanges } from './performance';

export async function loadAppData({
  params,
  query,
}: {
  params: Record<string, string>;
  query: URLSearchParams;
}) {
  const db = getDB();
  const publicApiKey = params.publicApiKey;
  const scope = await loadReportScope(db, publicApiKey, query);
  const latestHash = scope.selectedHash;
  const previousHash = scope.previousHash;
  if (!latestHash) {
    return { latest: null, previous: null, change: null, slowSymbols: [], errors: [] };
  }
  const manifestHashes = [latestHash, previousHash].filter((hash): hash is string => Boolean(hash));
  const manifests = await dbGetManifestStats(db, publicApiKey, { manifestHashes });
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [latestEdges, previousEdges, symbolDetails, routes, errors] = await Promise.all([
    getSlowEdges(db, publicApiKey, latestHash ? [latestHash] : []),
    getSlowEdges(db, publicApiKey, previousHash ? [previousHash] : []),
    getSymbolDetails(db, publicApiKey, { manifestHashes: [latestHash] }),
    latestHash ? getRoutes(db, publicApiKey, [latestHash]) : [],
    db
      .select({
        message: errorTable.message,
        latest: max(errorTable.timestamp),
        count: count(),
      })
      .from(errorTable)
      .where(
        and(
          eq(errorTable.publicApiKey, publicApiKey),
          gte(errorTable.timestamp, dayAgo),
          eq(errorTable.manifestHash, latestHash)
        )
      )
      .groupBy(errorTable.message)
      .orderBy(desc(max(errorTable.timestamp)))
      .limit(3)
      .all(),
  ]);
  const names = new Map(symbolDetails.map((symbol) => [symbol.hash, symbol.fullName]));
  const previousEdgesBySymbol = new Map(previousEdges.map((edge) => [edge.to, edge]));
  const symbolRoutes = new Map<string, Set<string>>();
  for (const route of routes) {
    let routeNames = symbolRoutes.get(route.symbol);
    if (!routeNames) {
      routeNames = new Set();
      symbolRoutes.set(route.symbol, routeNames);
    }
    routeNames.add(route.route);
  }
  const slowSymbols = latestEdges
    .map((edge) => {
      const comparison = comparePerformance(
        edge.latency,
        previousEdgesBySymbol.get(edge.to)?.latency ?? []
      );
      return {
        hash: edge.to,
        name: names.get(edge.to) ?? edge.to,
        routes: Array.from(symbolRoutes.get(edge.to) ?? []).slice(0, 2),
        latency: comparison.p95,
        change: comparison.change,
        delta: comparison.delta,
        samples: comparison.samples,
        previousSamples: comparison.previousSamples,
      };
    })
    .sort((a, b) => (b.latency ?? -1) - (a.latency ?? -1));
  const latest = manifests.find((manifest) => manifest.hash === latestHash);
  const previous = manifests.find((manifest) => manifest.hash === previousHash);
  const latestPerformance = latest ? getManifestPerformance(latest.latency) : null;
  const previousPerformance = previous ? getManifestPerformance(previous.latency) : null;
  const latestLatency = latestPerformance?.p95 ?? null;
  const previousLatency = previousPerformance?.p95 ?? null;

  return {
    latest: latest
      ? {
          hash: latest.hash,
          timestamp: latest.timestamp.toISOString(),
          latency: latest.latency,
          p95: latestLatency,
          samples: latestPerformance?.samples ?? 0,
        }
      : null,
    previous: previous
      ? {
          hash: previous.hash,
          timestamp: previous.timestamp.toISOString(),
          latency: previous.latency,
          p95: previousLatency,
          samples: previousPerformance?.samples ?? 0,
        }
      : null,
    change:
      latestLatency !== null && previousLatency !== null && previousLatency > 0
        ? Math.round(((latestLatency - previousLatency) / previousLatency) * 100)
        : null,
    slowSymbols: groupSymbolChanges(slowSymbols).flatMap((group) => group.symbols),
    errors: errors.map((error) => ({
      message: error.message,
      latest: error.latest?.toISOString() ?? '',
      count: error.count,
    })),
  };
}
