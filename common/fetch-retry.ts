export type DelayFn = (ms: number, signal?: AbortSignal) => Promise<void>;

export type RetryInfo = {
  /** 1-based retry number (1 for the first retry after the initial attempt). */
  attempt: number;
  /** Delay in milliseconds before the retry is issued. */
  delayMs: number;
  /** The response that triggered the retry, if the attempt received one. */
  response?: Response;
  /** The error that triggered the retry, if the attempt threw. */
  error?: unknown;
};

export type FetchRetryOptions = {
  /**
   * Number of retries after the initial request.
   * Default: 5, i.e. 6 total attempts.
   */
  maxRetries?: number;
  /**
   * Base delay for exponential backoff in milliseconds.
   * Default: 300.
   */
  baseDelayMs?: number;
  /** Optional upper cap on exponential backoff delay in milliseconds. */
  maxDelayMs?: number;
  /**
   * HTTP statuses eligible for retry.
   * Default: 429, 502, 503, 504.
   */
  retryableStatuses?: ReadonlySet<number> | readonly number[];
  /**
   * Maximum Retry-After delay to wait in milliseconds before returning early.
   * Default: 10_000.
   */
  maxRetryAfterMs?: number;
  /** Called right before sleeping for a retry. */
  onRetry?: (info: RetryInfo) => void;
  /** Override for a fetch-compatible request function. */
  fetch?: typeof globalThis.fetch;
  /** Override for the default setTimeout-based delay. */
  delay?: DelayFn;
  /** Override for a PRNG returning values in [0, 1) for delay jitter. */
  random?: () => number;
  /**
   * Override for a millisecond epoch clock (`Date.now`).
   * Used to schedule HTTP-date Retry-After headers.
   */
  now?: () => number;
};

const DEFAULT_RETRYABLE_STATUSES: ReadonlySet<number> = new Set([
  429, 502, 503, 504,
]);
const DEFAULT_MAX_RETRIES = 5;
const DEFAULT_BASE_DELAY_MS = 300;
const DEFAULT_MAX_RETRY_AFTER_MS = 10_000;

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

function isSignalAborted(signal?: AbortSignal | null): boolean {
  return signal?.aborted === true;
}

function throwIfAborted(signal?: AbortSignal | null): void {
  if (signal?.aborted !== true) {
    return;
  }
  if (typeof signal.throwIfAborted === 'function') {
    signal.throwIfAborted();
  }
  if (typeof DOMException !== 'undefined') {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  throw error;
}

function isStreamBody(body: BodyInit | null | undefined): boolean {
  if (body === null || body === undefined || typeof body !== 'object') {
    return false;
  }
  if (typeof ReadableStream !== 'undefined' && body instanceof ReadableStream) {
    return true;
  }
  return (
    'getReader' in body ||
    Symbol.asyncIterator in body ||
    ('pipe' in body && typeof body.pipe === 'function')
  );
}

async function defaultDelay(ms: number, signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal);

  const aborted = await new Promise<boolean>((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(true);
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(false);
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });

  if (aborted) {
    throwIfAborted(signal);
  }
}

async function waitForRetry(
  ms: number,
  delay: DelayFn,
  signal?: AbortSignal,
): Promise<void> {
  throwIfAborted(signal);

  if (signal === undefined) {
    await delay(ms);
    return;
  }

  let onAbort: (() => void) | null = null;
  const abortPromise = new Promise<void>((resolve) => {
    onAbort = () => {
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });

  try {
    await Promise.race([delay(ms, signal), abortPromise]);
  } finally {
    if (onAbort !== null) {
      signal.removeEventListener('abort', onAbort);
    }
  }

  throwIfAborted(signal);
}

/**
 * Parses an HTTP `Retry-After` header (delta-seconds or HTTP-date) into a
 * nonnegative delay in milliseconds.
 *
 * @param header Raw value of the `Retry-After` header.
 * @param now Current time in milliseconds since the epoch.
 * @returns The parsed delay, or `null` if absent or invalid.
 */
export function parseRetryAfterMs(
  header: string | null,
  now: number = Date.now(),
): number | null {
  if (header === null) {
    return null;
  }

  const trimmed = header.trim();
  if (trimmed.length === 0) {
    return null;
  }

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Math.ceil(Number(trimmed) * 1000);
  }

  // Reject bare signed numbers (e.g. "-5") that Date.parse accepts in V8.
  if (/^[+-]?\d/.test(trimmed)) {
    return null;
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    return Math.max(0, parsedDate - now);
  }

  return null;
}

