import 'server-only';

import { ChallengeStatus, ChallengeType, Stage } from '@blert/common';

import {
  aggregateChallenges,
  getTfaReachedByStage,
  getTotalDeathsByStage,
} from '@/actions/challenge';
import { createMemoryCache } from '@/api/cache';

import type { ChallengeTrendStats, StageDeathStats } from './challenge-stats';

const CACHE_TTL_SEC = 30 * 60;
const CACHE_MAX_ENTRIES = 8;

export async function computeChallengeTrendStats(
  challenge: ChallengeType,
): Promise<ChallengeTrendStats> {
  const [deathsByStage, byStageAndStatus, tfaReachedByStage] =
    await Promise.all([
      getTotalDeathsByStage(challenge),
      aggregateChallenges(
        { type: ['==', challenge] },
        { '*': { type: 'count' } },
        {},
        ['stage', 'status'] as ['stage', 'status'],
      ),
      challenge === ChallengeType.TFA
        ? getTfaReachedByStage()
        : Promise.resolve(null),
    ]);

  let completions = 0;
  let resets = 0;
  let wipes = 0;
  const attemptsByStage: Record<number, number> = {};
  const wipesByStage: Record<number, number> = {};

  for (const [stageKey, byStatus] of Object.entries(byStageAndStatus ?? {})) {
    const stage = Number(stageKey);
    let stageTotal = 0;
    for (const [statusKey, agg] of Object.entries(byStatus)) {
      const count = agg['*'].count;
      stageTotal += count;
      const status: ChallengeStatus = Number(statusKey);
      if (status === ChallengeStatus.COMPLETED) {
        completions += count;
      } else if (status === ChallengeStatus.RESET) {
        resets += count;
      } else if (status === ChallengeStatus.WIPED) {
        wipes += count;
        if (!Number.isNaN(stage)) {
          wipesByStage[stage] = count;
        }
      }
    }
    if (!Number.isNaN(stage)) {
      attemptsByStage[stage] = stageTotal;
    }
  }

  let reachedByStage: Record<number, number>;
  if (tfaReachedByStage !== null) {
    reachedByStage = tfaReachedByStage;
  } else {
    reachedByStage = {};
    const sortedStages = Object.keys(attemptsByStage)
      .map(Number)
      .sort((a, b) => a - b);

    let reached = 0;
    for (let i = sortedStages.length - 1; i >= 0; i--) {
      reached += attemptsByStage[sortedStages[i]];
      reachedByStage[sortedStages[i]] = reached;
    }
  }

  const stageStats: StageDeathStats[] = [];
  for (const [stageKey, deaths] of Object.entries(deathsByStage)) {
    const stage: Stage = Number(stageKey);
    if (stage === Stage.MOKHAIOTL_DELVE_8PLUS) {
      continue;
    }
    stageStats.push({
      stage,
      deaths,
      wipes: wipesByStage[stage] ?? 0,
      reached: reachedByStage[stage] ?? 0,
    });
  }

  return {
    completionStats: {
      total: completions + resets + wipes,
      completions,
      resets,
      wipes,
    },
    stageStats,
  };
}

const challengeTrendStatsCache = createMemoryCache(
  {
    name: 'trends-challenge-stats',
    ttlSec: CACHE_TTL_SEC,
    maxEntries: CACHE_MAX_ENTRIES,
  },
  (challenge: ChallengeType) => String(challenge),
  computeChallengeTrendStats,
);

export function getChallengeTrendStats(
  challenge: ChallengeType,
): Promise<ChallengeTrendStats> {
  return challengeTrendStatsCache.get(challenge);
}

/** @internal Exposed for tests. */
export function clearChallengeTrendStatsCache(): void {
  challengeTrendStatsCache.clear();
}
