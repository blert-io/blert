import redis from '@/actions/redis';
import logger from '@/utils/log';
import { recordCacheResult } from '@/utils/metrics';

const KEY_PREFIX = 'web:cache:';
const DEFAULT_TTL_SEC = 3600;

type CachedRawOptions<T> = {
  /**
   * Static name for this cached function. Used as a metric label and as the
   * cache key prefix.
   */
  name: string;
  /** TTL in seconds for cached values. Defaults to 3600. */
  ttlSec?: number;
  /**
   * Transforms the raw cached JSON string before returning. If the transform
   * throws, the cache entry is treated as a miss.
   */
  parse?: (raw: string) => T;
};

type CachedOptions = Omit<CachedRawOptions<unknown>, 'parse'>;

export type Cache<Args extends unknown[], R> = {
  /** Returns a value with caching. */
  get: (...args: Args) => Promise<R>;
  /**
   * Deletes the cached value for the given arguments.
   * Errors are captured and logged.
   */
  invalidate: (...args: Args) => Promise<void>;
};

export type MemoryCache<Args extends unknown[], R> = Cache<Args, R> & {
  /** Removes all cached entries from memory. */
  clear: () => void;
};

type MemoryCacheBaseOptions = {
  /** Static name for this cached function. Used as a metric label. */
  name: string;
  /** TTL in seconds for cached values. Defaults to 3600. */
  ttlSec?: number;
  /** Maximum number of entries retained in the LRU cache. */
  maxEntries: number;
};

export type MemoryCacheOptions<T> = MemoryCacheBaseOptions &
  (
    | {
        maxBytes?: undefined;
        sizeOf?: undefined;
      }
    | {
        /** Maximum total size (in bytes) retained in the LRU cache. */
        maxBytes: number;
        /** Computes the byte size of a cached value for `maxBytes` eviction. */
        sizeOf: (value: T) => number;
      }
  );

/**
 * Creates a cache over an async function. Reads return raw JSON strings.
 *
 * The `keyFn` callback returns a dynamic suffix that is appended to the
 * static `name` to form the full cache key. Results are stored as JSON
 * strings with a configurable TTL. If a `parse` function is provided it is
 * applied to cache hits; if it throws, the entry is treated as a miss.
 *
 * On cache errors the underlying function is called directly so the request
 * is never blocked by a cache failure.
 */
export function createRawCache<Args extends unknown[], T, R>(
  options: Required<Pick<CachedRawOptions<R>, 'parse'>> &
    Omit<CachedRawOptions<R>, 'parse'>,
  keyFn: (...args: Args) => string,
  fn: (...args: Args) => Promise<T>,
): Cache<Args, R>;

export function createRawCache<Args extends unknown[], T>(
  options: CachedOptions,
  keyFn: (...args: Args) => string,
  fn: (...args: Args) => Promise<T>,
): Cache<Args, string>;

