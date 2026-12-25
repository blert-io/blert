import {
  ChallengeMode,
  ChallengeStatus,
  ChallengeType,
  Stage,
} from '@blert/common';

import { Player2026Summary } from '../2026/data';

function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

// January 1 to December 24.
const COLLECTED_DAYS = 358;

/** Spreads `total` challenges over random active days, favoring weekends. */
function randomDailyCounts({
  seed,
  total,
  activeShare,
  firstDay = 0,
}: {
  seed: number;
  total: number;
  activeShare: number;
  firstDay?: number;
}): number[] {
  const random = seededRandom(seed);

  const weights = Array.from({ length: COLLECTED_DAYS }, (_, day) => {
    if (day < firstDay || random() >= activeShare) {
      return 0;
    }
    const weekday = new Date(Date.UTC(2026, 0, day + 1)).getUTCDay();
    const weekend = weekday === 0 || weekday === 6;
    return random() * (weekend ? 2 : 1);
  });
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  const counts = weights.map(() => 0);
  for (let i = 0; i < total; i++) {
    let remaining = random() * totalWeight;
    const day = weights.findIndex((weight) => {
      remaining -= weight;
      return remaining < 0;
    });
    counts[day]++;
  }
  return counts;
}

/** Spreads each UTC hour's challenges over random days of the week. */
function randomWeeklyHourCounts({
  seed,
  hourlyCounts,
  weekdayShare,
}: {
  seed: number;
  hourlyCounts: number[];
  weekdayShare: number;
}): number[] {
  const random = seededRandom(seed);
  const counts = new Array<number>(7 * 24).fill(0);
  hourlyCounts.forEach((hourlyCount, hour) => {
    for (let i = 0; i < hourlyCount; i++) {
      const day =
        random() < weekdayShare
          ? Math.floor(random() * 5)
          : 5 + Math.floor(random() * 2);
      counts[day * 24 + hour]++;
    }
  });
  return counts;
}

