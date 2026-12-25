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
  /** Overrides the light behind the card, which defaults to its fill color. */
  glow?: { challenge: ChallengeType } | { color: string };
  Component: (props: CardProps<Summary>) => React.ReactNode;
};

export type DeckCard<Summary> = CardDefinition<Summary> & {
  /** Name of the chapter the card was added under. */
  chapter?: string;
};

export class Deck<Summary> {
  public readonly cards: DeckCard<Summary>[] = [];

  public constructor(
    private readonly summary: Summary,
    private readonly capacity: number,
  ) {}

  /** Adds every card the player is eligible for until the deck is full. */
  public extend(cards: CardDefinition<Summary>[]): void {
    for (const card of cards) {
      if (this.cards.length >= this.capacity) {
        return;
      }
      if (this.isEligible(card)) {
        this.cards.push(card);
      }
    }
  }

  /**
   * Adds the cards the player is eligible for as a chapter.
   * If the player is not eligible for the first card, or the deck does not have
   * enough space for every eligible card, the entire chapter is skipped.
   */
  public addChapter(name: string, cards: CardDefinition<Summary>[]): void {
    const eligibleCards = cards.filter((card) => this.isEligible(card));
    const hasFirstCard = eligibleCards.at(0) === cards.at(0);
    const fits = this.cards.length + eligibleCards.length <= this.capacity;
    if (!hasFirstCard || !fits) {
      return;
    }

    for (const card of eligibleCards) {
      this.cards.push({ ...card, chapter: name });
    }
  }

  private isEligible(card: CardDefinition<Summary>): boolean {
    return card.eligible?.(this.summary) ?? true;
  }
}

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
