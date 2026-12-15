jest.mock('server-only', () => ({}));
jest.mock('@/actions/challenge', () => ({
  aggregateChallenges: jest.fn(),
  getTfaReachedByStage: jest.fn(),
  getTotalDeathsByStage: jest.fn(),
}));

import { ChallengeStatus, ChallengeType, Stage } from '@blert/common';

import {
  aggregateChallenges,
  getTfaReachedByStage,
  getTotalDeathsByStage,
} from '@/actions/challenge';
import {
  clearChallengeTrendStatsCache,
  computeChallengeTrendStats,
  getChallengeTrendStats,
} from '@/trends/data';

const mockedAggregateChallenges = aggregateChallenges as jest.MockedFunction<
  typeof aggregateChallenges
>;
const mockedGetTotalDeathsByStage =
  getTotalDeathsByStage as jest.MockedFunction<typeof getTotalDeathsByStage>;
const mockedGetTfaReachedByStage = getTfaReachedByStage as jest.MockedFunction<
  typeof getTfaReachedByStage
>;

describe('trends data loader', () => {
  beforeEach(() => {
    clearChallengeTrendStatsCache();
  });

  it('computes statuses and stages reached for linear challenges', async () => {
    mockedGetTotalDeathsByStage.mockResolvedValue({
      [Stage.TOB_MAIDEN]: 15,
      [Stage.TOB_BLOAT]: 30,
      [Stage.TOB_VERZIK]: 50,
    });

    mockedAggregateChallenges.mockResolvedValue({
      [Stage.TOB_MAIDEN]: {
        [ChallengeStatus.WIPED]: { '*': { count: 2 } },
        [ChallengeStatus.RESET]: { '*': { count: 8 } },
      },
      [Stage.TOB_BLOAT]: {
        [ChallengeStatus.WIPED]: { '*': { count: 5 } },
      },
      [Stage.TOB_VERZIK]: {
        [ChallengeStatus.COMPLETED]: { '*': { count: 20 } },
        [ChallengeStatus.WIPED]: { '*': { count: 10 } },
      },
    } as unknown as Awaited<ReturnType<typeof aggregateChallenges>>);

    const stats = await computeChallengeTrendStats(ChallengeType.TOB);

    expect(mockedGetTotalDeathsByStage).toHaveBeenCalledWith(ChallengeType.TOB);
    expect(mockedGetTfaReachedByStage).not.toHaveBeenCalled();
    expect(stats.completionStats).toEqual({
      total: 45,
      completions: 20,
      resets: 8,
      wipes: 17,
    });
    expect(stats.stageStats).toEqual([
      { stage: Stage.TOB_MAIDEN, deaths: 15, wipes: 2, reached: 45 },
      { stage: Stage.TOB_BLOAT, deaths: 30, wipes: 5, reached: 35 },
      { stage: Stage.TOB_VERZIK, deaths: 50, wipes: 10, reached: 30 },
    ]);
  });

  it('uses route-aware stage reach for TFA', async () => {
    mockedGetTotalDeathsByStage.mockResolvedValue({
      [Stage.TFA_GUARDIAN]: 4,
      [Stage.TFA_BORK]: 9,
      [Stage.TFA_OCELLUS]: 12,
    });

    mockedAggregateChallenges.mockResolvedValue({
      [Stage.TFA_BORK]: {
        [ChallengeStatus.WIPED]: { '*': { count: 3 } },
      },
      [Stage.TFA_OCELLUS]: {
        [ChallengeStatus.COMPLETED]: { '*': { count: 7 } },
        [ChallengeStatus.WIPED]: { '*': { count: 2 } },
      },
    } as unknown as Awaited<ReturnType<typeof aggregateChallenges>>);

    mockedGetTfaReachedByStage.mockResolvedValue({
      [Stage.TFA_GUARDIAN]: 12,
      [Stage.TFA_BORK]: 6,
      [Stage.TFA_OCELLUS]: 9,
    });

    const stats = await computeChallengeTrendStats(ChallengeType.TFA);

    expect(mockedGetTfaReachedByStage).toHaveBeenCalledTimes(1);
    expect(stats.completionStats).toEqual({
      total: 12,
      completions: 7,
      resets: 0,
      wipes: 5,
    });
    expect(stats.stageStats).toEqual([
      { stage: Stage.TFA_GUARDIAN, deaths: 4, wipes: 0, reached: 12 },
      { stage: Stage.TFA_BORK, deaths: 9, wipes: 3, reached: 6 },
      { stage: Stage.TFA_OCELLUS, deaths: 12, wipes: 2, reached: 9 },
    ]);
  });

  it('does not count delves 8+ at Mokhaiotl', async () => {
    mockedGetTotalDeathsByStage.mockResolvedValue({
      [Stage.MOKHAIOTL_DELVE_7]: 10,
      [Stage.MOKHAIOTL_DELVE_8]: 20,
      [Stage.MOKHAIOTL_DELVE_8PLUS]: 99,
    });

    mockedAggregateChallenges.mockResolvedValue({
      [Stage.MOKHAIOTL_DELVE_8]: {
        [ChallengeStatus.WIPED]: { '*': { count: 4 } },
      },
    } as unknown as Awaited<ReturnType<typeof aggregateChallenges>>);

    const stats = await computeChallengeTrendStats(ChallengeType.MOKHAIOTL);

    expect(stats.stageStats.map((s) => s.stage)).toEqual([
      Stage.MOKHAIOTL_DELVE_7,
      Stage.MOKHAIOTL_DELVE_8,
    ]);
  });

  it('caches results by type and coalesces concurrent misses', async () => {
    mockedGetTotalDeathsByStage.mockResolvedValue({
      [Stage.TOB_MAIDEN]: 1,
    });
    mockedAggregateChallenges.mockResolvedValue({});

    const [a, b] = await Promise.all([
      getChallengeTrendStats(ChallengeType.TOB),
      getChallengeTrendStats(ChallengeType.TOB),
    ]);
    const c = await getChallengeTrendStats(ChallengeType.TOB);

    expect(a).toEqual(b);
    expect(c).toEqual(a);
    expect(mockedGetTotalDeathsByStage).toHaveBeenCalledTimes(1);
    expect(mockedAggregateChallenges).toHaveBeenCalledTimes(1);
  });
});
