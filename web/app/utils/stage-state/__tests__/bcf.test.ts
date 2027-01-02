import {
  Challenge,
  ChallengeType,
  DataSource,
  Event,
  EventType,
  Maze,
  NpcId,
  RoomNpcType,
  SkillLevel,
  Stage,
} from '@blert/common';

import { toBcf } from '../bcf';
import { buildEventMaps } from '../event-maps';
import { computeNpcState } from '../npc-state';
import { computePlayerState } from '../player-state';

const SOTETSEG_ROOM_ID = 1;

function playerUpdate(tick: number, name: string, offCooldownTick = 0): Event {
  return {
    tick,
    type: EventType.PLAYER_UPDATE,
    stage: Stage.TOB_SOTETSEG,
    xCoord: 0,
    yCoord: 0,
    player: {
      source: DataSource.PRIMARY,
      name,
      offCooldownTick,
      prayerSet: 0,
    },
  } as Event;
}

function sotetsegUpdate(tick: number, id: NpcId): Event {
  return {
    tick,
    type: EventType.NPC_UPDATE,
    stage: Stage.TOB_SOTETSEG,
    xCoord: 0,
    yCoord: 0,
    npc: {
      roomId: SOTETSEG_ROOM_ID,
      id,
      hitpoints: new SkillLevel(100, 100).toRaw(),
      prayers: 0,
    },
  } as Event;
}

function mazeProc(tick: number, maze: Maze): Event {
  return {
    tick,
    type: EventType.TOB_SOTE_MAZE_PROC,
    stage: Stage.TOB_SOTETSEG,
    xCoord: 0,
    yCoord: 0,
    soteMaze: { maze },
  } as Event;
}

function offCooldownTicks(
  party: string[],
  totalTicks: number,
  events: Event[],
): Record<string, number[]> {
  const [eventsByTick, eventsByType] = buildEventMaps(events);
  const playerState = computePlayerState(
    party,
    totalTicks,
    eventsByTick,
    eventsByType,
  );
  const npcState = computeNpcState(
    {
      [SOTETSEG_ROOM_ID]: {
        type: RoomNpcType.BASIC,
        roomId: SOTETSEG_ROOM_ID,
        spawnNpcId: NpcId.SOTETSEG_REGULAR,
        spawnTick: 0,
        spawnPoint: { x: 0, y: 0 },
        dyingTick: 0,
        deathTick: 0,
        deathPoint: { x: 0, y: 0 },
      },
    },
    totalTicks,
    eventsByTick,
    eventsByType,
  );
  const challenge = {
    type: ChallengeType.TOB,
    party: party.map((username) => ({ username })),
    splits: {},
  } as unknown as Challenge;

  const bcf = toBcf(
    challenge,
    Stage.TOB_SOTETSEG,
    totalTicks,
    eventsByTick,
    eventsByType,
    playerState,
    npcState,
  );
  return Object.fromEntries(
    party.map((name) => [
      name,
      bcf.timeline.ticks
        .filter(({ cells }) =>
          cells.some(
            (cell) =>
              cell.actorId === name &&
              cell.state !== undefined &&
              'offCooldown' in cell.state &&
              cell.state.offCooldown === true,
          ),
        )
        .map(({ tick }) => tick),
    ]),
  );
}

describe('toBcf off cooldown state in Sotetseg mazes', () => {
  const ACTIVE = NpcId.SOTETSEG_REGULAR;
  const IDLE = NpcId.SOTETSEG_IDLE_REGULAR;
  const ticks = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => from + i);

  it('marks everyone when only the underworld runner is visible', () => {
    const events = [
      ...ticks(0, 10).map((t) => playerUpdate(t, 'runner')),
      ...[0, 1, 2, 3, 8, 9].map((t) => playerUpdate(t, 'other')),
      ...[0, 1].map((t) => sotetsegUpdate(t, ACTIVE)),
      mazeProc(2, Maze.MAZE_66),
      ...[2, 3].map((t) => sotetsegUpdate(t, IDLE)),
      ...[8, 9].map((t) => sotetsegUpdate(t, ACTIVE)),
    ];

    expect(offCooldownTicks(['runner', 'other'], 10, events)).toEqual({
      runner: ticks(0, 10),
      other: ticks(0, 10),
    });
  });

  it('marks a missing runner until they return', () => {
    const events = [
      // The runner only reappears the tick after Sotetseg becomes active.
      ...[0, 1, 2, 9].map((t) => playerUpdate(t, 'runner')),
      ...ticks(0, 10).map((t) => playerUpdate(t, 'other')),
      ...[0, 1].map((t) => sotetsegUpdate(t, ACTIVE)),
      mazeProc(2, Maze.MAZE_33),
      ...ticks(2, 8).map((t) => sotetsegUpdate(t, IDLE)),
      ...[8, 9].map((t) => sotetsegUpdate(t, ACTIVE)),
    ];

    expect(offCooldownTicks(['runner', 'other'], 10, events)).toEqual({
      runner: ticks(0, 10),
      other: ticks(0, 10),
    });
  });

  it('waits for the last known cooldown of a missing player', () => {
    const events = [
      ...[0, 1, 2].map((t) => playerUpdate(t, 'runner', 5)),
      ...[0, 1].map((t) => sotetsegUpdate(t, ACTIVE)),
      mazeProc(2, Maze.MAZE_66),
      ...ticks(2, 8).map((t) => sotetsegUpdate(t, IDLE)),
    ];

    expect(offCooldownTicks(['runner'], 8, events)).toEqual({
      runner: [5, 6, 7],
    });
  });

  it('does not mark missing players outside of a maze', () => {
    const events = [
      ...[0, 1, 5].map((t) => playerUpdate(t, 'player')),
      ...ticks(0, 6).map((t) => sotetsegUpdate(t, ACTIVE)),
    ];

    expect(offCooldownTicks(['player'], 6, events)).toEqual({
      player: [0, 1, 5],
    });
  });

  it('does not mark party members who were never seen', () => {
    const events = [
      ...ticks(0, 4).map((t) => playerUpdate(t, 'player')),
      mazeProc(1, Maze.MAZE_66),
      ...ticks(1, 4).map((t) => sotetsegUpdate(t, IDLE)),
    ];

    expect(offCooldownTicks(['player', 'absent'], 4, events)).toEqual({
      player: [0, 1, 2, 3],
      absent: [],
    });
  });
});
