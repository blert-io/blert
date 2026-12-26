jest.mock('@/utils/metrics', () => ({
  observeHttpRequest: jest.fn(),
}));

import { NextRequest } from 'next/server';

import { POST } from '../route';

const BASE_URL = 'http://localhost:3000/api/v1/bcf/validate';

const VALID_BCF = {
  version: '1.0',
  config: { totalTicks: 10 },
  timeline: {
    actors: [{ type: 'player', id: 'p1', name: 'Player 1' }],
    ticks: [],
  },
};

function postRequest(
  body: BodyInit | null,
  options: {
    params?: Record<string, string>;
    headers?: HeadersInit;
  } = {},
): NextRequest {
  const url = new URL(BASE_URL);
  if (options.params !== undefined) {
    for (const [key, value] of Object.entries(options.params)) {
      url.searchParams.set(key, value);
    }
  }
  return new NextRequest(url, {
    method: 'POST',
    body,
    headers: options.headers,
  });
}

describe('POST /api/v1/bcf/validate', () => {
  it('accepts a valid BCF document', async () => {
    const response = await POST(postRequest(JSON.stringify(VALID_BCF)));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ valid: true, version: '1.0' });
  });

  it('caps semantic validation errors', async () => {
    const doc = {
      ...VALID_BCF,
      config: {
        totalTicks: 10,
        rowOrder: Array.from({ length: 500 }, (_, i) => `missing_${i}`),
      },
    };

    const response = await POST(postRequest(JSON.stringify(doc)));
    expect(response.status).toBe(200);
    const json = (await response.json()) as {
      valid: boolean;
      errors: unknown[];
    };
    expect(json.valid).toBe(false);
    expect(json.errors).toHaveLength(100);
  });

  it('rejects an oversized Content-Length header before reading the body', async () => {
    const response = await POST(
      postRequest(JSON.stringify(VALID_BCF), {
        headers: { 'content-length': String(5 * 1024 * 1024 + 1) },
      }),
    );
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'payload_too_large' });
  });

  it('rejects a malformed Content-Length header', async () => {
    const response = await POST(
      postRequest(JSON.stringify(VALID_BCF), {
        headers: { 'content-length': 'not-a-number' },
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_content_length' });
  });

  it('rejects an oversized streamed body', async () => {
    const chunkSize = 1024 * 1024;
    const chunk = new Uint8Array(chunkSize).fill(0x61);
    let chunksPulled = 0;
    let canceled = false;

    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled++;
        if (chunksPulled > 10) {
          controller.close();
          return;
        }
        controller.enqueue(chunk);
      },
      cancel() {
        canceled = true;
      },
    });

    const response = await POST(postRequest(stream));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'payload_too_large' });
    expect(canceled).toBe(true);
    expect(chunksPulled).toBeLessThanOrEqual(7);
  });

  it('rejects invalid query parameters', async () => {
    const badVersion = await POST(
      postRequest(JSON.stringify(VALID_BCF), { params: { version: '9.9' } }),
    );
    expect(badVersion.status).toBe(400);
    expect((await badVersion.json()).error).toBe('invalid_version');

    const badStrict = await POST(
      postRequest(JSON.stringify(VALID_BCF), { params: { strict: 'maybe' } }),
    );
    expect(badStrict.status).toBe(400);
    expect((await badStrict.json()).error).toBe('invalid_strict_param');
  });
});
