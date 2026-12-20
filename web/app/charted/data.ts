import { ChallengeMode, ChallengeType } from '@blert/common';

type ChallengeStats = {
  /** Sum of the listed outcomes; excluding abandoned challenges. */
  count: number;
  outcomes: { completions: number; wipes: number; resets: number };
  totalChallengeTicks: number;
};

export type PlayerYearSummary = {
  username: string;
  year: number;

  /** Every entry has a non-zero `count`. Sorted by `count`, descending. */
  recordedChallenges: {
    type: ChallengeType;
    mode: ChallengeMode;
    stats: ChallengeStats;
  }[];
  challengeTotals: ChallengeStats;
  /** Percentage of players who recorded fewer challenges this year. */
  challengeCountPercentile: number;
  /** Time of the player's first challenge, as an ISO string. */
  firstRecordedAt: string;
};
