import {
  ChallengeMode,
  ChallengeStatus,
  ChallengeType,
  EventType,
  NameChangeKind,
  NameChangeStatus,
  NpcAttack,
  NpcId,
  PrimaryMeleeGear,
  SessionStatus,
  SplitType,
  Stage,
  normalizeRsn,
} from '@blert/common';
import {
  Event as EventProto,
  NpcAttackMap,
  StageMap,
} from '@blert/common/generated/event_pb';

import {
  aggregateChallenges,
  findBestSplitTimes,
  findChallenges,
  loadChallenge,
  loadEventsForStage,
  loadPlayerWithStats,
  loadSessionWithStats,
} from '@/actions/challenge';
import { getNameChanges } from '@/actions/change-name';
import dataRepository from '@/actions/data-repository';
import { sql } from '@/actions/db';
import { suggestPlayers } from '@/actions/suggest';

jest.mock('@/actions/users', () => ({
  getSignedInUserId: jest.fn(),
}));

const SESSION_UUID = '61616161-6161-6161-6161-616161616161';
const CHALLENGE_UUID = '62626262-6262-6262-6262-626262626262';

const START_TIME = new Date('2026-12-07T12:00:00Z');
const FINISH_TIME = new Date('2026-12-07T12:20:00Z');
const NAME_CHANGE_TIME = new Date('2026-12-07T14:00:00Z');

const VERZIK_ROOM_ID = 47;

type Proto<T> = T[keyof T];

function verzikEvent(type: EventType, tick: number): EventProto {
  const event = new EventProto();
  event.setType(type as Proto<EventProto.TypeMap>);
  event.setStage(Stage.TOB_VERZIK as Proto<StageMap>);
  event.setTick(tick);
  event.setXCoord(3166);
  event.setYCoord(4312);
  return event;
}

function verzikBounce(tick: number, target: string): EventProto[] {
  const npc = new EventProto.Npc();
  npc.setId(NpcId.VERZIK_P2_REGULAR);
  npc.setRoomId(VERZIK_ROOM_ID);
  const npcAttack = new EventProto.NpcAttacked();
  npcAttack.setAttack(NpcAttack.TOB_VERZIK_P2_BOUNCE as Proto<NpcAttackMap>);
  npcAttack.setTarget(target);
  const attack = verzikEvent(EventType.NPC_ATTACK, tick);
  attack.setNpc(npc);
  attack.setNpcAttack(npcAttack);

  const bounce = new EventProto.VerzikBounce();
  bounce.setNpcAttackTick(tick);
  bounce.setPlayersInRange(1);
  bounce.setPlayersNotInRange(1);
  bounce.setBouncedPlayer(target);
  const bounced = verzikEvent(EventType.TOB_VERZIK_BOUNCE, tick);
  bounced.setVerzikBounce(bounce);

  return [attack, bounced];
}