export const SAMPLE_SUMMARIES: Player2026Summary[] = [
  {
    username: 'Raider',
    year: 2026,
    recordedChallenges: [
      {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        stats: {
          count: 900,
          outcomes: { completions: 546, wipes: 268, resets: 86 },
          totalChallengeTicks: 1_170_000,
        },
        countByScale: [
          { scale: 1, count: 10 },
          { scale: 2, count: 71 },
          { scale: 3, count: 358 },
          { scale: 4, count: 296 },
          { scale: 5, count: 165 },
        ],
      },
      {
        type: ChallengeType.COLOSSEUM,
        mode: ChallengeMode.NO_MODE,
        stats: {
          count: 444,
          outcomes: { completions: 304, wipes: 71, resets: 69 },
          totalChallengeTicks: 577_200,
        },
        countByScale: [{ scale: 1, count: 444 }],
      },
      {
        type: ChallengeType.TFA,
        mode: ChallengeMode.TFA_NORMAL,
        stats: {
          count: 205,
          outcomes: { completions: 98, wipes: 82, resets: 25 },
          totalChallengeTicks: 430_500,
        },
        countByScale: [
          { scale: 2, count: 18 },
          { scale: 3, count: 77 },
          { scale: 4, count: 64 },
          { scale: 5, count: 46 },
        ],
      },
      {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_HARD,
        stats: {
          count: 183,
          outcomes: { completions: 94, wipes: 62, resets: 27 },
          totalChallengeTicks: 292_800,
        },
        countByScale: [
          { scale: 3, count: 21 },
          { scale: 4, count: 58 },
          { scale: 5, count: 104 },
        ],
      },
      {
        type: ChallengeType.INFERNO,
        mode: ChallengeMode.NO_MODE,
        stats: {
          count: 64,
          outcomes: { completions: 3, wipes: 55, resets: 6 },
          totalChallengeTicks: 121_600,
        },
        countByScale: [{ scale: 1, count: 64 }],
      },
      {
        type: ChallengeType.MOKHAIOTL,
        mode: ChallengeMode.NO_MODE,
        stats: {
          count: 45,
          outcomes: { completions: 17, wipes: 22, resets: 6 },
          totalChallengeTicks: 38_250,
        },
        countByScale: [{ scale: 1, count: 45 }],
      },
    ],
    challengeTotals: {
      count: 1841,
      outcomes: { completions: 1062, wipes: 560, resets: 219 },
      totalChallengeTicks: 2_630_350,
    },
    challengeCountPercentile: 97.4,
    firstRecordedAt: '2024-03-02T19:00:00Z',
    totalDeaths: 745,
    deathsByStage: [
      { stage: Stage.TOB_VERZIK, count: 148 },
      { stage: Stage.TOB_SOTETSEG, count: 96 },
      { stage: Stage.TOB_BLOAT, count: 71 },
      { stage: Stage.TOB_NYLOCAS, count: 58 },
      { stage: Stage.TFA_MOIA, count: 57 },
      { stage: Stage.TFA_OCELLUS, count: 44 },
      { stage: Stage.TOB_XARPUS, count: 39 },
      { stage: Stage.COLOSSEUM_WAVE_12, count: 38 },
      { stage: Stage.TOB_MAIDEN, count: 27 },
      { stage: Stage.INFERNO_WAVE_63, count: 20 },
      { stage: Stage.TFA_XARTH, count: 19 },
      { stage: Stage.COLOSSEUM_WAVE_10, count: 18 },
      { stage: Stage.COLOSSEUM_WAVE_7, count: 15 },
      { stage: Stage.INFERNO_WAVE_68, count: 14 },
      { stage: Stage.MOKHAIOTL_DELVE_8PLUS, count: 13 },
      { stage: Stage.INFERNO_WAVE_67, count: 12 },
      { stage: Stage.INFERNO_WAVE_69, count: 9 },
      { stage: Stage.TFA_EZEKIEL, count: 9 },
      { stage: Stage.TFA_BORK, count: 8 },
      { stage: Stage.TFA_DAGONHAI, count: 8 },
      { stage: Stage.TFA_GUARDIAN, count: 7 },
      { stage: Stage.TFA_DREADNOTH, count: 6 },
      { stage: Stage.MOKHAIOTL_DELVE_7, count: 5 },
      { stage: Stage.MOKHAIOTL_DELVE_6, count: 4 },
    ],
    personalBestCount: 11,
    topPersonalBests: [
      {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        scale: 3,
        ticks: 1414,
        lastYearPb: 1452,
        firstTimeThisYear: 1587,
      },
      {
        type: ChallengeType.TFA,
        mode: ChallengeMode.TFA_NORMAL,
        scale: 4,
        ticks: 1655,
        lastYearPb: null,
        firstTimeThisYear: 2204,
      },
      {
        type: ChallengeType.COLOSSEUM,
        mode: ChallengeMode.NO_MODE,
        scale: 1,
        ticks: 1980,
        lastYearPb: 2252,
        firstTimeThisYear: 2391,
      },
    ],
    dailyChallengeCounts: randomDailyCounts({
      seed: 1,
      total: 1841,
      activeShare: 0.6,
    }),
    weeklyHourCounts: randomWeeklyHourCounts({
      seed: 1,
      hourlyCounts: [
        92, 118, 161, 214, 263, 248, 197, 141, 88, 47, 21, 8, 3, 1, 2, 5, 9, 14,
        19, 24, 31, 38, 44, 53,
      ],
      weekdayShare: 0.6,
    }),
    longestSession: {
      type: ChallengeType.TOB,
      mode: ChallengeMode.TOB_REGULAR,
      scale: 3,
      startedAt: '2026-10-03T14:00:00Z',
      durationMinutes: 582,
      partners: ['1Ogp', 'WWWWWWWWWWQQ'],
      outcomes: [
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
      ],
    },
    teammates: {
      distinctPartners: 143,
      topPartners: [
        { username: '1Ogp', challengeCount: 412 },
        { username: 'WWWWWWWWWWQQ', challengeCount: 388 },
        { username: 'Yieldofin', challengeCount: 203 },
        { username: 'vShawneh', challengeCount: 131 },
        { username: 'Caps lock13', challengeCount: 96 },
      ],
      mostSharedChallenge: {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        scale: 3,
      },
    },
    tobSpeedruns: null,
    archive: {
      firstRecordedAt: '2026-10-22T19:00:00Z',
      challengesSinceFirstRaid: 250,
      bosses: {
        [Stage.TFA_GUARDIAN]: { attempts: 205, wipes: 3 },
        [Stage.TFA_EZEKIEL]: { attempts: 132, wipes: 4 },
        [Stage.TFA_BORK]: { attempts: 62, wipes: 5 },
        [Stage.TFA_MOIA]: { attempts: 136, wipes: 48 },
        [Stage.TFA_DREADNOTH]: { attempts: 43, wipes: 3 },
        [Stage.TFA_DAGONHAI]: { attempts: 42, wipes: 3 },
        [Stage.TFA_XARTH]: { attempts: 81, wipes: 4 },
        [Stage.TFA_OCELLUS]: { attempts: 112, wipes: 12 },
      },
      progression: {
        scale: 3,
        personalBests: [
          { recordedAt: '2026-10-22T21:00:00Z', ticks: 2187 },
          { recordedAt: '2026-10-24T20:00:00Z', ticks: 2043 },
          { recordedAt: '2026-10-27T22:00:00Z', ticks: 1958 },
          { recordedAt: '2026-10-31T19:00:00Z', ticks: 1876 },
          { recordedAt: '2026-11-04T21:00:00Z', ticks: 1803 },
          { recordedAt: '2026-11-09T20:00:00Z', ticks: 1742 },
          { recordedAt: '2026-11-15T22:00:00Z', ticks: 1688 },
          { recordedAt: '2026-11-22T19:00:00Z', ticks: 1637 },
          { recordedAt: '2026-12-03T21:00:00Z', ticks: 1596 },
          { recordedAt: '2026-12-12T20:00:00Z', ticks: 1561 },
        ],
        weeklyMedians: [
          { weekStart: '2026-10-19T00:00:00Z', ticks: 2196 },
          { weekStart: '2026-10-26T00:00:00Z', ticks: 1994 },
          { weekStart: '2026-11-02T00:00:00Z', ticks: 1902 },
          { weekStart: '2026-11-09T00:00:00Z', ticks: 1761 },
          { weekStart: '2026-11-16T00:00:00Z', ticks: 1696 },
          { weekStart: '2026-11-23T00:00:00Z', ticks: 1675 },
          { weekStart: '2026-11-30T00:00:00Z', ticks: 1671 },
          { weekStart: '2026-12-07T00:00:00Z', ticks: 1687 },
          { weekStart: '2026-12-14T00:00:00Z', ticks: 1664 },
        ],
      },
    },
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
        countByScale: [{ scale: 1, count: 3821 }],
      },
      {
        type: ChallengeType.MOKHAIOTL,
        mode: ChallengeMode.NO_MODE,
        stats: {
          count: 823,
          outcomes: { completions: 452, wipes: 247, resets: 124 },
          totalChallengeTicks: 987_600,
        },
        countByScale: [{ scale: 1, count: 823 }],
      },
      {
        type: ChallengeType.INFERNO,
        mode: ChallengeMode.NO_MODE,
        stats: {
          count: 124,
          outcomes: { completions: 64, wipes: 32, resets: 28 },
          totalChallengeTicks: 421_600,
        },
        countByScale: [{ scale: 1, count: 124 }],
      },
    ],
    challengeTotals: {
      count: 4768,
      outcomes: { completions: 1756, wipes: 1102, resets: 1910 },
      totalChallengeTicks: 5_193_400,
    },
    challengeCountPercentile: 99.6,
    firstRecordedAt: '2025-01-18T02:00:00Z',
    totalDeaths: 1102,
    deathsByStage: [
      { stage: Stage.COLOSSEUM_WAVE_12, count: 301 },
      { stage: Stage.COLOSSEUM_WAVE_10, count: 142 },
      { stage: Stage.MOKHAIOTL_DELVE_8PLUS, count: 139 },
      { stage: Stage.COLOSSEUM_WAVE_11, count: 118 },
      { stage: Stage.COLOSSEUM_WAVE_9, count: 97 },
      { stage: Stage.COLOSSEUM_WAVE_7, count: 88 },
      { stage: Stage.COLOSSEUM_WAVE_8, count: 77 },
      { stage: Stage.MOKHAIOTL_DELVE_8, count: 61 },
      { stage: Stage.MOKHAIOTL_DELVE_7, count: 47 },
      { stage: Stage.INFERNO_WAVE_69, count: 14 },
      { stage: Stage.INFERNO_WAVE_68, count: 10 },
      { stage: Stage.INFERNO_WAVE_66, count: 8 },
    ],
    personalBestCount: 3,
    topPersonalBests: [
      {
        type: ChallengeType.COLOSSEUM,
        mode: ChallengeMode.NO_MODE,
        scale: 1,
        ticks: 1432,
        lastYearPb: 1489,
        firstTimeThisYear: 1618,
      },
      {
        type: ChallengeType.MOKHAIOTL,
        mode: ChallengeMode.NO_MODE,
        scale: 1,
        ticks: 735,
        lastYearPb: 812,
        firstTimeThisYear: 904,
      },
      {
        type: ChallengeType.INFERNO,
        mode: ChallengeMode.NO_MODE,
        scale: 1,
        ticks: 4460,
        lastYearPb: 5135,
        firstTimeThisYear: 5320,
      },
    ],
    dailyChallengeCounts: randomDailyCounts({
      seed: 2,
      total: 4768,
      activeShare: 0.75,
    }),
    weeklyHourCounts: randomWeeklyHourCounts({
      seed: 2,
      hourlyCounts: [
        104, 121, 148, 187, 236, 301, 388, 472, 541, 563, 498, 352, 201, 96, 41,
        18, 12, 19, 34, 52, 71, 88, 103, 122,
      ],
      weekdayShare: 0.65,
    }),
    longestSession: {
      type: ChallengeType.COLOSSEUM,
      mode: ChallengeMode.NO_MODE,
      scale: 1,
      startedAt: '2026-02-15T15:00:00Z',
      durationMinutes: 352,
      partners: [],
      outcomes: [
        ChallengeStatus.RESET,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.RESET,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
      ],
    },
    teammates: null,
    tobSpeedruns: null,
    archive: null,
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
        countByScale: [{ scale: 3, count: 27 }],
      },
    ],
    challengeTotals: {
      count: 27,
      outcomes: { completions: 19, wipes: 6, resets: 2 },
      totalChallengeTicks: 37_800,
    },
    challengeCountPercentile: 31,
    firstRecordedAt: '2026-09-12T20:00:00Z',
    totalDeaths: 7,
    deathsByStage: [
      { stage: Stage.TOB_VERZIK, count: 2 },
      { stage: Stage.TOB_SOTETSEG, count: 2 },
      { stage: Stage.TOB_BLOAT, count: 1 },
      { stage: Stage.TOB_NYLOCAS, count: 1 },
      { stage: Stage.TOB_XARPUS, count: 1 },
    ],
    personalBestCount: 1,
    topPersonalBests: [
      {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        scale: 3,
        ticks: 1772,
        lastYearPb: null,
        firstTimeThisYear: 1904,
      },
    ],
    dailyChallengeCounts: randomDailyCounts({
      seed: 3,
      total: 27,
      activeShare: 0.15,
      firstDay: 254,
    }),
    weeklyHourCounts: randomWeeklyHourCounts({
      seed: 3,
      hourlyCounts: [
        3, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 5, 6, 4,
      ],
      weekdayShare: 0.95,
    }),
    longestSession: null,
    teammates: {
      distinctPartners: 9,
      topPartners: [
        { username: '715', challengeCount: 22 },
        { username: 'Caps lock13', challengeCount: 9 },
        { username: 'Sacolyn', challengeCount: 7 },
        { username: '1Ogp', challengeCount: 5 },
        { username: 'WWWWWWWWWWQQ', challengeCount: 4 },
      ],
      mostSharedChallenge: {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        scale: 3,
      },
    },
    tobSpeedruns: null,
    archive: null,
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
        countByScale: [
          { scale: 3, count: 22 },
          { scale: 4, count: 97 },
          { scale: 5, count: 2031 },
        ],
      },
    ],
    challengeTotals: {
      count: 2150,
      outcomes: { completions: 960, wipes: 435, resets: 755 },
      totalChallengeTicks: 1_655_600,
    },
    challengeCountPercentile: 98.2,
    firstRecordedAt: '2024-06-10T17:00:00Z',
    totalDeaths: 1515,
    deathsByStage: [
      { stage: Stage.TOB_MAIDEN, count: 729 },
      { stage: Stage.TOB_BLOAT, count: 656 },
      { stage: Stage.TOB_SOTETSEG, count: 44 },
      { stage: Stage.TOB_NYLOCAS, count: 34 },
      { stage: Stage.TOB_VERZIK, count: 31 },
      { stage: Stage.TOB_XARPUS, count: 21 },
    ],
    personalBestCount: 3,
    topPersonalBests: [
      {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        scale: 5,
        ticks: 1188,
        lastYearPb: 1204,
        firstTimeThisYear: 1263,
      },
      {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        scale: 4,
        ticks: 1365,
        lastYearPb: 1421,
        firstTimeThisYear: 1477,
      },
      {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        scale: 3,
        ticks: 1550,
        lastYearPb: null,
        firstTimeThisYear: 1550,
      },
    ],
    dailyChallengeCounts: randomDailyCounts({
      seed: 4,
      total: 2150,
      activeShare: 0.4,
    }),
    weeklyHourCounts: randomWeeklyHourCounts({
      seed: 4,
      hourlyCounts: [
        212, 388, 431, 402, 297, 148, 52, 11, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 9,
        16, 23, 34, 49, 74,
      ],
      weekdayShare: 0.8,
    }),
    longestSession: {
      type: ChallengeType.TOB,
      mode: ChallengeMode.TOB_REGULAR,
      scale: 5,
      startedAt: '2026-07-18T15:00:00Z',
      durationMinutes: 511,
      partners: ['Yieldofin', 'Caps lock13', 'vShawneh', 'TobDataEgirl'],
      outcomes: [
        ChallengeStatus.RESET,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.RESET,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.WIPED,
        ChallengeStatus.RESET,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
        ChallengeStatus.WIPED,
        ChallengeStatus.COMPLETED,
        ChallengeStatus.RESET,
      ],
    },
    teammates: {
      distinctPartners: 31,
      topPartners: [
        { username: 'Yieldofin', challengeCount: 1842 },
        { username: 'Caps lock13', challengeCount: 1655 },
        { username: 'vShawneh', challengeCount: 1519 },
        { username: 'Yieldofin', challengeCount: 1206 },
        { username: 'aSaradomin', challengeCount: 402 },
      ],
      mostSharedChallenge: {
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        scale: 5,
      },
    },
    tobSpeedruns: {
      mode: ChallengeMode.TOB_REGULAR,
      scale: 5,
      completions: 240,
      bestTicks: 1188,
      failuresByStage: {
        [Stage.TOB_MAIDEN]: { wipes: 170, resets: 430 },
        [Stage.TOB_BLOAT]: { wipes: 180, resets: 130 },
        [Stage.TOB_NYLOCAS]: { wipes: 15, resets: 70 },
        [Stage.TOB_SOTETSEG]: { wipes: 12, resets: 40 },
        [Stage.TOB_XARPUS]: { wipes: 20, resets: 1 },
        [Stage.TOB_VERZIK]: { wipes: 15, resets: 0 },
      },
    },
    archive: null,
  },
];
