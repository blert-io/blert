import { Readable } from 'node:stream';
import { describe, expect, it, jest } from '@jest/globals';

import {
  DelayFn,
  fetchWithRetry,
  isAbortError,
  parseRetryAfterMs,
} from '../fetch-retry';

function makeResponse(
  status: number,
  body = '',
  headers: Record<string, string> = {},
): Response {
  return new Response(body, { status, headers });
}

describe('parseRetryAfterMs', () => {
  it('parses integer seconds', () => {
    expect(parseRetryAfterMs('3')).toBe(3000);
    expect(parseRetryAfterMs(' 10 ')).toBe(10_000);
    expect(parseRetryAfterMs('0')).toBe(0);
  });

  it('parses HTTP dates relative to now', () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const header = new Date(now + 4000).toUTCString();
    expect(parseRetryAfterMs(header, now)).toBe(4000);

    const pastHeader = new Date(now - 2000).toUTCString();
    expect(parseRetryAfterMs(pastHeader, now)).toBe(0);
  });

  it('returns null for missing or invalid headers', () => {
    expect(parseRetryAfterMs(null)).toBeNull();
    expect(parseRetryAfterMs('')).toBeNull();
    expect(parseRetryAfterMs('not-a-delay')).toBeNull();
    expect(parseRetryAfterMs('-5')).toBeNull();
  });
});

