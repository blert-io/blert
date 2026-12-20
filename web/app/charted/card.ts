import { ChallengeMode, ChallengeType } from '@blert/common';

import { challengeSlug } from '@/utils/challenge';

import styles from './card.module.scss';

export type CardTiming = {
  /** The tick by which everything on the card has finished entering. */
  finalStateTick: number;
  /** The tick at which the story moves on to the next card. */
  durationTicks: number;
};

export type CardProps<Summary> = {
  summary: Summary;
  tick: number;
};

export type CardDefinition<Summary> = CardTiming & {
  name: string;
  /** Every summary field the card reads. */
  summaryFields: readonly (keyof Summary)[];
  /** Whether the card can appear in a player's deck. */
  eligible?: (summary: Summary) => boolean;
  /** Fills the card with the color of the returned challenge. */
  challengeFill?: (summary: Summary) => {
    type: ChallengeType;
    mode: ChallengeMode;
  } | null;
  Component: (props: CardProps<Summary>) => React.ReactNode;
};

/** Returns the `data-challenge` value for the frame the card is drawn in. */
export function frameChallenge<Summary>(
  card: CardDefinition<Summary>,
  summary: Summary,
): string | undefined {
  const challenge = card.challengeFill?.(summary) ?? null;
  if (challenge === null) {
    return undefined;
  }
  return challengeSlug(challenge.type, challenge.mode);
}

export function entranceClass(tick: number, entranceTick: number): string {
  return tick < entranceTick
    ? `${styles.entrance} ${styles.notEntered}`
    : styles.entrance;
}
