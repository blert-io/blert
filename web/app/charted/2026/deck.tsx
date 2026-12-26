import { challengeName, ChallengeType } from '@blert/common';

import YearArtwork from '@/svg/charted-2026.svg';

import { CardDefinition, CardProps, Deck, DeckCard } from '../card';
import { CALENDAR_DEFINITION } from '../cards/calendar';
import { CHALLENGES_DEFINITION } from '../cards/challenges';
import { Cover, COVER_DEFINITION } from '../cards/cover';
import { DEATHS_DEFINITION } from '../cards/deaths';
import { OVERVIEW_DEFINITION } from '../cards/overview';
import { PERSONAL_BESTS_DEFINITION } from '../cards/personal-bests';
import { SESSION_DEFINITION } from '../cards/session';
import { Summary, SUMMARY_DEFINITION } from '../cards/summary';
import { TEAMMATES_DEFINITION } from '../cards/teammates';
import { TIME_OF_DAY_DEFINITION } from '../cards/time-of-day';
import { TOB_SPEEDRUNS_DEFINITION } from '../cards/tob-speedruns';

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

function Summary2026(props: CardProps<Player2026Summary>) {
  return <Summary {...props} YearArtwork={YearArtwork} />;
}

const SUMMARY: CardDefinition<Player2026Summary> = {
  ...SUMMARY_DEFINITION,
  Component: Summary2026,
};

export const CARDS: CardDefinition<Player2026Summary>[] = [
  COVER,
  OVERVIEW_DEFINITION,
  CHALLENGES_DEFINITION,
  CALENDAR_DEFINITION,
  TIME_OF_DAY_DEFINITION,
  SESSION_DEFINITION,
  TEAMMATES_DEFINITION,
  DEATHS_DEFINITION,
  PERSONAL_BESTS_DEFINITION,
  TOB_SPEEDRUNS_DEFINITION,
  ARCHIVE_COVER_DEFINITION,
  ARCHIVE_PROGRESSION_DEFINITION,
  ARCHIVE_ROUTE_DEFINITION,
  SUMMARY,
];

// Excludes the cover and the summary.
const MAX_CONTENT_CARDS = 14;

/** Chooses the cards to show for the player in `summary`. */
export function buildDeck(
  summary: Player2026Summary,
): DeckCard<Player2026Summary>[] {
  const contentCards = new Deck(summary, MAX_CONTENT_CARDS);
  contentCards.extend([
    OVERVIEW_DEFINITION,
    CHALLENGES_DEFINITION,
    CALENDAR_DEFINITION,
    TIME_OF_DAY_DEFINITION,
  ]);

  contentCards.addChapter(`The ${challengeName(ChallengeType.TFA)}`, [
    ARCHIVE_COVER_DEFINITION,
    ARCHIVE_PROGRESSION_DEFINITION,
    ARCHIVE_ROUTE_DEFINITION,
  ]);

  contentCards.extend([
    SESSION_DEFINITION,
    TEAMMATES_DEFINITION,
    PERSONAL_BESTS_DEFINITION,
    TOB_SPEEDRUNS_DEFINITION,
    DEATHS_DEFINITION,
  ]);

  return [COVER, ...contentCards.cards, SUMMARY];
}
