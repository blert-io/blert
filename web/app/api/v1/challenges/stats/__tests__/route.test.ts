jest.mock('@/actions/challenge', () => ({
  aggregateChallenges: jest.fn(),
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

import { aggregateChallenges } from '@/actions/challenge';
import { apiRequest } from '@/api/__tests__/request';
import { acquireConcurrencySlot } from '@/utils/rate-limit';

import { GET } from '../route';

const mockedAggregateChallenges = aggregateChallenges as jest.MockedFunction<
  typeof aggregateChallenges
>;
const mockedAcquireConcurrencySlot =
  acquireConcurrencySlot as jest.MockedFunction<typeof acquireConcurrencySlot>;

beforeEach(() => {
  jest.clearAllMocks();
  mockedAggregateChallenges.mockResolvedValue({ '*': { count: 0 } });
  mockedAcquireConcurrencySlot.mockResolvedValue(() => {
    /* noop */
  });
});

describe('GET /api/v1/challenges/stats', () => {
  describe('limit validation', () => {
    it('defaults limit to 100', async () => {
      const response = await GET(apiRequest('/api/v1/challenges/stats'));
      expect(response.status).toBe(200);
      expect(mockedAggregateChallenges).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ limit: 100 }),
        [],
      );
    });

    it.each([1, 100, 1000])('accepts valid limit %d', async (limit) => {
      const response = await GET(
        apiRequest('/api/v1/challenges/stats', { limit: String(limit) }),
      );
      expect(response.status).toBe(200);
      expect(mockedAggregateChallenges).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ limit }),
        [],
      );
    });

    it.each(['0', '-1', '1001', 'abc', '', '1.5', '10abc', '1e3'])(
      'rejects invalid limit %s',
      async (limit) => {
        const response = await GET(
          apiRequest('/api/v1/challenges/stats', { limit }),
        );
        expect(response.status).toBe(400);
        expect((await response.json()).error).toContain('limit');
        expect(mockedAggregateChallenges).not.toHaveBeenCalled();
      },
    );
  });

  describe('grouping validation', () => {
    it('forwards up to 2 groupings', async () => {
      const response = await GET(
        apiRequest('/api/v1/challenges/stats', { group: 'stage,status' }),
      );
      expect(response.status).toBe(200);
      expect(mockedAggregateChallenges).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.anything(),
        ['stage', 'status'],
      );
    });

    it('rejects more than 2 groupings', async () => {
      const response = await GET(
        apiRequest('/api/v1/challenges/stats', { group: 'type,stage,status' }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error).toContain('group');
      expect(mockedAggregateChallenges).not.toHaveBeenCalled();
    });
  });

  describe('concurrency limits', () => {
    it('uses statsHeavy for username grouping', async () => {
      const response = await GET(
        apiRequest('/api/v1/challenges/stats', { group: 'username' }),
      );
      expect(response.status).toBe(200);
      expect(mockedAcquireConcurrencySlot).toHaveBeenCalledWith(
        'concurrency:statsHeavy:ip:203.0.113.1',
        2,
        60,
      );
    });

    it('uses statsHeavy when username is part of a multi-grouping', async () => {
      const response = await GET(
        apiRequest('/api/v1/challenges/stats', { group: 'type,username' }),
      );
      expect(response.status).toBe(200);
      expect(mockedAcquireConcurrencySlot).toHaveBeenCalledWith(
        'concurrency:statsHeavy:ip:203.0.113.1',
        2,
        60,
      );
    });

    it('uses standard stats concurrency group for other groupings', async () => {
      const response = await GET(
        apiRequest('/api/v1/challenges/stats', { group: 'status' }),
      );
      expect(response.status).toBe(200);
      expect(mockedAcquireConcurrencySlot).toHaveBeenCalledWith(
        'concurrency:stats:ip:203.0.113.1',
        16,
        60,
      );
    });

    it('returns 429 when concurrency slot is exhausted', async () => {
      mockedAcquireConcurrencySlot.mockResolvedValue(null);
      const response = await GET(
        apiRequest('/api/v1/challenges/stats', { group: 'username' }),
      );
      expect(response.status).toBe(429);
      expect(mockedAggregateChallenges).not.toHaveBeenCalled();
    });
  });
});