describe('fetchWithRetry', () => {
  it('succeeds on the first try without calling delay', async () => {
    const okResponse = makeResponse(200, '[{"tick":1}]', {
      'Content-Type': 'application/json',
    });
    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(okResponse);
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);

    const res = await fetchWithRetry(
      '/api/v1/raids/tob/abc/events?stage=10',
      undefined,
      {
        fetch: mockFetch,
        delay: mockDelay,
        random: () => 1,
      },
    );

    expect(res).toBe(okResponse);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockDelay).not.toHaveBeenCalled();
  });

  it('retries and succeeds after 429 with exponential backoff and jitter', async () => {
    const okResponse = makeResponse(200, '[{"tick":1}]', {
      'Content-Type': 'application/json',
    });
    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        makeResponse(429, '<html><body>429 Too Many Requests</body></html>', {
          'Content-Type': 'text/html',
        }),
      )
      .mockResolvedValueOnce(
        makeResponse(429, '<html><body>429 Too Many Requests</body></html>', {
          'Content-Type': 'text/html',
        }),
      )
      .mockResolvedValueOnce(okResponse);
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);
    const randomValues = [0.5, 1];
    let randomIdx = 0;

    const res = await fetchWithRetry(
      '/api/v1/raids/tob/abc/events?stage=10',
      undefined,
      {
        fetch: mockFetch,
        delay: mockDelay,
        random: () => randomValues[randomIdx++],
      },
    );

    expect(res).toBe(okResponse);
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockDelay).toHaveBeenCalledTimes(2);
    // Attempt 0: ceiling 300ms * (0.5 + 0.5 * 0.5) = 225ms
    // Attempt 1: ceiling 600ms * (0.5 + 0.5 * 1) = 600ms
    expect(mockDelay).toHaveBeenNthCalledWith(1, 225);
    expect(mockDelay).toHaveBeenNthCalledWith(2, 600);
  });

  it('honors a short Retry-After header up to 10s', async () => {
    const okResponse = makeResponse(200, '[]', {
      'Content-Type': 'application/json',
    });
    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        makeResponse(429, JSON.stringify({ error: 'rate_limit_exceeded' }), {
          'Content-Type': 'application/json',
          'Retry-After': '4',
        }),
      )
      .mockResolvedValueOnce(
        makeResponse(429, JSON.stringify({ error: 'rate_limit_exceeded' }), {
          'Content-Type': 'application/json',
          'Retry-After': '10',
        }),
      )
      .mockResolvedValueOnce(okResponse);
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);

    const res = await fetchWithRetry(
      '/api/v1/raids/tob/abc/events?stage=10',
      undefined,
      {
        fetch: mockFetch,
        delay: mockDelay,
        random: () => 0.5,
      },
    );

    expect(res).toBe(okResponse);
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockDelay).toHaveBeenNthCalledWith(1, 4000);
    expect(mockDelay).toHaveBeenNthCalledWith(2, 10_000);
  });

  it('backs off even when Retry-After is 0', async () => {
    const okResponse = makeResponse(200, '[]');
    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        makeResponse(429, '<html>429</html>', { 'Retry-After': '0' }),
      )
      .mockResolvedValueOnce(
        makeResponse(429, '<html>429</html>', { 'Retry-After': '0' }),
      )
      .mockResolvedValueOnce(okResponse);
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);

    const res = await fetchWithRetry(
      '/api/v1/raids/tob/abc/events?stage=10',
      undefined,
      {
        fetch: mockFetch,
        delay: mockDelay,
        random: () => 1,
      },
    );

    expect(res).toBe(okResponse);
    expect(mockDelay).toHaveBeenNthCalledWith(1, 300);
    expect(mockDelay).toHaveBeenNthCalledWith(2, 600);
  });

  it('stops immediately and returns the 429 response when Retry-After exceeds 10s', async () => {
    const rateLimitedResponse = makeResponse(
      429,
      JSON.stringify({
        error: 'rate_limit_exceeded',
        message: 'Too many requests, please try again later.',
      }),
      {
        'Content-Type': 'application/json',
        'Retry-After': '45',
      },
    );
    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(rateLimitedResponse);
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);

    const res = await fetchWithRetry(
      '/api/v1/raids/tob/abc/events?stage=10',
      undefined,
      {
        fetch: mockFetch,
        delay: mockDelay,
      },
    );

    expect(res).toBe(rateLimitedResponse);
    expect(res.status).toBe(429);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockDelay).not.toHaveBeenCalled();
  });

  it('returns immediately with no retry on 404 or 500', async () => {
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);

    for (const status of [404, 500]) {
      const response = makeResponse(status);
      const mockFetch = jest
        .fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(response);

      const res = await fetchWithRetry(
        '/api/v1/raids/tob/abc/events?stage=10',
        undefined,
        {
          fetch: mockFetch,
          delay: mockDelay,
        },
      );

      expect(res).toBe(response);
      expect(res.status).toBe(status);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockDelay).not.toHaveBeenCalled();
    }
  });

  it('exhausts after 5 retries on repeated 429s and returns the last response', async () => {
    const responses = Array.from({ length: 6 }, () =>
      makeResponse(429, '<html>429</html>'),
    );
    const mockFetch = jest.fn<typeof globalThis.fetch>();
    for (const r of responses) {
      mockFetch.mockResolvedValueOnce(r);
    }
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);

    const res = await fetchWithRetry(
      '/api/v1/raids/tob/abc/events?stage=10',
      undefined,
      {
        fetch: mockFetch,
        delay: mockDelay,
        random: () => 1,
      },
    );

    expect(res).toBe(responses[5]);
    expect(res.status).toBe(429);
    // 1 initial attempt + 5 retries = 6 total calls, 5 waits.
    expect(mockFetch).toHaveBeenCalledTimes(6);
    expect(mockDelay).toHaveBeenCalledTimes(5);
    expect(
      mockDelay.mock.calls.map((c: [number, AbortSignal?]) => c[0]),
    ).toEqual([300, 600, 1200, 2400, 4800]);
  });

  it('retries on 502, 503, 504, and network errors, returning the last response when exhausted', async () => {
    const final502 = makeResponse(502);
    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(makeResponse(502))
      .mockResolvedValueOnce(makeResponse(503))
      .mockResolvedValueOnce(makeResponse(504))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(makeResponse(503))
      .mockResolvedValueOnce(final502);
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);

    const res = await fetchWithRetry(
      '/api/v1/raids/tob/abc/events?stage=10',
      undefined,
      {
        fetch: mockFetch,
        delay: mockDelay,
        random: () => 0,
      },
    );

    expect(res).toBe(final502);
    expect(res.status).toBe(502);
    expect(mockFetch).toHaveBeenCalledTimes(6);
    expect(mockDelay).toHaveBeenCalledTimes(5);
    expect(
      mockDelay.mock.calls.map((c: [number, AbortSignal?]) => c[0]),
    ).toEqual([150, 300, 600, 1200, 2400]);
  });

  it('rethrows the last network error when exhausted on network failures', async () => {
    const networkErr = new Error('ECONNREFUSED');
    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockRejectedValue(networkErr);
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);

    await expect(
      fetchWithRetry(
        '/challenges/new',
        { method: 'POST' },
        {
          maxRetries: 2,
          fetch: mockFetch,
          delay: mockDelay,
          random: () => 1,
        },
      ),
    ).rejects.toBe(networkErr);

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockDelay).toHaveBeenCalledTimes(2);
  });

  it('caps backoff at maxDelayMs and respects custom retryableStatuses', async () => {
    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(makeResponse(503))
      .mockResolvedValueOnce(makeResponse(503))
      .mockResolvedValueOnce(makeResponse(503))
      .mockResolvedValueOnce(makeResponse(503))
      .mockResolvedValueOnce(makeResponse(504));
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);

    const res = await fetchWithRetry('/challenges/new', undefined, {
      maxRetries: 7,
      baseDelayMs: 250,
      maxDelayMs: 1000,
      retryableStatuses: [502, 503],
      fetch: mockFetch,
      delay: mockDelay,
      random: () => 1,
    });

    expect(res.status).toBe(504);
    expect(mockFetch).toHaveBeenCalledTimes(5);
    expect(
      mockDelay.mock.calls.map((c: [number, AbortSignal?]) => c[0]),
    ).toEqual([250, 500, 1000, 1000]);
  });

  it('cancels discarded retry response bodies but leaves the returned response body intact', async () => {
    const cancel1 = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const cancel2 = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const cancelFinal = jest
      .fn<() => Promise<void>>()
      .mockResolvedValue(undefined);

    const r1 = {
      ok: false,
      status: 503,
      headers: new Headers(),
      body: { cancel: cancel1 },
    } as unknown as Response;
    const r2 = {
      ok: false,
      status: 502,
      headers: new Headers(),
      body: { cancel: cancel2 },
    } as unknown as Response;
    const rFinal = {
      ok: false,
      status: 503,
      headers: new Headers(),
      body: { cancel: cancelFinal },
    } as unknown as Response;

    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(r1)
      .mockResolvedValueOnce(r2)
      .mockResolvedValueOnce(rFinal);
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);

    const res = await fetchWithRetry('/api/test', undefined, {
      maxRetries: 2,
      fetch: mockFetch,
      delay: mockDelay,
      random: () => 1,
    });

    expect(res).toBe(rFinal);
    expect(cancel1).toHaveBeenCalledTimes(1);
    expect(cancel2).toHaveBeenCalledTimes(1);
    expect(cancelFinal).not.toHaveBeenCalled();
  });

  it('invokes injected fetch without binding options as this', async () => {
    let called = false;
    const okResponse = makeResponse(200, '[]');
    const customFetch = function (this: unknown): Promise<Response> {
      called = true;
      expect(this).toBeUndefined();
      return Promise.resolve(okResponse);
    };

    const res = await fetchWithRetry('/api/test', undefined, {
      fetch: customFetch,
    });

    expect(called).toBe(true);
    expect(res).toBe(okResponse);
  });

  it('invokes onRetry with 1-based attempt, delayMs, and response or error', async () => {
    const netErr = new Error('socket hang up');
    const r503 = makeResponse(503);
    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(netErr)
      .mockResolvedValueOnce(r503)
      .mockResolvedValueOnce(makeResponse(200));
    const mockDelay = jest.fn<DelayFn>().mockResolvedValue(undefined);
    const onRetry = jest.fn();

    await fetchWithRetry('/api/test', undefined, {
      fetch: mockFetch,
      delay: mockDelay,
      random: () => 1,
      onRetry,
    });

    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenNthCalledWith(1, {
      attempt: 1,
      delayMs: 300,
      error: netErr,
    });
    expect(onRetry).toHaveBeenNthCalledWith(2, {
      attempt: 2,
      delayMs: 600,
      response: r503,
    });
  });

  it('aborts during a retry wait without issuing another request', async () => {
    const controller = new AbortController();
    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(makeResponse(429, '<html>429</html>'));

    let waitStarted: (() => void) | null = null;
    const waitStartedPromise = new Promise<void>((resolve) => {
      waitStarted = resolve;
    });

    const mockDelay = jest.fn<DelayFn>(() => {
      if (waitStarted !== null) {
        waitStarted();
      }
      return new Promise<void>(() => {
        // Never resolves on its own; must be cancelled by abort.
      });
    });

    const fetchPromise = fetchWithRetry(
      '/api/v1/raids/tob/abc/events?stage=10',
      { signal: controller.signal },
      {
        fetch: mockFetch,
        delay: mockDelay,
        random: () => 0.5,
      },
    );

    await waitStartedPromise;
    controller.abort();

    let caught: unknown = null;
    try {
      await fetchPromise;
    } catch (err) {
      caught = err;
    }

    expect(isAbortError(caught)).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockDelay).toHaveBeenCalledTimes(1);
  });

  it('preserves custom signal.reason on abort before start, during fetch, and during wait', async () => {
    const customReason = new Error('user navigated away');

    // Before start.
    const preController = new AbortController();
    preController.abort(customReason);
    const mockFetch = jest.fn<typeof globalThis.fetch>();
    await expect(
      fetchWithRetry(
        '/api/test',
        { signal: preController.signal },
        { fetch: mockFetch },
      ),
    ).rejects.toBe(customReason);
    expect(mockFetch).not.toHaveBeenCalled();

    // During in-flight fetch.
    const fetchController = new AbortController();
    const inFlightFetch = jest.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(customReason);
          });
        }),
    );
    const inFlightPromise = fetchWithRetry(
      '/api/test',
      { signal: fetchController.signal },
      { fetch: inFlightFetch },
    );
    fetchController.abort(customReason);
    await expect(inFlightPromise).rejects.toBe(customReason);

    // During retry wait.
    const waitController = new AbortController();
    let waitStarted: (() => void) | null = null;
    const waitStartedPromise = new Promise<void>((resolve) => {
      waitStarted = resolve;
    });
    const waitPromise = fetchWithRetry(
      '/api/test',
      { signal: waitController.signal },
      {
        fetch: jest
          .fn<typeof globalThis.fetch>()
          .mockResolvedValueOnce(makeResponse(503)),
        delay: () => {
          if (waitStarted !== null) {
            waitStarted();
          }
          return new Promise<void>(() => {
            // Never resolves.
          });
        },
      },
    );
    await waitStartedPromise;
    waitController.abort(customReason);
    await expect(waitPromise).rejects.toBe(customReason);
  });

  it('validates maxRetries and delay options', async () => {
    const mockFetch = jest.fn<typeof globalThis.fetch>();

    for (const badMaxRetries of [
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      await expect(
        fetchWithRetry('/api/test', undefined, {
          maxRetries: badMaxRetries,
          fetch: mockFetch,
        }),
      ).rejects.toThrow(RangeError);
    }

    await expect(
      fetchWithRetry('/api/test', undefined, {
        baseDelayMs: -10,
        fetch: mockFetch,
      }),
    ).rejects.toThrow(RangeError);

    await expect(
      fetchWithRetry('/api/test', undefined, {
        maxDelayMs: Number.NaN,
        fetch: mockFetch,
      }),
    ).rejects.toThrow(RangeError);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('rejects retrying requests with a streaming body but allows maxRetries: 0', async () => {
    const mockFetch = jest
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(makeResponse(200));

    const webStream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]));
        controller.close();
      },
    });

    await expect(
      fetchWithRetry(
        '/api/upload',
        { method: 'POST', body: webStream },
        { maxRetries: 3, fetch: mockFetch },
      ),
    ).rejects.toThrow(TypeError);

    const nodeStream = Readable.from(['hello']);
    await expect(
      fetchWithRetry(
        '/api/upload',
        { method: 'POST', body: nodeStream as unknown as BodyInit },
        { maxRetries: 1, fetch: mockFetch },
      ),
    ).rejects.toThrow(TypeError);

    expect(mockFetch).not.toHaveBeenCalled();

    const res = await fetchWithRetry(
      '/api/upload',
      { method: 'POST', body: webStream },
      { maxRetries: 0, fetch: mockFetch },
    );
    expect(res.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
