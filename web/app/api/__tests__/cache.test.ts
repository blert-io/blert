import { RedisClientType } from 'redis';

import redis from '@/actions/redis';
import { createCache, createMemoryCache, createRawCache } from '@/api/cache';
import { recordCacheResult } from '@/utils/metrics';

jest.mock('@/actions/redis');
jest.mock('@/utils/metrics');

type MockRedisClient = {
  get: jest.Mock;
  set: jest.Mock;
  del: jest.Mock;
};

const mockedRedis = redis as jest.MockedFunction<typeof redis>;
const mockedRecordCacheResult = recordCacheResult as jest.MockedFunction<
  typeof recordCacheResult
>;

function createMockClient(): MockRedisClient {
  return {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  };
}

const OPTIONS = { name: 'test' };

describe('createRawCache', () => {
  let mockClient: MockRedisClient;

  beforeEach(() => {
    mockClient = createMockClient();
    mockedRedis.mockResolvedValue(mockClient as unknown as RedisClientType);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('returns a JSON string on a cache miss and stores it', async () => {
    mockClient.get.mockResolvedValue(null);
    mockClient.set.mockResolvedValue('OK');

    const fn = jest.fn().mockResolvedValue({ count: 42 });
    const cache = createRawCache(OPTIONS, (x: string) => x, fn);

    const result = await cache.get('abc');

    expect(result).toBe(JSON.stringify({ count: 42 }));
    expect(fn).toHaveBeenCalledWith('abc');
    expect(mockClient.get).toHaveBeenCalledWith('web:cache:test:abc');
    expect(mockClient.set).toHaveBeenCalledWith(
      'web:cache:test:abc',
      JSON.stringify({ count: 42 }),
      { EX: 3600 },
    );
    expect(mockedRecordCacheResult).toHaveBeenCalledWith('test', 'miss');
  });

  it('returns the raw cached string on a hit without calling the function', async () => {
    mockClient.get.mockResolvedValue('{"count":99}');

    const fn = jest.fn().mockResolvedValue({ count: 0 });
    const cache = createRawCache(OPTIONS, (x: string) => x, fn);

    const result = await cache.get('abc');

    expect(result).toBe('{"count":99}');
    expect(fn).not.toHaveBeenCalled();
    expect(mockClient.set).not.toHaveBeenCalled();
    expect(mockedRecordCacheResult).toHaveBeenCalledWith('test', 'hit');
  });

  it('applies the transform on a cache hit', async () => {
    mockClient.get.mockResolvedValue('{"count":99}');

    const fn = jest.fn().mockResolvedValue({ count: 0 });
    const transform = jest.fn(JSON.parse);
    const cache = createRawCache(
      { ...OPTIONS, parse: transform },
      (x: string) => x,
      fn,
    );

    const result = await cache.get('abc');

    expect(result).toEqual({ count: 99 });
    expect(transform).toHaveBeenCalledWith('{"count":99}');
    expect(fn).not.toHaveBeenCalled();
  });

  it('treats a failed transform as an error and rewrites the cache', async () => {
    mockClient.get.mockResolvedValue('not-valid-json');
    mockClient.set.mockResolvedValue('OK');

    const fn = jest.fn().mockResolvedValue({ count: 7 });
    const cache = createRawCache(
      { ...OPTIONS, parse: JSON.parse },
      (x: string) => x,
      fn,
    );

    const result = await cache.get('abc');

    expect(result).toEqual({ count: 7 });
    expect(fn).toHaveBeenCalledWith('abc');
    expect(mockClient.set).toHaveBeenCalledWith(
      'web:cache:test:abc',
      JSON.stringify({ count: 7 }),
      { EX: 3600 },
    );
    expect(mockedRecordCacheResult.mock.calls).toEqual([['test', 'error']]);
  });

  it('uses a custom TTL', async () => {
    mockClient.get.mockResolvedValue(null);
    mockClient.set.mockResolvedValue('OK');

    const fn = jest.fn().mockResolvedValue('val');
    const cache = createRawCache(
      { name: 'test', ttlSec: 120 },
      (x: string) => x,
      fn,
    );

    await cache.get('abc');

    expect(mockClient.set).toHaveBeenCalledWith(
      'web:cache:test:abc',
      JSON.stringify('val'),
      { EX: 120 },
    );
  });

  it('falls through to the function when Redis get fails', async () => {
    mockClient.get.mockRejectedValue(new Error('redis down'));
    mockClient.set.mockResolvedValue('OK');

    const fn = jest.fn().mockResolvedValue(7);
    const cache = createRawCache(OPTIONS, (x: string) => x, fn);

    const result = await cache.get('abc');

    expect(result).toBe(JSON.stringify(7));
    expect(fn).toHaveBeenCalledWith('abc');
    expect(mockedRedis).toHaveBeenCalledTimes(1);
    expect(mockClient.set).not.toHaveBeenCalled();
    expect(mockedRecordCacheResult.mock.calls).toEqual([['test', 'error']]);
  });

  it('still returns the result when Redis set fails', async () => {
    mockClient.get.mockResolvedValue(null);
    mockClient.set.mockRejectedValue(new Error('redis down'));

    const fn = jest.fn().mockResolvedValue(7);
    const cache = createRawCache(OPTIONS, (x: string) => x, fn);

    const result = await cache.get('abc');

    expect(result).toBe(JSON.stringify(7));
    expect(mockedRecordCacheResult).toHaveBeenCalledWith('test', 'miss');
  });

  it('passes all arguments to both the key function and the underlying function', async () => {
    mockClient.get.mockResolvedValue(null);
    mockClient.set.mockResolvedValue('OK');

    const fn = jest.fn().mockResolvedValue('ok');
    const keyFn = jest.fn().mockReturnValue('multi-arg-key');
    const cache = createRawCache(OPTIONS, keyFn, fn);

    await cache.get('a', 2, true);

    expect(keyFn).toHaveBeenCalledWith('a', 2, true);
    expect(fn).toHaveBeenCalledWith('a', 2, true);
  });

  it('deletes the key for the given arguments on invalidate', async () => {
    mockClient.del.mockResolvedValue(1);

    const fn = jest.fn();
    const cache = createRawCache(OPTIONS, (x: string) => x, fn);

    await cache.invalidate('abc');

    expect(mockClient.del).toHaveBeenCalledWith('web:cache:test:abc');
    expect(fn).not.toHaveBeenCalled();
  });

  it('does not throw when Redis del fails', async () => {
    mockClient.del.mockRejectedValue(new Error('redis down'));

    const cache = createRawCache(OPTIONS, (x: string) => x, jest.fn());

    await expect(cache.invalidate('abc')).resolves.toBeUndefined();
  });
});

describe('createCache', () => {
  let mockClient: MockRedisClient;

  beforeEach(() => {
    mockClient = createMockClient();
    mockedRedis.mockResolvedValue(mockClient as unknown as RedisClientType);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('deserializes the cached JSON on a hit', async () => {
    mockClient.get.mockResolvedValue(JSON.stringify({ count: 99 }));

    const fn = jest.fn().mockResolvedValue({ count: 0 });
    const cache = createCache(OPTIONS, (x: string) => x, fn);

    const result = await cache.get('abc');

    expect(result).toEqual({ count: 99 });
    expect(fn).not.toHaveBeenCalled();
  });

  it('falls through on corrupt cached data', async () => {
    mockClient.get.mockResolvedValue('not-valid-json');
    mockClient.set.mockResolvedValue('OK');

    const fn = jest.fn().mockResolvedValue({ count: 7 });
    const cache = createCache(OPTIONS, (x: string) => x, fn);

    const result = await cache.get('abc');

    expect(result).toEqual({ count: 7 });
    expect(fn).toHaveBeenCalledWith('abc');
  });

  it('returns the parsed value on a cache miss', async () => {
    mockClient.get.mockResolvedValue(null);
    mockClient.set.mockResolvedValue('OK');

    const fn = jest.fn().mockResolvedValue(42);
    const cache = createCache(OPTIONS, (x: string) => x, fn);

    const result = await cache.get('abc');

    expect(result).toBe(42);
    expect(fn).toHaveBeenCalledWith('abc');
  });
});

describe('createMemoryCache', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('caches values in memory without touching Redis', async () => {
    const fn = jest.fn().mockResolvedValue({ count: 42 });
    const cache = createMemoryCache(
      { name: 'mem-test', maxEntries: 10 },
      (x: string) => x,
      fn,
    );

    const first = await cache.get('abc');
    const second = await cache.get('abc');

    expect(first).toEqual({ count: 42 });
    expect(second).toBe(first);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(mockedRedis).not.toHaveBeenCalled();
    expect(mockedRecordCacheResult.mock.calls).toEqual([
      ['mem-test', 'miss'],
      ['mem-test', 'hit'],
    ]);
  });

  it('expires entries after ttlSec', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-13T00:00:00Z'));

    const fn = jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const cache = createMemoryCache(
      { name: 'mem-test', ttlSec: 60, maxEntries: 10 },
      (x: string) => x,
      fn,
    );

    expect(await cache.get('k')).toBe(1);

    jest.advanceTimersByTime(59_000);
    expect(await cache.get('k')).toBe(1);
    expect(fn).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(1_000);
    expect(await cache.get('k')).toBe(2);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('evicts the least recently used entry when maxEntries is exceeded', async () => {
    const fn = jest.fn((k: string) => Promise.resolve(`val:${k}`));
    const cache = createMemoryCache(
      { name: 'mem-test', maxEntries: 2 },
      (k: string) => k,
      fn,
    );

    await cache.get('a');
    await cache.get('b');
    // Touch a so b becomes least-recently-used.
    await cache.get('a');
    await cache.get('c');

    expect(fn).toHaveBeenCalledTimes(3);

    // a and c should still be cached; b should have been evicted.
    await cache.get('a');
    await cache.get('c');
    expect(fn).toHaveBeenCalledTimes(3);

    await cache.get('b');
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it('evicts oldest entries to stay within maxBytes and skips oversized values', async () => {
    const values: Record<string, string> = {
      a: 'x'.repeat(60),
      b: 'x'.repeat(60),
      huge: 'x'.repeat(150),
    };
    const fn = jest.fn((k: string) => Promise.resolve(values[k]));
    const cache = createMemoryCache(
      {
        name: 'mem-test',
        maxEntries: 10,
        maxBytes: 100,
        sizeOf: (v: string) => v.length,
      },
      (k: string) => k,
      fn,
    );

    await cache.get('a');
    // b exceeds 100 bytes together with a, so a is evicted.
    await cache.get('b');
    expect(fn).toHaveBeenCalledTimes(2);

    // huge exceeds maxBytes alone; it is returned uncached without evicting b.
    expect(await cache.get('huge')).toBe(values.huge);
    expect(fn).toHaveBeenCalledTimes(3);

    // b should still be cached, while a and huge miss.
    await cache.get('b');
    expect(fn).toHaveBeenCalledTimes(3);

    await cache.get('a');
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it('bounds zero-size entries via maxEntries when maxBytes is set', async () => {
    const fn = jest.fn(() => Promise.resolve(''));
    const cache = createMemoryCache(
      {
        name: 'mem-test',
        maxEntries: 2,
        maxBytes: 100,
        sizeOf: (v: string) => v.length,
      },
      (k: string) => k,
      fn,
    );

    await cache.get('a');
    await cache.get('b');
    await cache.get('c');
    expect(fn).toHaveBeenCalledTimes(3);

    // a should have been evicted despite taking 0 bytes.
    await cache.get('a');
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it('prunes expired entries before evicting live entries', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-13T00:00:00Z'));

    const fn = jest.fn((k: string) => Promise.resolve(k));
    const cache = createMemoryCache(
      { name: 'mem-test', ttlSec: 60, maxEntries: 2 },
      (k: string) => k,
      fn,
    );

    await cache.get('a');
    jest.advanceTimersByTime(30_000);
    await cache.get('b');
    // Touch a so a is most recent, then advance so a expires while b is live.
    await cache.get('a');
    jest.advanceTimersByTime(30_000);

    // a is now expired, b is still live. Inserting c should prune expired a
    // rather than evicting live b.
    await cache.get('c');
    expect(fn).toHaveBeenCalledTimes(3);

    await cache.get('b');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('coalesces concurrent misses for the same key and retries after errors', async () => {
    let resolveFirst!: (v: number) => void;
    const fn = jest
      .fn<Promise<number>, [string]>()
      .mockImplementationOnce(
        () =>
          new Promise<number>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(99);

    const cache = createMemoryCache(
      { name: 'mem-test', maxEntries: 10 },
      (k: string) => k,
      fn,
    );

    const p1 = cache.get('same');
    const p2 = cache.get('same');
    resolveFirst(7);

    expect(await Promise.all([p1, p2])).toEqual([7, 7]);
    expect(fn).toHaveBeenCalledTimes(1);

    await expect(cache.get('fail')).rejects.toThrow('boom');
    expect(await cache.get('fail')).toBe(99);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('invalidates cached entries and prevents stale in-flight writes', async () => {
    let resolveSlow!: (v: number) => void;
    const fn = jest
      .fn<Promise<number>, [string]>()
      .mockImplementationOnce(
        () =>
          new Promise<number>((resolve) => {
            resolveSlow = resolve;
          }),
      )
      .mockResolvedValueOnce(2);

    const cache = createMemoryCache(
      { name: 'mem-test', maxEntries: 10 },
      (k: string) => k,
      fn,
    );

    const pending = cache.get('k');
    await cache.invalidate('k');
    resolveSlow(1);
    expect(await pending).toBe(1);

    // Because invalidate ran while the first call was in flight, the stale
    // value must not have been cached.
    expect(await cache.get('k')).toBe(2);
    expect(fn).toHaveBeenCalledTimes(2);

    cache.clear();
    fn.mockResolvedValueOnce(3);
    expect(await cache.get('k')).toBe(3);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('rejects non-positive limits and TTLs', () => {
    const fn = jest.fn().mockResolvedValue(1);
    expect(() =>
      createMemoryCache({ name: 'bad', maxEntries: 0 }, (k: string) => k, fn),
    ).toThrow(RangeError);
    expect(() =>
      createMemoryCache(
        { name: 'bad', maxEntries: 5, maxBytes: -1, sizeOf: () => 1 },
        (k: string) => k,
        fn,
      ),
    ).toThrow(RangeError);
    expect(() =>
      createMemoryCache(
        { name: 'bad', maxEntries: 5, ttlSec: 0 },
        (k: string) => k,
        fn,
      ),
    ).toThrow(RangeError);
  });
});
