jest.mock('@/actions/challenge', () => ({
  aggregateSessions: jest.fn(),
}));
jest.mock('@/utils/metrics', () => ({
  observeHttpRequest: jest.fn(),
}));
jest.mock('@/utils/headers', () => ({
  getTrustedRequestIp: jest.fn(() => '203.0.113.1'),
}));
jest.mock('@/utils/rate-limit', () => ({
  acquireConcurrencySlot: jest.fn(),
}));

import { aggregateSessions } from '@/actions/challenge';
import { apiRequest } from '@/api/__tests__/request';
import { acquireConcurrencySlot } from '@/utils/rate-limit';
import { MS_PER_DAY } from '@/utils/time';

import { GET } from '../route';

const mockedAggregateSessions = aggregateSessions as jest.MockedFunction<
  typeof aggregateSessions
>;
const mockedAcquireConcurrencySlot =
  acquireConcurrencySlot as jest.MockedFunction<typeof acquireConcurrencySlot>;

const NOW = Date.UTC(2026, 11, 13, 12, 0, 0);

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  mockedAggregateSessions.mockResolvedValue({ '*': { count: 0 } });
  mockedAcquireConcurrencySlot.mockResolvedValue(() => {
    /* noop */
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('GET /api/v1/sessions/stats', () => {
  describe('limit validation', () => {
    it('defaults limit to 10', async () => {
      const response = await GET(apiRequest('/api/v1/sessions/stats'));
      expect(response.status).toBe(200);
      expect(mockedAggregateSessions).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ limit: 10 }),
        [],
      );
    });

    it.each([1, 50, 100])('accepts valid limit %d', async (limit) => {
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', { limit: String(limit) }),
      );
      expect(response.status).toBe(200);
      expect(mockedAggregateSessions).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ limit }),
        [],
      );
    });

    it.each(['0', '-1', '101', 'abc', '', '1.5', '10abc', '1e3'])(
      'rejects invalid limit %s',
      async (limit) => {
        const response = await GET(
          apiRequest('/api/v1/sessions/stats', { limit }),
        );
        expect(response.status).toBe(400);
        expect((await response.json()).error).toContain('limit');
        expect(mockedAggregateSessions).not.toHaveBeenCalled();
      },
    );
  });

  describe('party grouping scope', () => {
    it('allows group=party over all time when a party filter is set', async () => {
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          party: 'PlayerA',
        }),
      );
      expect(response.status).toBe(200);
      expect(mockedAggregateSessions).toHaveBeenCalled();
    });

    it('allows group=party with an unbounded startTime when a party filter is set', async () => {
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          party: 'PlayerA,PlayerB',
          startTime: `<${NOW}`,
        }),
      );
      expect(response.status).toBe(200);
      expect(mockedAggregateSessions).toHaveBeenCalled();
    });

    it('rejects an empty party param', async () => {
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          party: ' , ',
        }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error).toContain('party');
      expect(mockedAggregateSessions).not.toHaveBeenCalled();
    });

    it('rejects more than 8 players in party filter', async () => {
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          party: 'p1,p2,p3,p4,p5,p6,p7,p8,p9',
        }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error).toContain('party');
      expect(mockedAggregateSessions).not.toHaveBeenCalled();
    });

    it('rejects group=party without party filter or startTime', async () => {
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', { group: 'party' }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(/party.*startTime/i);
      expect(mockedAggregateSessions).not.toHaveBeenCalled();
    });

    it('rejects multi-grouping containing party without party filter or startTime', async () => {
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', { group: 'type,party' }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(/party.*startTime/i);
      expect(mockedAggregateSessions).not.toHaveBeenCalled();
    });

    it('allows non-party groupings without party filter or startTime', async () => {
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', { group: 'status' }),
      );
      expect(response.status).toBe(200);
      expect(mockedAggregateSessions).toHaveBeenCalled();
    });

    it.each([
      ['<', `<${NOW}`],
      ['<=', `<=${NOW}`],
      ['!=', `!=${NOW}`],
      ['nin', `!${NOW - 1000},${NOW}`],
      ['in', `${NOW - 1000},${NOW}`],
      ['open-ended upper spread', `..${NOW}`],
    ])('rejects startTime without lower bound (%s)', async (_label, value) => {
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: value,
        }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(/party.*startTime/i);
      expect(mockedAggregateSessions).not.toHaveBeenCalled();
    });

    it('accepts >= within 31 days', async () => {
      const start = NOW - 31 * MS_PER_DAY;
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: `>=${start}`,
        }),
      );
      expect(response.status).toBe(200);
      expect(mockedAggregateSessions).toHaveBeenCalled();
    });

    it('rejects >= older than 31 days', async () => {
      const start = NOW - 31 * MS_PER_DAY - 1;
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: `>=${start}`,
        }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(/party.*startTime/i);
      expect(mockedAggregateSessions).not.toHaveBeenCalled();
    });

    it('accepts > within 31 days and rejects > older than 31 days', async () => {
      const recent = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: `>${NOW - MS_PER_DAY}`,
        }),
      );
      expect(recent.status).toBe(200);

      const tooOld = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: `>${NOW - 32 * MS_PER_DAY}`,
        }),
      );
      expect(tooOld.status).toBe(400);
    });

    it('accepts range starting within 31 days', async () => {
      const start = NOW - 31 * MS_PER_DAY;
      const end = NOW - MS_PER_DAY;
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: `${start}..${end}`,
        }),
      );
      expect(response.status).toBe(200);
      expect(mockedAggregateSessions).toHaveBeenCalled();
    });

    it('rejects range starting more than 31 days ago', async () => {
      const start = NOW - 31 * MS_PER_DAY - 1;
      const end = NOW - 20 * MS_PER_DAY;
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: `${start}..${end}`,
        }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(/party.*startTime/i);
      expect(mockedAggregateSessions).not.toHaveBeenCalled();
    });

    it('rejects inverted range', async () => {
      const start = NOW - MS_PER_DAY;
      const end = NOW - 2 * MS_PER_DAY;
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: `${start}..${end}`,
        }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error).toContain('startTime');
      expect(mockedAggregateSessions).not.toHaveBeenCalled();
    });

    it('accepts exact == timestamp within 31 days and rejects older', async () => {
      const recent = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: `${NOW - MS_PER_DAY}`,
        }),
      );
      expect(recent.status).toBe(200);

      const old = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: `${NOW - 32 * MS_PER_DAY}`,
        }),
      );
      expect(old.status).toBe(400);
    });
  });

  describe('concurrency limits', () => {
    it('uses the tighter statsHeavy concurrency group for party grouping', async () => {
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: `>=${NOW - MS_PER_DAY}`,
        }),
      );
      expect(response.status).toBe(200);
      expect(mockedAcquireConcurrencySlot).toHaveBeenCalledWith(
        'concurrency:statsHeavy:ip:203.0.113.1',
        2,
        60,
      );
    });

    it('uses the standard stats concurrency group for other groupings', async () => {
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', { group: 'status' }),
      );
      expect(response.status).toBe(200);
      expect(mockedAcquireConcurrencySlot).toHaveBeenCalledWith(
        'concurrency:stats:ip:203.0.113.1',
        16,
        60,
      );
    });

    it('returns 429 when the concurrency slot is exhausted', async () => {
      mockedAcquireConcurrencySlot.mockResolvedValue(null);
      const response = await GET(
        apiRequest('/api/v1/sessions/stats', {
          group: 'party',
          startTime: `>=${NOW - MS_PER_DAY}`,
        }),
      );
      expect(response.status).toBe(429);
      expect(mockedAggregateSessions).not.toHaveBeenCalled();
    });
  });
});
