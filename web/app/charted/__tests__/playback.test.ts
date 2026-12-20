import { CardTiming } from '../card';
import {
  advanceTick,
  goToCard,
  move,
  NOT_STARTED,
  Playback,
  playedFraction,
} from '../playback';

function advanceTicks(
  playback: Playback,
  deck: CardTiming[],
  ticks: number,
): Playback {
  for (let i = 0; i < ticks; i++) {
    playback = advanceTick(playback, deck);
  }
  return playback;
}

describe('playback', () => {
  it('plays a deck from its first card through the end and a restart', () => {
    const deck: CardTiming[] = [
      { finalStateTick: 2, durationTicks: 4 },
      { finalStateTick: 3, durationTicks: 5 },
      { finalStateTick: 1, durationTicks: 3 },
    ];

    // Before the viewer begins, the first card draws itself and waits.
    let playback = advanceTicks(NOT_STARTED, deck, 10);
    expect(playback).toEqual({
      cardIndex: 0,
      tick: 2,
      started: false,
      entrancesSkipped: false,
    });
    expect(deck.map((_, card) => playedFraction(playback, card, 4))).toEqual([
      0, 0, 0,
    ]);
    expect(move(playback, deck, -1, false)).toEqual(playback);

    // A move while a card is still entering finishes it without leaving it.
    playback = move(NOT_STARTED, deck, 1, false);
    expect(playback).toEqual({
      cardIndex: 0,
      tick: 2,
      started: false,
      entrancesSkipped: true,
    });

    playback = move(playback, deck, 1, false);
    expect(playback).toEqual({
      cardIndex: 1,
      tick: 0,
      started: true,
      entrancesSkipped: false,
    });

    playback = advanceTicks(playback, deck, 2);
    expect(playback).toEqual({
      cardIndex: 1,
      tick: 2,
      started: true,
      entrancesSkipped: false,
    });
    expect([
      playedFraction(playback, 0, 4),
      playedFraction(playback, 1, 5),
      playedFraction(playback, 2, 3),
    ]).toEqual([1, 0.4, 0]);

    playback = move(playback, deck, -1, false);
    expect(playback).toEqual({
      cardIndex: 1,
      tick: 3,
      started: true,
      entrancesSkipped: true,
    });

    // A card advances to the next when its duration is up.
    playback = advanceTicks(playback, deck, 2);
    expect(playback).toEqual({
      cardIndex: 2,
      tick: 0,
      started: true,
      entrancesSkipped: false,
    });

    // The last card stays up once it has played.
    playback = advanceTicks(playback, deck, 10);
    expect(playback).toEqual({
      cardIndex: 2,
      tick: 3,
      started: true,
      entrancesSkipped: false,
    });

    expect(move(playback, deck, -1, false)).toEqual({
      cardIndex: 1,
      tick: 0,
      started: true,
      entrancesSkipped: false,
    });
    expect(move(playback, deck, 1, false)).toEqual(NOT_STARTED);
    expect(goToCard(0, deck, false)).toEqual({
      cardIndex: 0,
      tick: 0,
      started: true,
      entrancesSkipped: false,
    });

    // A card reached while paused is in its final state.
    expect(move(playback, deck, -1, true)).toEqual({
      cardIndex: 1,
      tick: 3,
      started: true,
      entrancesSkipped: true,
    });
    expect(move(playback, deck, 1, true)).toEqual({
      cardIndex: 0,
      tick: 2,
      started: false,
      entrancesSkipped: true,
    });
    expect(goToCard(0, deck, true)).toEqual({
      cardIndex: 0,
      tick: 2,
      started: true,
      entrancesSkipped: true,
    });
  });
});
