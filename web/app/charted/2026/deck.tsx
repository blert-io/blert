import { challengeName, ChallengeType } from '@blert/common';

import YearArtwork from '@/svg/charted-2026.svg';

import { CardDefinition, CardProps, Deck, DeckCard } from '../card';
import { CHALLENGES_DEFINITION } from '../cards/challenges';
import { Cover, COVER_DEFINITION } from '../cards/cover';
import { DEATHS_DEFINITION } from '../cards/deaths';
import { OVERVIEW_DEFINITION } from '../cards/overview';

import { ARCHIVE_COVER_DEFINITION } from './archive-cover';
import { ARCHIVE_PROGRESSION_DEFINITION } from './archive-progression';
import { ARCHIVE_ROUTE_DEFINITION } from './archive-route';
import { Player2026Summary } from './data';

function Cover2026(props: CardProps<Player2026Summary>) {
  return <Cover {...props} YearArtwork={YearArtwork} />;
}

const COVER: CardDefinition<Player2026Summary> = {
  ...COVER_DEFINITION,
  Component: Cover2026,
};

export const CARDS: CardDefinition<Player2026Summary>[] = [
  COVER,
  OVERVIEW_DEFINITION,
  CHALLENGES_DEFINITION,
  DEATHS_DEFINITION,
  ARCHIVE_COVER_DEFINITION,
  ARCHIVE_PROGRESSION_DEFINITION,
  ARCHIVE_ROUTE_DEFINITION,
];

// Excludes the cover and the summary.
const MAX_CONTENT_CARDS = 14;

/** Chooses the cards to show for the player in `summary`. */
export function buildDeck(
  summary: Player2026Summary,
): DeckCard<Player2026Summary>[] {
  const contentCards = new Deck(summary, MAX_CONTENT_CARDS);
  contentCards.extend([OVERVIEW_DEFINITION, CHALLENGES_DEFINITION]);

  contentCards.addChapter(`The ${challengeName(ChallengeType.TFA)}`, [
    ARCHIVE_COVER_DEFINITION,
    ARCHIVE_PROGRESSION_DEFINITION,
    ARCHIVE_ROUTE_DEFINITION,
  ]);

  contentCards.extend([DEATHS_DEFINITION]);

  return [COVER, ...contentCards.cards];
}
