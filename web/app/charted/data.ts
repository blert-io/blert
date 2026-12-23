import { ChallengeMode, ChallengeType, Stage } from '@blert/common';

type ChallengeStats = {
  /** Sum of the listed outcomes; excluding abandoned challenges. */
  count: number;
  outcomes: { completions: number; wipes: number; resets: number };
  totalChallengeTicks: number;
};

/**
 * The preprocessed JSON data blob collected for a player's summary.
 *
 * This type defines the core data that is collected across every year.
 * Specific year summaries can extend it with additional fields for that year.
 */
export type PlayerYearSummary = {
  username: string;
  year: number;

  /**
   * Challenges with at least one recorded attempt.
   * Sorted by `stats.count`, descending.
   */
  recordedChallenges: {
    type: ChallengeType;
    mode: ChallengeMode;
    stats: ChallengeStats;
    /** Scales with at least one attempt, sorted by ascending `scale`. */
    countByScale: { scale: number; count: number }[];
  }[];
  challengeTotals: ChallengeStats;
  /** Percentage of players who recorded fewer challenges this year. */
  challengeCountPercentile: number;
  /** Time of the player's first challenge, as an ISO string. */
  firstRecordedAt: string;

  totalDeaths: number;
  /** Stages with nonzero deaths, sorted by descending `count`. */
  deathsByStage: { stage: Stage; count: number }[];
};
