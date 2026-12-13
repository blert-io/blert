import { loadPlayerNetwork, PlayerNetworkOptions } from '@/actions/challenge';
import { createMemoryCache } from '@/api/cache';

export const MAX_LIMIT = 10_000;
export const MIN_CONNECTIONS_FLOOR = 2;
export const CACHE_TTL_SEC = 4 * 60 * 60;

const MAIN_CACHE_MAX_ENTRIES = 64;
const MAIN_CACHE_MAX_BYTES = 48 * 1024 * 1024;
const DATED_CACHE_MAX_ENTRIES = 8;
const DATED_CACHE_MAX_BYTES = 8 * 1024 * 1024;

export type PlayerNetwork = Awaited<ReturnType<typeof loadPlayerNetwork>>;

/** Network options with defaults resolved, so that cache keys are canonical. */
export type ResolvedNetworkOptions = PlayerNetworkOptions & {
  limit: number;
  minChallengesTogether: number;
};

type FilterOptions = Pick<
  ResolvedNetworkOptions,
  'type' | 'mode' | 'scale' | 'from' | 'to'
>;

export function cacheKey(options: FilterOptions): string {
  const key = new URLSearchParams();

  if (options.type !== undefined) {
    key.set('type', options.type.toString());
  }
  if (options.mode !== undefined) {
    key.set('mode', options.mode.toString());
  }
  if (options.scale !== undefined) {
    key.set('scale', options.scale.join(','));
  }
  if (options.from !== undefined) {
    key.set('from', options.from.toISOString().slice(0, 10));
  }
  if (options.to !== undefined) {
    key.set('to', options.to.toISOString().slice(0, 10));
  }

  key.sort();
  return key.toString();
}

function estimateNetworkBytes(network: PlayerNetwork): number {
  let bytes = 256;
  for (const node of network.nodes) {
    bytes += 48 + node.length * 2;
  }
  for (const edge of network.edges) {
    bytes += 96 + (edge.source.length + edge.target.length) * 2;
  }
  return bytes;
}

function loadCanonicalNetwork(options: FilterOptions): Promise<PlayerNetwork> {
  return loadPlayerNetwork({
    ...options,
    limit: MAX_LIMIT,
    minChallengesTogether: MIN_CONNECTIONS_FLOOR,
  });
}

/**
 * Main bounded LRU cache for undated network queries (the filters exposed by
 * the `/network` UI). Kept separate from dated queries so arbitrary date-range
 * sweeps cannot evict hot network views.
 */
const playerNetworkCache = createMemoryCache(
  {
    name: 'network',
    ttlSec: CACHE_TTL_SEC,
    maxEntries: MAIN_CACHE_MAX_ENTRIES,
    maxBytes: MAIN_CACHE_MAX_BYTES,
    sizeOf: estimateNetworkBytes,
  },
  (options: FilterOptions) => cacheKey(options),
  loadCanonicalNetwork,
);

/**
 * Smaller isolated LRU cache for ad-hoc `from`/`to` date-range queries.
 */
const datedNetworkCache = createMemoryCache(
  {
    name: 'network-dated',
    ttlSec: CACHE_TTL_SEC,
    maxEntries: DATED_CACHE_MAX_ENTRIES,
    maxBytes: DATED_CACHE_MAX_BYTES,
    sizeOf: estimateNetworkBytes,
  },
  (options: FilterOptions) => cacheKey(options),
  loadCanonicalNetwork,
);

/**
 * Filters a canonical network result down to the requested params.
 * Since canonical edges are ordered descending by count, any pair is a subset
 * of the canonical result.
 */
export function filterNetwork(
  network: PlayerNetwork,
  limit: number,
  minChallengesTogether: number,
): PlayerNetwork {
  if (
    minChallengesTogether <= MIN_CONNECTIONS_FLOOR &&
    network.edges.length <= limit
  ) {
    return network;
  }

  const edges: PlayerNetwork['edges'] = [];
  const nodeSet = new Set<string>();

  for (const edge of network.edges) {
    if (edge.value < minChallengesTogether) {
      continue;
    }
    edges.push(edge);
    nodeSet.add(edge.source);
    nodeSet.add(edge.target);
    if (edges.length >= limit) {
      break;
    }
  }

  if (edges.length === network.edges.length) {
    return network;
  }

  return {
    nodes: network.nodes.filter((node) => nodeSet.has(node)),
    edges,
    meta: network.meta,
  };
}

export async function getPlayerNetwork(
  options: ResolvedNetworkOptions,
): Promise<PlayerNetwork> {
  const filterOptions: FilterOptions = {
    type: options.type,
    mode: options.mode,
    scale: options.scale,
    from: options.from,
    to: options.to,
  };

  const cache =
    options.from !== undefined || options.to !== undefined
      ? datedNetworkCache
      : playerNetworkCache;

  const canonical = await cache.get(filterOptions);
  return filterNetwork(canonical, options.limit, options.minChallengesTogether);
}

export function clearPlayerNetworkCaches(): void {
  playerNetworkCache.clear();
  datedNetworkCache.clear();
}
