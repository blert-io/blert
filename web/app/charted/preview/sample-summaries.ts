import { ChallengeMode, ChallengeType } from '@blert/common';

import { PlayerYearSummary } from '../data';

export const SAMPLE_SUMMARIES: PlayerYearSummary[] = [
  {
    username: 'Raider',
    year: 2026,
    recordedChallenges: [
      {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        stats: {
          count: 1223,
          outcomes: { completions: 812, wipes: 268, resets: 143 },
          totalChallengeTicks: 1_589_900,
        },
      },
      {
        type: ChallengeType.TFA,
        mode: ChallengeMode.TFA_NORMAL,
        stats: {
          count: 205,
          outcomes: { completions: 131, wipes: 49, resets: 25 },
          totalChallengeTicks: 430_500,
        },
      },
      {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_HARD,
        stats: {
          count: 183,
          outcomes: { completions: 94, wipes: 62, resets: 27 },
          totalChallengeTicks: 292_800,
        },
      },
      {
        type: ChallengeType.COLOSSEUM,
        mode: ChallengeMode.NO_MODE,
        stats: {
          count: 121,
          outcomes: { completions: 38, wipes: 71, resets: 12 },
          totalChallengeTicks: 157_300,
        },
      },
      {
        type: ChallengeType.INFERNO,
        mode: ChallengeMode.NO_MODE,
        stats: {
          count: 64,
          outcomes: { completions: 3, wipes: 55, resets: 6 },
          totalChallengeTicks: 121_600,
        },
      },
      {
        type: ChallengeType.MOKHAIOTL,
        mode: ChallengeMode.NO_MODE,
        stats: {
          count: 45,
          outcomes: { completions: 17, wipes: 22, resets: 6 },
          totalChallengeTicks: 38_250,
        },
      },
    ],
    challengeTotals: {
      count: 1841,
      outcomes: { completions: 1095, wipes: 527, resets: 219 },
      totalChallengeTicks: 2_630_350,
    },
    challengeCountPercentile: 97.4,
    firstRecordedAt: '2024-03-02T19:00:00Z',
  },
  {
    username: 'Soloer',
    year: 2026,
    recordedChallenges: [
      {
        type: ChallengeType.COLOSSEUM,
        mode: ChallengeMode.NO_MODE,
        stats: {
          count: 3821,
          outcomes: { completions: 1240, wipes: 823, resets: 1758 },
          totalChallengeTicks: 3_784_200,
        },
      },
      {
        type: ChallengeType.MOKHAIOTL,
        mode: ChallengeMode.NO_MODE,
        stats: {
          count: 823,
          outcomes: { completions: 452, wipes: 247, resets: 124 },
          totalChallengeTicks: 987_600,
        },
      },
      {
        type: ChallengeType.INFERNO,
        mode: ChallengeMode.NO_MODE,
        stats: {
          count: 124,
          outcomes: { completions: 64, wipes: 32, resets: 28 },
          totalChallengeTicks: 421_600,
        },
      },
    ],
    challengeTotals: {
      count: 4768,
      outcomes: { completions: 1756, wipes: 1102, resets: 1910 },
      totalChallengeTicks: 5_193_400,
    },
    challengeCountPercentile: 99.6,
    firstRecordedAt: '2025-01-18T02:00:00Z',
  },
  {
    username: 'TobDataEgirl',
    year: 2026,
    recordedChallenges: [
      {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        stats: {
          count: 27,
          outcomes: { completions: 19, wipes: 6, resets: 2 },
          totalChallengeTicks: 37_800,
        },
      },
    ],
    challengeTotals: {
      count: 27,
      outcomes: { completions: 19, wipes: 6, resets: 2 },
      totalChallengeTicks: 37_800,
    },
    challengeCountPercentile: 31,
    firstRecordedAt: '2026-09-12T20:00:00Z',
  },
  {
    username: 'Static Hands',
    year: 2026,
    recordedChallenges: [
      {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        stats: {
          count: 2150,
          outcomes: { completions: 960, wipes: 435, resets: 755 },
          totalChallengeTicks: 1_655_600,
        },
      },
    ],
    challengeTotals: {
      count: 2150,
      outcomes: { completions: 960, wipes: 435, resets: 755 },
      totalChallengeTicks: 1_655_600,
    },
    challengeCountPercentile: 98.2,
    firstRecordedAt: '2024-06-10T17:00:00Z',
  },
];