function computeBackoffDelayMs(
  retryIndex: number,
  baseDelayMs: number,
  maxDelayMs: number | undefined,
  random: () => number,
): number {
  const raw = baseDelayMs * 2 ** retryIndex;
  const ceiling = maxDelayMs !== undefined ? Math.min(maxDelayMs, raw) : raw;
  // Equal jitter in [0.5 * ceiling, ceiling].
  return Math.round(ceiling * (0.5 + 0.5 * random()));
}

/**
 * Performs an HTTP `fetch` with exponential backoff + equal jitter retries on
 * transient failures (network errors and retryable HTTP status codes).
 *
 * Follows standard `fetch` semantics: resolves with the `Response` for any
 * HTTP status once retries stop (non-retryable status, `Retry-After` exceeding
 * `maxRetryAfterMs`, or retries exhausted), and rejects only on exhausted
 * network errors or abort.
 */
export async function fetchWithRetry(
  url: string,
  init?: RequestInit,
  options: FetchRetryOptions = {},
): Promise<Response> {
  const {
    maxRetries = DEFAULT_MAX_RETRIES,
    baseDelayMs = DEFAULT_BASE_DELAY_MS,
    maxDelayMs,
    retryableStatuses,
    maxRetryAfterMs = DEFAULT_MAX_RETRY_AFTER_MS,
    onRetry,
    fetch: fetchFn,
    delay = defaultDelay,
    random = Math.random,
    now = Date.now,
  } = options;

  if (!Number.isInteger(maxRetries) || maxRetries < 0) {
    throw new RangeError(
      `maxRetries must be a nonnegative integer, got ${maxRetries}`,
    );
  }
  if (!Number.isFinite(baseDelayMs) || baseDelayMs < 0) {
    throw new RangeError(
      `baseDelayMs must be a nonnegative finite number, got ${baseDelayMs}`,
    );
  }
  if (
    maxDelayMs !== undefined &&
    (!Number.isFinite(maxDelayMs) || maxDelayMs < 0)
  ) {
    throw new RangeError(
      `maxDelayMs must be a nonnegative finite number, got ${maxDelayMs}`,
    );
  }
  if (!Number.isFinite(maxRetryAfterMs) || maxRetryAfterMs < 0) {
    throw new RangeError(
      `maxRetryAfterMs must be a nonnegative finite number, got ${maxRetryAfterMs}`,
    );
  }
  if (maxRetries > 0 && isStreamBody(init?.body)) {
    throw new TypeError('Cannot retry a request with a streaming body');
  }

  const retryableSet: ReadonlySet<number> =
    retryableStatuses === undefined
      ? DEFAULT_RETRYABLE_STATUSES
      : retryableStatuses instanceof Set
        ? retryableStatuses
        : new Set(retryableStatuses);

  const signal = init?.signal ?? undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    throwIfAborted(signal);

    let response: Response;
    try {
      response =
        fetchFn !== undefined
          ? await (init !== undefined ? fetchFn(url, init) : fetchFn(url))
          : await (init !== undefined
              ? globalThis.fetch(url, init)
              : globalThis.fetch(url));
    } catch (error) {
      if (isSignalAborted(signal)) {
        throwIfAborted(signal);
      }
      if (isAbortError(error)) {
        throw error;
      }

      if (attempt >= maxRetries) {
        throw error;
      }

      const delayMs = computeBackoffDelayMs(
        attempt,
        baseDelayMs,
        maxDelayMs,
        random,
      );
      onRetry?.({ attempt: attempt + 1, delayMs, error });
      await waitForRetry(delayMs, delay, signal);
      continue;
    }

    if (response.ok || !retryableSet.has(response.status)) {
      return response;
    }

    const retryAfterMs = parseRetryAfterMs(
      response.headers?.get('Retry-After') ?? null,
      now(),
    );

    if (retryAfterMs !== null && retryAfterMs > maxRetryAfterMs) {
      return response;
    }

    if (attempt >= maxRetries) {
      return response;
    }

    try {
      await response.body?.cancel();
    } catch {
      // Best-effort cleanup of discarded retry response body.
    }

    throwIfAborted(signal);

    const backoffMs = computeBackoffDelayMs(
      attempt,
      baseDelayMs,
      maxDelayMs,
      random,
    );
    const delayMs = Math.max(retryAfterMs ?? 0, backoffMs);
    onRetry?.({ attempt: attempt + 1, delayMs, response });
    await waitForRetry(delayMs, delay, signal);
  }

  throw new Error('Request failed after retries');
}
