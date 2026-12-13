import { ChallengeMode, ChallengeType } from '@blert/common';

jest.mock('@/actions/challenge', () => ({
  loadPlayerNetwork: jest.fn(),
}));
jest.mock('@/actions/redis');
jest.mock('@/utils/metrics', () => ({
  observeHttpRequest: jest.fn(),
  recordCacheResult: jest.fn(),
}));

import { loadPlayerNetwork } from '@/actions/challenge';
import redis from '@/actions/redis';
import { apiRequest } from '@/api/__tests__/request';
import {
  CACHE_TTL_SEC,
  clearPlayerNetworkCaches,
  MAX_LIMIT,
  MIN_CONNECTIONS_FLOOR,
} from '@/api/v1/network/cache';
import { GET } from '@/api/v1/network/route';

const NETWORK: Awaited<ReturnType<typeof loadPlayerNetwork>> = {
  nodes: ['1Ogp', '715', 'WWWWWWWWWWQQ'],
  edges: [
    { source: '1Ogp', target: '715', value: 12 },
    { source: '1Ogp', target: 'WWWWWWWWWWQQ', value: 7 },
    { source: '715', target: 'WWWWWWWWWWQQ', value: 3 },
  ],
  meta: {
    filters: {
      type: undefined,
      mode: undefined,
      scale: undefined,
      from: undefined,
      to: undefined,
    },
  },
};

const mockedLoadPlayerNetwork = loadPlayerNetwork as jest.MockedFunction<
  typeof loadPlayerNetwork
>;
const mockedRedis = redis as jest.MockedFunction<typeof redis>;