export function createRawCache<Args extends unknown[], T, R>(
  options: CachedRawOptions<R>,
  keyFn: (...args: Args) => string,
  fn: (...args: Args) => Promise<T>,
): Cache<Args, R | string> {
  const { name, ttlSec = DEFAULT_TTL_SEC, parse } = options;
  const keyPrefix = KEY_PREFIX + name + ':';

  const get = async (...args: Args): Promise<R | string> => {
    const key = keyPrefix + keyFn(...args);
    let client: Awaited<ReturnType<typeof redis>> | null = null;
    let cacheResult: 'miss' | 'error' = 'miss';
    let shouldWrite = true;

    try {
      client = await redis();
      const hit = await client.get(key);
      if (hit !== null) {
        try {
          const value = parse !== undefined ? parse(hit) : hit;
          recordCacheResult(name, 'hit');
          return value;
        } catch (error) {
          cacheResult = 'error';
          logger.error('cache_parse_error', {
            key,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    } catch (error) {
      cacheResult = 'error';
      shouldWrite = false;
      logger.error('cache_read_error', {
        key,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    recordCacheResult(name, cacheResult);
    const result = await fn(...args);
    const json = JSON.stringify(result);

    if (shouldWrite) {
      try {
        const writeClient = client ?? (await redis());
        await writeClient.set(key, json, { EX: ttlSec });
      } catch (error) {
        logger.error('cache_write_error', {
          key,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return parse !== undefined ? parse(json) : json;
  };

  const invalidate = async (...args: Args): Promise<void> => {
    const key = keyPrefix + keyFn(...args);
    try {
      const client = await redis();
      await client.del(key);
    } catch (error) {
      logger.error('cache_invalidate_error', {
        key,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  return { get, invalidate };
}

/**
 * Like {@link createRawCache}, but deserializes the cached JSON on reads.
 */
export function createCache<Args extends unknown[], T>(
  options: CachedOptions,
  keyFn: (...args: Args) => string,
  fn: (...args: Args) => Promise<T>,
): Cache<Args, T> {
  return createRawCache({ ...options, parse: JSON.parse }, keyFn, fn);
}

type MemoryCacheEntry<T> = {
  value: T;
  expiresAt: number;
  bytes: number;
};

/**
 * Creates a process-local, TTL-bounded LRU cache over an async function.
 *
 * Unlike {@link createCache}, entries live in memory rather than Redis, so
 * high-cardinality or large payloads cannot exhaust shared Redis memory.
 * Concurrent misses for the same key are coalesced onto a single in-flight
 * invocation.
 *
 * Cached values are returned by reference; callers must not mutate them.
 */
export function createMemoryCache<Args extends unknown[], T>(
  options: MemoryCacheOptions<T>,
  keyFn: (...args: Args) => string,
  fn: (...args: Args) => Promise<T>,
): MemoryCache<Args, T> {
  const {
    name,
    ttlSec = DEFAULT_TTL_SEC,
    maxEntries,
    maxBytes,
    sizeOf,
  } = options;

  if (ttlSec <= 0) {
    throw new RangeError('ttlSec must be positive');
  }
  if (maxEntries <= 0) {
    throw new RangeError('maxEntries must be positive');
  }
  if (maxBytes !== undefined && maxBytes <= 0) {
    throw new RangeError('maxBytes must be positive');
  }

  const ttlMs = ttlSec * 1000;
  const entries = new Map<string, MemoryCacheEntry<T>>();
  const inFlight = new Map<string, Promise<T>>();
  let totalBytes = 0;

  const deleteEntry = (key: string) => {
    const existing = entries.get(key);
    if (existing !== undefined) {
      totalBytes -= existing.bytes;
      entries.delete(key);
    }
  };

  const pruneExpired = (now: number) => {
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= now) {
        totalBytes -= entry.bytes;
        entries.delete(key);
      }
    }
  };

  const store = (key: string, value: T, now: number) => {
    const bytes = sizeOf !== undefined ? Math.max(0, sizeOf(value)) : 0;
    if (maxBytes !== undefined && bytes > maxBytes) {
      return;
    }

    deleteEntry(key);

    const needsEviction = () =>
      entries.size >= maxEntries ||
      (maxBytes !== undefined && totalBytes + bytes > maxBytes);

    if (needsEviction()) {
      pruneExpired(now);
    }

    while (needsEviction() && entries.size > 0) {
      const oldestKey = entries.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      deleteEntry(oldestKey);
    }

    entries.set(key, { value, expiresAt: now + ttlMs, bytes });
    totalBytes += bytes;
  };

  const get = async (...args: Args): Promise<T> => {
    const key = keyFn(...args);
    const now = Date.now();
    const cached = entries.get(key);

    if (cached !== undefined) {
      if (cached.expiresAt > now) {
        // Refresh LRU recency by moving the entry to the end of the Map.
        entries.delete(key);
        entries.set(key, cached);
        recordCacheResult(name, 'hit');
        return cached.value;
      }
      deleteEntry(key);
    }

    const pending = inFlight.get(key);
    if (pending !== undefined) {
      recordCacheResult(name, 'hit');
      return pending;
    }

    recordCacheResult(name, 'miss');

    const promise = fn(...args).then((value) => {
      if (inFlight.get(key) === promise) {
        store(key, value, Date.now());
      }
      return value;
    });

    inFlight.set(key, promise);

    try {
      return await promise;
    } finally {
      if (inFlight.get(key) === promise) {
        inFlight.delete(key);
      }
    }
  };

  const invalidate = (...args: Args): Promise<void> => {
    const key = keyFn(...args);
    deleteEntry(key);
    inFlight.delete(key);
    return Promise.resolve();
  };

  const clear = () => {
    entries.clear();
    inFlight.clear();
    totalBytes = 0;
  };

  return { get, invalidate, clear };
}
