import { CardTiming } from './card';

export type Playback = {
  cardIndex: number;
  tick: number;
  /** Whether the user has begun playing from the first card. */
  started: boolean;
  entrancesSkipped: boolean;
};

export const NOT_STARTED: Playback = {
  cardIndex: 0,
  tick: 0,
  started: false,
  entrancesSkipped: false,
};

function startOfCard(cardIndex: number): Playback {
  return { cardIndex, tick: 0, started: true, entrancesSkipped: false };
}

function skipEntrances(playback: Playback, deck: CardTiming[]): Playback {
  const { finalStateTick } = deck[playback.cardIndex];
  if (playback.tick >= finalStateTick) {
    return playback;
  }
  return { ...playback, tick: finalStateTick, entrancesSkipped: true };
}

export function advanceTick(playback: Playback, deck: CardTiming[]): Playback {
  const { finalStateTick, durationTicks } = deck[playback.cardIndex];
  const isLastCard = playback.cardIndex === deck.length - 1;

  if (playback.started && !isLastCard && playback.tick + 1 >= durationTicks) {
    return startOfCard(playback.cardIndex + 1);
  }

  const holdsAtTick = playback.started ? durationTicks : finalStateTick;
  if (playback.tick >= holdsAtTick) {
    return playback;
  }
  return { ...playback, tick: playback.tick + 1 };
}

/** Returns playback at a card, which is in its final state if `paused`. */
export function goToCard(
  cardIndex: number,
  deck: CardTiming[],
  paused: boolean,
): Playback {
  const start = startOfCard(cardIndex);
  return paused ? skipEntrances(start, deck) : start;
}

/**
 * Responds to the viewer asking for the previous or next card.
 * If the card is not fully settled yet, it is advanced to its final state
 * instead of advancing.
 */
export function move(
  playback: Playback,
  deck: CardTiming[],
  direction: -1 | 1,
  paused: boolean,
): Playback {
  const settled = skipEntrances(playback, deck);
  if (settled !== playback) {
    return settled;
  }

  const target = playback.cardIndex + direction;
  if (target < 0) {
    return playback;
  }
  if (target < deck.length) {
    return goToCard(target, deck, paused);
  }
  return paused ? skipEntrances(NOT_STARTED, deck) : NOT_STARTED;
}

export function playedFraction(
  playback: Playback,
  cardIndex: number,
  durationTicks: number,
): number {
  if (cardIndex < playback.cardIndex) {
    return 1;
  }
  if (cardIndex > playback.cardIndex || !playback.started) {
    return 0;
  }
  return playback.tick / durationTicks;
}