describe('GET /api/v1/network', () => {
  beforeEach(() => {
    clearPlayerNetworkCaches();
    mockedLoadPlayerNetwork.mockResolvedValue(NETWORK);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('caches canonical unfiltered results in memory', async () => {
    const first = await GET(apiRequest('/api/v1/network'));
    expect(first.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toBe(
      `public, max-age=${CACHE_TTL_SEC}, stale-while-revalidate=86400`,
    );
    // Default minConnections is 5, so the 3-raid edge is filtered out.
    expect(await first.json()).toEqual({
      nodes: ['1Ogp', '715', 'WWWWWWWWWWQQ'],
      edges: [
        { source: '1Ogp', target: '715', value: 12 },
        { source: '1Ogp', target: 'WWWWWWWWWWQQ', value: 7 },
      ],
      meta: NETWORK.meta,
    });
    expect(mockedLoadPlayerNetwork).toHaveBeenCalledTimes(1);
    expect(mockedLoadPlayerNetwork).toHaveBeenCalledWith({
      type: undefined,
      mode: undefined,
      scale: undefined,
      from: undefined,
      to: undefined,
      limit: MAX_LIMIT,
      minChallengesTogether: MIN_CONNECTIONS_FLOOR,
    });
    expect(mockedRedis).not.toHaveBeenCalled();

    const second = await GET(apiRequest('/api/v1/network'));
    expect(second.status).toBe(200);
    expect(mockedLoadPlayerNetwork).toHaveBeenCalledTimes(1);
  });

  it('serves different limit and minConnections values from the same cache entry', async () => {
    const res1 = await GET(
      apiRequest('/api/v1/network', { minConnections: '2', limit: '100' }),
    );
    expect(await res1.json()).toEqual(NETWORK);

    const res2 = await GET(
      apiRequest('/api/v1/network', { minConnections: '10', limit: '100' }),
    );
    expect(await res2.json()).toEqual({
      nodes: ['1Ogp', '715'],
      edges: [{ source: '1Ogp', target: '715', value: 12 }],
      meta: NETWORK.meta,
    });

    const res3 = await GET(
      apiRequest('/api/v1/network', { minConnections: '2', limit: '1' }),
    );
    expect(await res3.json()).toEqual({
      nodes: ['1Ogp', '715'],
      edges: [{ source: '1Ogp', target: '715', value: 12 }],
      meta: NETWORK.meta,
    });

    expect(mockedLoadPlayerNetwork).toHaveBeenCalledTimes(1);
  });

  it('preserves canonical player membership when filtering edges with unknown endpoints', async () => {
    mockedLoadPlayerNetwork.mockResolvedValue({
      nodes: ['1Ogp', '715'],
      edges: [
        { source: '1Ogp', target: 'Unknown', value: 15 },
        { source: '1Ogp', target: '715', value: 8 },
        { source: '715', target: 'Unknown', value: 3 },
      ],
      meta: NETWORK.meta,
    });

    const response = await GET(
      apiRequest('/api/v1/network', { minConnections: '5' }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      nodes: ['1Ogp', '715'],
      edges: [
        { source: '1Ogp', target: 'Unknown', value: 15 },
        { source: '1Ogp', target: '715', value: 8 },
      ],
      meta: NETWORK.meta,
    });
  });

  it.each([
    ['an oversized limit', { limit: '999999' }, 'limit'],
    [
      'a meaningless connection threshold',
      { minConnections: '0' },
      'minConnections',
    ],
  ])('rejects %s', async (_label, params, name) => {
    const response = await GET(apiRequest('/api/v1/network', params));

    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain(name);
    expect(mockedLoadPlayerNetwork).not.toHaveBeenCalled();
  });

  it('collapses equivalent scale filters onto one cache key', async () => {
    await GET(apiRequest('/api/v1/network', { scale: '5,3,5' }));
    await GET(apiRequest('/api/v1/network', { scale: '3,5' }));

    expect(mockedLoadPlayerNetwork).toHaveBeenCalledTimes(1);
    expect(mockedLoadPlayerNetwork).toHaveBeenCalledWith(
      expect.objectContaining({ scale: [3, 5] }),
    );
  });

  it('keys distinct filters separately', async () => {
    await GET(
      apiRequest('/api/v1/network', {
        type: String(ChallengeType.TOB),
        mode: String(ChallengeMode.TOB_HARD),
      }),
    );
    await GET(
      apiRequest('/api/v1/network', {
        type: String(ChallengeType.TOB),
        mode: String(ChallengeMode.TOB_REGULAR),
      }),
    );

    expect(mockedLoadPlayerNetwork).toHaveBeenCalledTimes(2);
    expect(mockedLoadPlayerNetwork).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_HARD,
      }),
    );
    expect(mockedLoadPlayerNetwork).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
      }),
    );
  });

  it('collapses sub-day precision into one cache key', async () => {
    await GET(
      apiRequest('/api/v1/network', { from: '2026-03-04T00:00:00.001Z' }),
    );
    await GET(
      apiRequest('/api/v1/network', { from: '2026-03-04T23:59:59.999Z' }),
    );

    expect(mockedLoadPlayerNetwork).toHaveBeenCalledTimes(1);
    expect(mockedLoadPlayerNetwork).toHaveBeenCalledWith(
      expect.objectContaining({ from: new Date('2026-03-04T00:00:00.000Z') }),
    );
  });

  it('isolates dated queries so they cannot evict undated cache entries', async () => {
    await GET(apiRequest('/api/v1/network'));
    expect(mockedLoadPlayerNetwork).toHaveBeenCalledTimes(1);

    // Flood more than DATED_CACHE_MAX_ENTRIES (8) distinct date ranges.
    for (let day = 1; day <= 12; day++) {
      const dd = String(day).padStart(2, '0');
      await GET(apiRequest('/api/v1/network', { from: `2026-12-${dd}` }));
    }
    expect(mockedLoadPlayerNetwork).toHaveBeenCalledTimes(13);

    // The undated main cache entry must still be warm.
    await GET(apiRequest('/api/v1/network'));
    expect(mockedLoadPlayerNetwork).toHaveBeenCalledTimes(13);
  });

  it('replaces a future time with the current date', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-03-10T12:34:56.789Z'));

    try {
      await GET(
        apiRequest('/api/v1/network', { to: '2999-01-01T00:00:00.000Z' }),
      );

      expect(mockedLoadPlayerNetwork).toHaveBeenCalledWith(
        expect.objectContaining({ to: new Date('2026-03-10T00:00:00.000Z') }),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects an inverted date range', async () => {
    const response = await GET(
      apiRequest('/api/v1/network', { from: '2026-03-04', to: '2026-03-01' }),
    );

    expect(response.status).toBe(400);
    expect(mockedLoadPlayerNetwork).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown challenge type', { type: '999' }],
    ['an unknown challenge mode', { mode: '999' }],
    ['an out-of-range team size', { scale: '9' }],
    ['an unparseable date', { from: 'garbage' }],
    ['a non-numeric limit', { limit: 'abc' }],
  ])('rejects %s without querying the database', async (_label, params) => {
    const response = await GET(apiRequest('/api/v1/network', params));

    expect(response.status).toBe(400);
    expect(mockedLoadPlayerNetwork).not.toHaveBeenCalled();
  });
});
