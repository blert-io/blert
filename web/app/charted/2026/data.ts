import { TfaStage } from '@blert/common';

import { PlayerYearSummary } from '../data';

export type Player2026Summary = PlayerYearSummary & {
  /** `null` for a player with sufficiently few TFAs. */
  archive: {
    firstRecordedAt: string;
    /** Challenges of every type the player recorded since their first TFA. */
    challengesSinceFirstRaid: number;
    bosses: Record<TfaStage, { attempts: number; wipes: number } | null>;

    /** `null` if the player did not improve enough at any scale. */
    progression: {
      scale: number;
      /** Player's PBs chronologically. */
      personalBests: { recordedAt: string; ticks: number }[];
      /**
       * Sitewide weekly medians from the week of the player's first PB to the
       * week of their latest PB.
       */
      weeklyMedians: { weekStart: string; ticks: number }[];
    } | null;
  } | null;
};
