import YearArtwork from '@/svg/charted-2026.svg';

import { CardDefinition, CardProps } from '../card';
import { CHALLENGES_DEFINITION } from '../cards/challenges';
import { Cover, COVER_DEFINITION } from '../cards/cover';
import { OVERVIEW_DEFINITION } from '../cards/overview';
import { PlayerYearSummary } from '../data';

function Cover2026(props: CardProps<PlayerYearSummary>) {
  return <Cover {...props} YearArtwork={YearArtwork} />;
}

const COVER: CardDefinition<PlayerYearSummary> = {
  ...COVER_DEFINITION,
  Component: Cover2026,
};

export const CARDS: CardDefinition<PlayerYearSummary>[] = [
  COVER,
  OVERVIEW_DEFINITION,
  CHALLENGES_DEFINITION,
];

// Excludes the cover and the summary.
const MAX_CONTENT_CARDS = 14;

/** Chooses the cards to show for the player in `summary`. */
export function buildDeck(
  _summary: PlayerYearSummary,
): CardDefinition<PlayerYearSummary>[] {
  const contentCards = [OVERVIEW_DEFINITION, CHALLENGES_DEFINITION]
    // TODO(frolv): temporary to appease the compiler
    .slice(0, MAX_CONTENT_CARDS);

  return [COVER, ...contentCards];
}