describe('anonymized players', () => {
  beforeEach(async () => {
    const [sacolyn, tobDataEgirl] = await sql<{ id: number }[]>`
      INSERT INTO players ${sql([
        {
          username: 'Sacolyn',
          normalized_username: normalizeRsn('Sacolyn'),
          anonymized: false,
        },
        {
          username: 'versik mele',
          normalized_username: normalizeRsn('versik mele'),
          anonymized: true,
        },
      ])} RETURNING id
    `;

    const [{ id: sessionId }] = await sql<{ id: number }[]>`
      INSERT INTO challenge_sessions ${sql({
        uuid: SESSION_UUID,
        challenge_type: ChallengeType.TOB,
        challenge_mode: ChallengeMode.TOB_REGULAR,
        scale: 2,
        party_hash: 'party-sacolyn-tobdataegirl',
        start_time: START_TIME,
        end_time: FINISH_TIME,
        status: SessionStatus.COMPLETED,
      })} RETURNING id
    `;

    const [{ id: challengeId }] = await sql<{ id: number }[]>`
      INSERT INTO challenges ${sql({
        session_id: sessionId,
        uuid: CHALLENGE_UUID,
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        status: ChallengeStatus.COMPLETED,
        stage: Stage.TOB_VERZIK,
        start_time: START_TIME,
        finish_time: FINISH_TIME,
        scale: 2,
        challenge_ticks: 1850,
        overall_ticks: 2200,
        total_deaths: 1,
      })} RETURNING id
    `;

    await sql`
      INSERT INTO challenge_players ${sql(
        [
          {
            challenge_id: challengeId,
            player_id: sacolyn.id,
            username: 'versik mele',
            orb: 0,
            primary_gear: PrimaryMeleeGear.TORVA,
            stage_deaths: [],
          },
          {
            challenge_id: challengeId,
            player_id: tobDataEgirl.id,
            username: 'TobDataEgirl',
            orb: 1,
            primary_gear: PrimaryMeleeGear.BLORVA,
            stage_deaths: [Stage.TOB_VERZIK],
          },
        ],
        [
          'challenge_id',
          'player_id',
          'username',
          'orb',
          'primary_gear',
          'stage_deaths',
        ],
      )}
    `;

    await sql`
      INSERT INTO tob_challenge_stats ${sql({
        challenge_id: challengeId,
        verzik_deaths: 1,
      })}
    `;

    const [{ id: splitId }] = await sql<{ id: number }[]>`
      INSERT INTO challenge_splits ${sql({
        challenge_id: challengeId,
        type: SplitType.TOB_REG_CHALLENGE,
        scale: 2,
        ticks: 1850,
        accurate: true,
      })} RETURNING id
    `;

    await sql`
      INSERT INTO personal_best_history ${sql(
        [sacolyn.id, tobDataEgirl.id].map((playerId) => ({
          player_id: playerId,
          challenge_split_id: splitId,
          created_at: FINISH_TIME,
        })),
      )}
    `;

    await sql`
      INSERT INTO name_changes ${sql(
        [
          { playerId: sacolyn.id, oldName: 'versik mele', newName: 'Sacolyn' },
          {
            playerId: tobDataEgirl.id,
            oldName: 'TobDataEgirl',
            newName: 'versik mele',
          },
        ].map(({ playerId, oldName, newName }) => ({
          player_id: playerId,
          old_name: oldName,
          new_name: newName,
          status: NameChangeStatus.ACCEPTED,
          submitted_at: NAME_CHANGE_TIME,
          processed_at: NAME_CHANGE_TIME,
          effective_from: NAME_CHANGE_TIME,
        })),
      )}
    `;

    await dataRepository.saveTobChallengeData(CHALLENGE_UUID, {
      maiden: null,
      bloat: null,
      nylocas: null,
      sotetseg: {
        stage: Stage.TOB_SOTETSEG,
        ticksLost: 0,
        deaths: [],
        npcs: {},
        maze1Pivots: [],
        maze2Pivots: [],
        maze1Chosen: 'TobDataEgirl',
        maze2Chosen: 'versik mele',
      },
      xarpus: null,
      verzik: {
        stage: Stage.TOB_VERZIK,
        ticksLost: 0,
        deaths: ['TobDataEgirl'],
        npcs: {},
        redsSpawnCount: 1,
      },
    });

    const death = verzikEvent(EventType.PLAYER_DEATH, 502);
    const player = new EventProto.Player();
    player.setName('TobDataEgirl');
    death.setPlayer(player);

    await dataRepository.saveProtoStageEvents(
      CHALLENGE_UUID,
      Stage.TOB_VERZIK,
      ['versik mele', 'TobDataEgirl'],
      [
        ...verzikBounce(211, 'versik mele'),
        ...verzikBounce(235, 'TobDataEgirl'),
        death,
      ],
    );
  });

  afterEach(async () => {
    await sql`DELETE FROM name_changes`;
    await sql`DELETE FROM personal_best_history`;
    await sql`DELETE FROM challenge_splits`;
    await sql`DELETE FROM tob_challenge_stats`;
    await sql`DELETE FROM challenge_players`;
    await sql`DELETE FROM challenges`;
    await sql`DELETE FROM challenge_sessions`;
    await sql`DELETE FROM players`;
    await dataRepository.deleteChallenge(CHALLENGE_UUID);
  });

  afterAll(async () => {
    await sql.end();
  });

  it('replaces a flagged player with a placeholder and hides them from lookups', async () => {
    const party = [
      {
        username: 'versik mele',
        currentUsername: 'Sacolyn',
        primaryGear: PrimaryMeleeGear.TORVA,
        deaths: [],
      },
      {
        username: 'Player#2',
        currentUsername: 'Player#2',
        primaryGear: PrimaryMeleeGear.BLORVA,
        deaths: [Stage.TOB_VERZIK],
      },
    ];
    const overview = {
      uuid: CHALLENGE_UUID,
      sessionUuid: SESSION_UUID,
      type: ChallengeType.TOB,
      startTime: START_TIME,
      finishTime: FINISH_TIME,
      status: ChallengeStatus.COMPLETED,
      stage: Stage.TOB_VERZIK,
      mode: ChallengeMode.TOB_REGULAR,
      scale: 2,
      challengeTicks: 1850,
      overallTicks: 2200,
      totalDeaths: 1,
      party,
    };
    const tobStats = {
      maidenDeaths: 0,
      maidenFullLeaks: null,
      maidenScuffedSpawns: false,
      bloatDeaths: 0,
      bloatFirstDownHpPercent: null,
      bloatDownCount: null,
      nylocasDeaths: 0,
      nylocasPreCapStalls: null,
      nylocasPostCapStalls: null,
      nylocasStalls: null,
      nylocasMageSplits: 0,
      nylocasRangedSplits: 0,
      nylocasMeleeSplits: 0,
      nylocasBossMage: 0,
      nylocasBossRanged: 0,
      nylocasBossMelee: 0,
      sotetsegDeaths: 0,
      xarpusDeaths: 0,
      xarpusHealing: null,
      verzikDeaths: 1,
      verzikRedsCount: null,
      verzikBounces: null,
    };

    expect(await loadChallenge(ChallengeType.TOB, CHALLENGE_UUID)).toEqual({
      ...overview,
      splits: { [SplitType.TOB_CHALLENGE]: 1850 },
      tobRooms: {
        maiden: null,
        bloat: null,
        nylocas: null,
        sotetseg: {
          stage: Stage.TOB_SOTETSEG,
          ticksLost: 0,
          deaths: [],
          npcs: {},
          maze1Pivots: [],
          maze2Pivots: [],
          maze1Chosen: 'Player#2',
          maze2Chosen: 'versik mele',
        },
        xarpus: null,
        verzik: {
          stage: Stage.TOB_VERZIK,
          ticksLost: 0,
          deaths: ['Player#2'],
          npcs: {},
          redsSpawnCount: 1,
        },
      },
      tobStats,
    });

    const bounce = (tick: number, target: string) => [
      {
        type: EventType.NPC_ATTACK,
        stage: Stage.TOB_VERZIK,
        tick,
        xCoord: 3166,
        yCoord: 4312,
        npc: { id: NpcId.VERZIK_P2_REGULAR, roomId: VERZIK_ROOM_ID },
        npcAttack: { attack: NpcAttack.TOB_VERZIK_P2_BOUNCE, target },
      },
      {
        type: EventType.TOB_VERZIK_BOUNCE,
        stage: Stage.TOB_VERZIK,
        tick,
        xCoord: 3166,
        yCoord: 4312,
        verzikBounce: {
          npcAttackTick: tick,
          playersInRange: 1,
          playersNotInRange: 1,
          bouncedPlayer: target,
        },
      },
    ];
    expect(await loadEventsForStage(CHALLENGE_UUID, Stage.TOB_VERZIK)).toEqual([
      ...bounce(211, 'versik mele'),
      ...bounce(235, 'Player#2'),
      {
        type: EventType.PLAYER_DEATH,
        stage: Stage.TOB_VERZIK,
        tick: 502,
        xCoord: 3166,
        yCoord: 4312,
        player: { name: 'Player#2' },
      },
    ]);

    expect(await findChallenges(10, { uuid: [CHALLENGE_UUID] })).toEqual([
      [overview],
      null,
    ]);
    expect(await findChallenges(10, { party: ['Sacolyn'] })).toEqual([
      [overview],
      null,
    ]);
    expect(await findChallenges(10, { party: ['versik mele'] })).toEqual([
      [],
      null,
    ]);

    expect(await loadSessionWithStats(SESSION_UUID)).toEqual({
      uuid: SESSION_UUID,
      challengeType: ChallengeType.TOB,
      challengeMode: ChallengeMode.TOB_REGULAR,
      scale: 2,
      startTime: START_TIME,
      endTime: FINISH_TIME,
      status: SessionStatus.COMPLETED,
      party: ['versik mele', 'Player#2'],
      challenges: [
        {
          uuid: CHALLENGE_UUID,
          type: ChallengeType.TOB,
          status: ChallengeStatus.COMPLETED,
          mode: ChallengeMode.TOB_REGULAR,
          stage: Stage.TOB_VERZIK,
          scale: 2,
          startTime: START_TIME,
          finishTime: FINISH_TIME,
          challengeTicks: 1850,
          overallTicks: 2200,
          totalDeaths: 1,
          party,
          splits: {
            [SplitType.TOB_REG_CHALLENGE]: { ticks: 1850, accurate: true },
          },
          personalBests: [
            {
              player: 'versik mele',
              type: SplitType.TOB_REG_CHALLENGE,
              ticks: 1850,
            },
          ],
          tobStats: { ...tobStats, downs: [] },
        },
      ],
      stats: {
        challenges: 1,
        completions: 1,
        wipes: 0,
        resets: 0,
        deaths: 1,
        completionRate: 100,
        minCompletionTicks: 1850,
        maxCompletionTicks: 1850,
        avgCompletionTicks: 1850,
        personalBests: 1,
      },
      playerStats: [
        {
          username: 'versik mele',
          deaths: 0,
          deathsByStage: {},
          personalBests: [{ type: SplitType.TOB_REG_CHALLENGE, ticks: 1850 }],
        },
        {
          username: 'Player#2',
          deaths: 1,
          deathsByStage: { [Stage.TOB_VERZIK]: 1 },
          personalBests: [],
        },
      ],
    });

    expect(
      await findBestSplitTimes([SplitType.TOB_REG_CHALLENGE], 2, 10),
    ).toEqual({
      [SplitType.TOB_REG_CHALLENGE]: [
        {
          uuid: CHALLENGE_UUID,
          date: START_TIME,
          ticks: 1850,
          party: [
            { username: 'versik mele', currentUsername: 'Sacolyn' },
            { username: 'Player#2', currentUsername: 'Player#2' },
          ],
          splitType: SplitType.TOB_REG_CHALLENGE,
          scale: 2,
          tieCount: 0,
        },
      ],
    });

    expect(
      await aggregateChallenges({}, { '*': { type: 'count' } }, {}, 'username'),
    ).toEqual({ Sacolyn: { '*': { count: 1 } } });

    expect(await loadPlayerWithStats('versik mele')).toBeNull();
    expect(await suggestPlayers('versik mele', 10)).toEqual({
      query: 'versik mele',
      results: [],
    });

    const nameChanges = await getNameChanges(null);
    expect(nameChanges).toEqual({
      changes: [
        {
          id: expect.any(Number),
          oldName: 'versik mele',
          newName: 'Sacolyn',
          status: NameChangeStatus.ACCEPTED,
          submittedAt: NAME_CHANGE_TIME,
          processedAt: NAME_CHANGE_TIME,
          kind: NameChangeKind.STANDARD,
          effectiveFrom: NAME_CHANGE_TIME,
          effectiveTo: null,
          sequenceId: null,
        },
      ],
      nextCursor: null,
      total: 1,
    });
  });
});
