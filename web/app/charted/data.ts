import {
  ChallengeMode,
  ChallengeStatus,
  ChallengeType,
  Stage,
  TobStage,
} from '@blert/common';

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
  /** Percentage of other linked players with fewer challenges this year. */
  challengeCountPercentile: number;
  /** Time of the player's first challenge, as an ISO string. */
  firstRecordedAt: string;

  totalDeaths: number;
  /** Stages with nonzero deaths, sorted by descending `count`. */
  deathsByStage: { stage: Stage; count: number }[];

  /** Number of (type,mode,scale) combinations with a PB this year. */
  personalBestCount: number;
  /** Up to three of the counted PBs, most notable first. */
  topPersonalBests: {
    type: ChallengeType;
    mode: ChallengeMode;
    scale: number;
    ticks: number;
    lastYearPb: number | null;
    firstTimeThisYear: number;
  }[];

  /** Number of challenges on each UTC day from January 1 to the cutoff. */
  dailyChallengeCounts: number[];
  /**
   * Number of challenges started in each of the week's 168 UTC hours,
   * from Monday at midnight.
   */
  weeklyHourCounts: number[];

  /** `null` if no session was long enough to show. */
  longestSession: {
    type: ChallengeType;
    mode: ChallengeMode;
    scale: number;
    startedAt: string;
    durationMinutes: number;
    partners: string[];
    /** Outcome of each challenge chronologically, excluding abandoned ones. */
    outcomes: (
      ChallengeStatus.COMPLETED | ChallengeStatus.WIPED | ChallengeStatus.RESET
    )[];
  } | null;

  /** `null` if the player had no regular tomatoes. */
  teammates: {
    distinctPartners: number;
    /** Up to five teammates, sorted by descending `challengeCount`. */
    topPartners: { username: string; challengeCount: number }[];
    /** What the player did most with their closest teammate. */
    mostSharedChallenge: {
      type: ChallengeType;
      mode: ChallengeMode;
      scale: number;
    };
  } | null;

  /**
   * Raids in the player's ToB speedrun sessions, at the mode and scale they
   * speedran most. `null` if they are not a ToB speedrunner.
   */
  tobSpeedruns: {
    mode: ChallengeMode;
    scale: number;
    completions: number;
    /**
     * Fastest time this year, including outside of speedrun sessions.
     * `null` if no completion was accurately timed.
     */
    bestTicks: number | null;
    /** Raids which ended in each room. */
    failuresByStage: Record<TobStage, { wipes: number; resets: number }>;
  } | null;
};
