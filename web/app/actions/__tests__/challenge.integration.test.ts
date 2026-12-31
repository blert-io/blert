import {
  ChallengeMode,
  ChallengeStatus,
  ChallengeType,
  Handicap,
  SplitType,
  Stage,
  SessionStatus,
  normalizeRsn,
} from '@blert/common';
import { ChallengeData } from '@blert/common/generated/challenge_storage_pb';

import {
  aggregateChallenges,
  aggregateSessions,
  countUniquePlayers,
  findChallenges,
  getPlayerStatsHistory,
  getTfaReachedByStage,
  getTotalDeathsByStage,
  loadChallenge,
  loadPbsForPlayer,
  loadPlayerWithStats,
  loadSessionsPage,
  loadSessionWithStats,
  PlayerWithStats,
  SessionQuery,
} from '@/actions/challenge';
import dataRepository from '@/actions/data-repository';
import { sql } from '@/actions/db';
import { InvalidQueryError } from '@/actions/errors';
import { parseChallengeQuery } from '@/api/v1/challenges/query';

afterAll(async () => {
  await sql.end();
});

describe('sessions', () => {
  let playerIds: number[];
  let sessionIds: number[];
  const partyHash1 = 'party-a-b';
  const partyHash2 = 'party-a-b-c';
  const partyHash3 = 'party-a';

  beforeEach(async () => {
    const players = [
      { username: 'PlayerA', normalized_username: normalizeRsn('PlayerA') },
      { username: 'PlayerB', normalized_username: normalizeRsn('PlayerB') },
      { username: 'PlayerC', normalized_username: normalizeRsn('PlayerC') },
    ];
    const playerResults = await sql`
      INSERT INTO players ${sql(players, ['username', 'normalized_username'])} RETURNING id
    `;
    playerIds = playerResults.map((p) => p.id);

    const sessions = [
      // 0: ToB duo, completed, 1hr duration
      {
        uuid: '11111111-1111-1111-1111-111111111111',
        challenge_type: ChallengeType.TOB,
        challenge_mode: ChallengeMode.TOB_REGULAR,
        scale: 2,
        party_hash: partyHash1,
        start_time: new Date('2024-01-01T10:00:00Z'),
        end_time: new Date('2024-01-01T11:00:00Z'),
        status: SessionStatus.COMPLETED,
      },
      // 1: ToB trio, active, 15min duration
      {
        uuid: '22222222-2222-2222-2222-222222222222',
        challenge_type: ChallengeType.TOB,
        challenge_mode: ChallengeMode.TOB_HARD,
        scale: 3,
        party_hash: partyHash2,
        start_time: new Date('2024-01-02T12:00:00Z'),
        end_time: new Date('2024-01-02T12:15:00Z'),
        status: SessionStatus.ACTIVE,
      },
      // 2: Colosseum solo, completed, 30min duration
      {
        uuid: '33333333-3333-3333-3333-333333333333',
        challenge_type: ChallengeType.COLOSSEUM,
        challenge_mode: ChallengeMode.NO_MODE,
        scale: 1,
        party_hash: partyHash3,
        start_time: new Date('2024-01-03T15:00:00Z'),
        end_time: new Date('2024-01-03T15:30:00Z'),
        status: SessionStatus.COMPLETED,
      },
      // 3: ToB duo (same party as 0), wiped, 45min duration
      {
        uuid: '44444444-4444-4444-4444-444444444444',
        challenge_type: ChallengeType.TOB,
        challenge_mode: ChallengeMode.TOB_REGULAR,
        scale: 2,
        party_hash: partyHash1,
        start_time: new Date('2024-01-04T10:00:00Z'),
        end_time: new Date('2024-01-04T10:45:00Z'),
        status: SessionStatus.COMPLETED,
      },
      // 4: Hidden session
      {
        uuid: '55555555-5555-5555-5555-555555555555',
        challenge_type: ChallengeType.TOB,
        challenge_mode: ChallengeMode.TOB_REGULAR,
        scale: 2,
        party_hash: partyHash1,
        start_time: new Date('2024-01-05T10:00:00Z'),
        end_time: new Date('2024-01-05T11:00:00Z'),
        status: SessionStatus.HIDDEN,
      },
    ];
    const sessionResults = await sql<[{ id: number }]>`
      INSERT INTO challenge_sessions ${sql(sessions)} RETURNING id
    `;
    sessionIds = sessionResults.map((s) => s.id);

    const challenges = [
      // Session 0: 2 completed
      {
        session_id: sessionIds[0],
        uuid: '11111111-1111-1111-1111-111111111111',
        type: ChallengeType.TOB,
        status: ChallengeStatus.COMPLETED,
        start_time: new Date(),
        scale: 2,
      },
      {
        session_id: sessionIds[0],
        uuid: '22222222-2222-2222-2222-222222222222',
        type: ChallengeType.TOB,
        status: ChallengeStatus.COMPLETED,
        start_time: new Date(),
        scale: 2,
      },
      // Session 1: 1 completed, 1 wiped
      {
        session_id: sessionIds[1],
        uuid: '33333333-3333-3333-3333-333333333333',
        type: ChallengeType.TOB,
        status: ChallengeStatus.COMPLETED,
        start_time: new Date(),
        scale: 3,
      },
      {
        session_id: sessionIds[1],
        uuid: '44444444-4444-4444-4444-444444444444',
        type: ChallengeType.TOB,
        status: ChallengeStatus.WIPED,
        start_time: new Date(),
        scale: 3,
      },
      // Session 2: 1 completed
      {
        session_id: sessionIds[2],
        uuid: '55555555-5555-5555-5555-555555555555',
        type: ChallengeType.COLOSSEUM,
        status: ChallengeStatus.COMPLETED,
        start_time: new Date(),
        scale: 1,
      },
      // Session 3: 1 wiped, 1 abandoned (not counted)
      {
        session_id: sessionIds[3],
        uuid: '66666666-6666-6666-6666-666666666666',
        type: ChallengeType.TOB,
        status: ChallengeStatus.ABANDONED,
        start_time: new Date(),
        scale: 2,
      },
      {
        session_id: sessionIds[3],
        uuid: '77777777-7777-7777-7777-777777777777',
        type: ChallengeType.TOB,
        status: ChallengeStatus.WIPED,
        start_time: new Date(),
        scale: 2,
      },
    ];
    const challengeResults = await sql`
      INSERT INTO challenges ${sql(challenges, [
        'session_id',
        'uuid',
        'type',
        'status',
        'start_time',
        'scale',
      ])} RETURNING id
    `;
    const challengeIds = challengeResults.map((c) => c.id);

    const challengePlayers = [
      // Session 0, both challenges
      {
        challenge_id: challengeIds[0],
        player_id: playerIds[0],
        username: 'PlayerA',
        orb: 0,
        primary_gear: 0,
      },
      {
        challenge_id: challengeIds[0],
        player_id: playerIds[1],
        username: 'PlayerB',
        orb: 1,
        primary_gear: 0,
      },
      {
        challenge_id: challengeIds[1],
        player_id: playerIds[0],
        username: 'PlayerA',
        orb: 0,
        primary_gear: 0,
      },
      {
        challenge_id: challengeIds[1],
        player_id: playerIds[1],
        username: 'PlayerB',
        orb: 1,
        primary_gear: 0,
      },
      // Session 1, both challenges
      {
        challenge_id: challengeIds[2],
        player_id: playerIds[0],
        username: 'PlayerA',
        orb: 0,
        primary_gear: 0,
      },
      {
        challenge_id: challengeIds[2],
        player_id: playerIds[1],
        username: 'PlayerB',
        orb: 1,
        primary_gear: 0,
      },
      {
        challenge_id: challengeIds[2],
        player_id: playerIds[2],
        username: 'PlayerC',
        orb: 2,
        primary_gear: 0,
      },
      {
        challenge_id: challengeIds[3],
        player_id: playerIds[0],
        username: 'PlayerA',
        orb: 0,
        primary_gear: 0,
      },
      {
        challenge_id: challengeIds[3],
        player_id: playerIds[1],
        username: 'PlayerB',
        orb: 1,
        primary_gear: 0,
      },
      {
        challenge_id: challengeIds[3],
        player_id: playerIds[2],
        username: 'PlayerC',
        orb: 2,
        primary_gear: 0,
      },
      // Session 2, first challenge
      {
        challenge_id: challengeIds[4],
        player_id: playerIds[0],
        username: 'PlayerA',
        orb: 0,
        primary_gear: 0,
      },
      // Session 3, both challenges (first is abandoned)
      {
        challenge_id: challengeIds[5],
        player_id: playerIds[0],
        username: 'PlayerA',
        orb: 0,
        primary_gear: 0,
      },
      {
        challenge_id: challengeIds[5],
        player_id: playerIds[1],
        username: 'PlayerB',
        orb: 1,
        primary_gear: 0,
      },
      {
        challenge_id: challengeIds[6],
        player_id: playerIds[0],
        username: 'PlayerA',
        orb: 0,
        primary_gear: 0,
      },
      {
        challenge_id: challengeIds[6],
        player_id: playerIds[1],
        username: 'PlayerB',
        orb: 1,
        primary_gear: 0,
      },
    ];
    await sql`
      INSERT INTO challenge_players ${sql(challengePlayers, [
        'challenge_id',
        'player_id',
        'username',
        'orb',
        'primary_gear',
      ])}
    `;
  });

  afterEach(async () => {
    await sql`DELETE FROM challenge_players`;
    await sql`DELETE FROM challenges`;
    await sql`DELETE FROM challenge_sessions`;
    await sql`DELETE FROM players`;
  });

  describe('aggregateSessions', () => {
    describe('basic aggregations', () => {
      it('should aggregate count and duration for all non-hidden sessions', async () => {
        const query: SessionQuery = {};
        const result = await aggregateSessions(query, {
          '*': { type: 'count' },
          duration: [
            { type: 'sum' },
            { type: 'avg' },
            { type: 'min' },
            { type: 'max' },
          ],
          challenges: [{ type: 'sum' }, { type: 'avg' }],
        });

        expect(result).not.toBeNull();
        expect(result!['*'].count).toBe(4);
        // Durations: 3600, 2700, 1800, 900.
        expect(result!.duration.sum).toBe(3600 + 2700 + 1800 + 900);
        expect(result!.duration.avg).toBeCloseTo(
          (3600 + 2700 + 1800 + 900) / 4,
        );
        expect(result!.duration.min).toBe(900);
        expect(result!.duration.max).toBe(3600);
        // Challenges (non-abandoned): 2, 2, 1, 1 -> sum=6, avg=1.5
        expect(result!.challenges.sum).toBe(6);
        expect(result!.challenges.avg).toBe(1.5);
      });

      it('computes percentiles over session duration', async () => {
        const result = await aggregateSessions(
          {},
          {
            duration: [
              { type: 'percentile', value: 25 },
              { type: 'percentile', value: 50 },
              { type: 'percentile', value: 75 },
            ],
          },
        );

        // Non-hidden durations sorted: 900, 1800, 2700, 3600.
        expect(result!.duration.p25).toBeCloseTo(1575);
        expect(result!.duration.p50).toBeCloseTo(2250);
        expect(result!.duration.p75).toBeCloseTo(2925);
      });
    });

    describe('filtering', () => {
      it('should filter by session status', async () => {
        const query: SessionQuery = { status: ['==', SessionStatus.COMPLETED] };
        const result = await aggregateSessions(query, {
          '*': { type: 'count' },
        });
        expect(result!['*'].count).toBe(3);
      });

      it('should filter by challenge type', async () => {
        const query: SessionQuery = { type: ['==', ChallengeType.COLOSSEUM] };
        const result = await aggregateSessions(query, {
          '*': { type: 'count' },
        });
        expect(result!['*'].count).toBe(1);
      });
    });

    describe('grouping', () => {
      it('should group by challenge mode', async () => {
        const query: SessionQuery = {};
        const result = await aggregateSessions(
          query,
          { '*': { type: 'count' } },
          {},
          'mode',
        );

        expect(result).not.toBeNull();
        const regular = ChallengeMode.TOB_REGULAR.toString();
        const hard = ChallengeMode.TOB_HARD.toString();
        const colo = ChallengeMode.NO_MODE.toString();
        expect(result![regular]['*'].count).toBe(2);
        expect(result![hard]['*'].count).toBe(1);
        expect(result![colo]['*'].count).toBe(1);
      });

      it('should group by party and return usernames', async () => {
        const query: SessionQuery = {};
        const result = await aggregateSessions(
          query,
          { '*': { type: 'count' } },
          {},
          'party',
        );

        expect(result).not.toBeNull();
        const party1Usernames = 'PlayerA,PlayerB';
        const party2Usernames = 'PlayerA,PlayerB,PlayerC';
        const party3Usernames = 'PlayerA';

        expect(Object.keys(result!)).toHaveLength(3);
        expect(result![party1Usernames]['*'].count).toBe(2);
        expect(result![party2Usernames]['*'].count).toBe(1);
        expect(result![party3Usernames]['*'].count).toBe(1);
      });

      it('groups by player IDs', async () => {
        // PlayerB renamed from OldNameB to PlayerB.
        const [session] = await sql<[{ id: number }]>`
          INSERT INTO challenge_sessions ${sql({
            uuid: '66666666-6666-6666-6666-666666666666',
            challenge_type: ChallengeType.TOB,
            challenge_mode: ChallengeMode.TOB_REGULAR,
            scale: 2,
            party_hash: partyHash1,
            start_time: new Date('2024-01-06T10:00:00Z'),
            end_time: new Date('2024-01-06T11:00:00Z'),
            status: SessionStatus.COMPLETED,
          })} RETURNING id
        `;
        const [challenge] = await sql<[{ id: number }]>`
          INSERT INTO challenges ${sql({
            session_id: session.id,
            uuid: '88888888-8888-8888-8888-888888888888',
            type: ChallengeType.TOB,
            status: ChallengeStatus.COMPLETED,
            start_time: new Date(),
            scale: 2,
          })} RETURNING id
        `;
        await sql`
          INSERT INTO challenge_players ${sql([
            {
              challenge_id: challenge.id,
              player_id: playerIds[0],
              username: 'PlayerA',
              orb: 0,
              primary_gear: 0,
            },
            {
              challenge_id: challenge.id,
              player_id: playerIds[1],
              username: 'OldNameB',
              orb: 1,
              primary_gear: 0,
            },
          ])}
        `;

        const result = await aggregateSessions(
          {},
          { '*': { type: 'count' } },
          {},
          'party',
        );

        expect(result).not.toBeNull();
        expect(Object.keys(result!)).toHaveLength(3);
        expect(result!['PlayerA,PlayerB']['*'].count).toBe(3);
      });

      it('excludes sessions with no challenges', async () => {
        await sql`
          INSERT INTO challenge_sessions ${sql({
            uuid: '66666666-6666-6666-6666-666666666666',
            challenge_type: ChallengeType.TOB,
            challenge_mode: ChallengeMode.TOB_REGULAR,
            scale: 2,
            party_hash: partyHash1,
            start_time: new Date('2024-01-06T10:00:00Z'),
            end_time: new Date('2024-01-06T12:00:00Z'),
            status: SessionStatus.COMPLETED,
          })}
        `;

        const result = await aggregateSessions(
          {},
          { '*': { type: 'count' } },
          {},
          'party',
        );

        expect(result).not.toBeNull();
        expect(Object.keys(result!)).toHaveLength(3);
        expect(result!['PlayerA,PlayerB']['*'].count).toBe(2);
      });

      it('should group by multiple fields', async () => {
        const query: SessionQuery = {};
        const result = await aggregateSessions(
          query,
          { '*': { type: 'count' } },
          {},
          ['type', 'scale'] as const,
        );

        expect(result).not.toBeNull();
        const tob = ChallengeType.TOB.toString();
        const colo = ChallengeType.COLOSSEUM.toString();

        expect(result![tob]['2']['*'].count).toBe(2);
        expect(result![tob]['3']['*'].count).toBe(1);
        expect(result![colo]['1']['*'].count).toBe(1);
      });
    });

    describe('sorting and limiting', () => {
      it('should sort by an aggregated field', async () => {
        const query: SessionQuery = {};
        const result = await aggregateSessions(
          query,
          { duration: { type: 'max' } },
          { sort: '-duration:max', limit: 2 },
          'scale',
        );

        expect(Object.keys(result!)).toHaveLength(2);
        expect(result!['2'].duration.max).toBe(3600);
        expect(result!['1'].duration.max).toBe(1800);
      });

      it('should limit the number of results deterministically', async () => {
        const query: SessionQuery = {};
        const result = await aggregateSessions(
          query,
          { '*': { type: 'count' } },
          { limit: 2 },
          'scale',
        );

        expect(Object.keys(result!)).toEqual(['1', '2']);
      });
    });
  });

  describe('loadSessionsPage', () => {
    const COMPLETED_2_CHALLENGES = '11111111-1111-1111-1111-111111111111';
    const ACTIVE_2_CHALLENGES = '22222222-2222-2222-2222-222222222222';
    const COMPLETED_1_CHALLENGE = '33333333-3333-3333-3333-333333333333';
    const COMPLETED_1_WIPE_1_ABANDON = '44444444-4444-4444-4444-444444444444';

    describe('challengeCount filter', () => {
      it('returns sessions with exactly N non-abandoned challenges', async () => {
        const page = await loadSessionsPage(20, {
          challengeCount: ['==', 2],
        });
        expect(page.sessions.map((s) => s.uuid)).toEqual([
          ACTIVE_2_CHALLENGES,
          COMPLETED_2_CHALLENGES,
        ]);
        expect(page.total).toBe(2);
        expect(page.remaining).toBe(0);
      });

      it('excludes abandoned challenges from the count', async () => {
        const page = await loadSessionsPage(20, {
          challengeCount: ['==', 1],
        });
        expect(page.sessions.map((s) => s.uuid)).toEqual([
          COMPLETED_1_WIPE_1_ABANDON,
          COMPLETED_1_CHALLENGE,
        ]);
        expect(page.total).toBe(2);
      });

      it('supports greater-than-or-equal', async () => {
        const page = await loadSessionsPage(20, {
          challengeCount: ['>=', 2],
        });
        expect(page.sessions.map((s) => s.uuid)).toEqual([
          ACTIVE_2_CHALLENGES,
          COMPLETED_2_CHALLENGES,
        ]);
      });

      it('supports less-than-or-equal', async () => {
        const page = await loadSessionsPage(20, {
          challengeCount: ['<=', 1],
        });
        expect(page.sessions.map((s) => s.uuid)).toEqual([
          COMPLETED_1_WIPE_1_ABANDON,
          COMPLETED_1_CHALLENGE,
        ]);
      });

      it('supports a half-open range spread', async () => {
        const page = await loadSessionsPage(20, {
          challengeCount: ['range', [1, 3]],
        });
        expect(page.sessions.map((s) => s.uuid)).toEqual([
          ACTIVE_2_CHALLENGES,
          COMPLETED_1_WIPE_1_ABANDON,
          COMPLETED_1_CHALLENGE,
          COMPLETED_2_CHALLENGES,
        ]);
        expect(page.total).toBe(4);
      });

      it('returns no sessions when the count matches nothing', async () => {
        const page = await loadSessionsPage(20, {
          challengeCount: ['>=', 3],
        });
        expect(page.sessions).toEqual([]);
        expect(page.total).toBe(0);
      });

      it('composes with other filters', async () => {
        const page = await loadSessionsPage(20, {
          challengeCount: ['==', 2],
          status: ['==', SessionStatus.COMPLETED],
        });
        expect(page.sessions.map((s) => s.uuid)).toEqual([
          COMPLETED_2_CHALLENGES,
        ]);
        expect(page.total).toBe(1);
      });
    });

    describe('duration filter', () => {
      it('filters by minimum duration in seconds', async () => {
        const page = await loadSessionsPage(20, {
          duration: ['>=', 2700],
        });
        expect(page.sessions.map((s) => s.uuid)).toEqual([
          COMPLETED_1_WIPE_1_ABANDON,
          COMPLETED_2_CHALLENGES,
        ]);
      });

      it('filters by maximum duration', async () => {
        const page = await loadSessionsPage(20, {
          duration: ['<=', 1800],
        });
        expect(page.sessions.map((s) => s.uuid)).toEqual([
          ACTIVE_2_CHALLENGES,
          COMPLETED_1_CHALLENGE,
        ]);
      });

      it('excludes sessions with null end_time', async () => {
        await sql`
          UPDATE challenge_sessions
          SET end_time = NULL
          WHERE uuid = ${ACTIVE_2_CHALLENGES}
        `;
        const page = await loadSessionsPage(20, {
          duration: ['>=', 1],
        });
        expect(page.sessions.map((s) => s.uuid)).not.toContain(
          ACTIVE_2_CHALLENGES,
        );
        expect(page.sessions).toHaveLength(3);
      });

      it('supports a range', async () => {
        const page = await loadSessionsPage(20, {
          duration: ['range', [1800, 3600]],
        });
        expect(page.sessions.map((s) => s.uuid)).toEqual([
          COMPLETED_1_WIPE_1_ABANDON,
          COMPLETED_1_CHALLENGE,
        ]);
      });
    });
  });

  describe('loadSessionWithStats', () => {
    const SESSION_UUID = '11111111-1111-1111-1111-111111111111';
    const CHALLENGE_WITH_DOWNS_UUID = '11111111-1111-1111-1111-111111111111';
    const CHALLENGE_WITHOUT_DOWNS_UUID = '22222222-2222-2222-2222-222222222222';

    let withDownsId: number;
    let withoutDownsId: number;

    beforeEach(async () => {
      const rows = await sql<{ id: number; uuid: string }[]>`
        SELECT id, uuid FROM challenges
        WHERE uuid IN (
          ${CHALLENGE_WITH_DOWNS_UUID},
          ${CHALLENGE_WITHOUT_DOWNS_UUID}
        )
      `;
      const byUuid = new Map(rows.map((r) => [r.uuid, r.id]));
      withDownsId = byUuid.get(CHALLENGE_WITH_DOWNS_UUID)!;
      withoutDownsId = byUuid.get(CHALLENGE_WITHOUT_DOWNS_UUID)!;

      await sql`
        INSERT INTO tob_challenge_stats ${sql([
          { challenge_id: withDownsId, bloat_down_count: 3 },
          { challenge_id: withoutDownsId, bloat_down_count: 0 },
        ])}
      `;

      await sql`
        INSERT INTO bloat_downs ${sql([
          {
            challenge_id: withDownsId,
            down_number: 1,
            down_tick: 40,
            walk_ticks: 40,
            accurate: true,
          },
          {
            challenge_id: withDownsId,
            down_number: 2,
            down_tick: 80,
            walk_ticks: 35,
            accurate: true,
          },
          {
            challenge_id: withDownsId,
            down_number: 3,
            down_tick: 120,
            walk_ticks: 38,
            accurate: false,
          },
        ])}
      `;
    });

    it('attaches bloat downs to the matching challenge', async () => {
      const session = await loadSessionWithStats(SESSION_UUID);
      expect(session).not.toBeNull();
      expect(session!.challenges).toHaveLength(2);

      const withDowns = session!.challenges.find(
        (c) => c.uuid === CHALLENGE_WITH_DOWNS_UUID,
      );
      expect(withDowns).toBeDefined();
      expect(withDowns!.tobStats).toBeDefined();
      expect(withDowns!.tobStats!.bloatDownCount).toBe(3);
      expect(withDowns!.tobStats!.downs).toEqual([
        { downNumber: 1, downTick: 40, walkTicks: 40, accurate: true },
        { downNumber: 2, downTick: 80, walkTicks: 35, accurate: true },
        { downNumber: 3, downTick: 120, walkTicks: 38, accurate: false },
      ]);

      expect(await loadSessionWithStats('$7.89')).toBeNull();
    });

    it('returns an empty downs array for challenges without bloat_downs rows', async () => {
      const session = await loadSessionWithStats(SESSION_UUID);
      const withoutDowns = session!.challenges.find(
        (c) => c.uuid === CHALLENGE_WITHOUT_DOWNS_UUID,
      );

      expect(withoutDowns).toBeDefined();
      expect(withoutDowns!.tobStats).toBeDefined();
      expect(withoutDowns!.tobStats!.bloatDownCount).toBe(0);
      expect(withoutDowns!.tobStats!.downs).toEqual([]);
    });

    it('orders downs by down_number ascending regardless of insertion order', async () => {
      // Add two more rows for the other challenge in reversed order.
      await sql`
        INSERT INTO bloat_downs ${sql([
          {
            challenge_id: withoutDownsId,
            down_number: 2,
            down_tick: 90,
            walk_ticks: 45,
            accurate: true,
          },
          {
            challenge_id: withoutDownsId,
            down_number: 1,
            down_tick: 45,
            walk_ticks: 45,
            accurate: true,
          },
        ])}
      `;

      const session = await loadSessionWithStats(SESSION_UUID);
      const challenge = session!.challenges.find(
        (c) => c.uuid === CHALLENGE_WITHOUT_DOWNS_UUID,
      )!;

      expect(challenge.tobStats!.downs!.map((d) => d.downNumber)).toEqual([
        1, 2,
      ]);
    });
  });
});

describe('challenges', () => {
  let playerIds: number[];
  let sessionId: number;
  let challengeIds: number[];

  beforeEach(async () => {
    const players = [
      { username: 'PlayerA', normalized_username: normalizeRsn('PlayerA') },
      { username: 'PlayerB', normalized_username: normalizeRsn('PlayerB') },
      { username: 'PlayerC', normalized_username: normalizeRsn('PlayerC') },
    ];
    const playerResults = await sql`
      INSERT INTO players ${sql(players, ['username', 'normalized_username'])} RETURNING id
    `;
    playerIds = playerResults.map((p) => p.id);

    [{ id: sessionId }] = await sql<{ id: number }[]>`
      INSERT INTO challenge_sessions ${sql([
        {
          uuid: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          challenge_type: ChallengeType.TOB,
          challenge_mode: ChallengeMode.TOB_REGULAR,
          scale: 2,
          party_hash: 'party-a',
          start_time: new Date('2024-01-01T10:00:00Z'),
          end_time: new Date('2024-01-01T10:30:00Z'),
          status: SessionStatus.COMPLETED,
        },
      ])} RETURNING id
    `;

    // 0: TOB wiped at bloat — PlayerA, PlayerB
    // 1: TOB completed — PlayerA, PlayerB, PlayerC
    // 2: Colosseum completed — PlayerA
    // 3: TOB abandoned — PlayerA, PlayerB (excluded by default)
    const challenges = [
      {
        session_id: sessionId,
        uuid: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        type: ChallengeType.TOB,
        status: ChallengeStatus.WIPED,
        start_time: new Date('2024-01-01T10:00:00Z'),
        scale: 2,
      },
      {
        session_id: sessionId,
        uuid: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
        type: ChallengeType.TOB,
        status: ChallengeStatus.COMPLETED,
        start_time: new Date('2024-01-01T11:00:00Z'),
        scale: 2,
      },
      {
        session_id: sessionId,
        uuid: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
        type: ChallengeType.COLOSSEUM,
        status: ChallengeStatus.COMPLETED,
        start_time: new Date('2024-01-01T12:00:00Z'),
        scale: 1,
      },
      {
        session_id: sessionId,
        uuid: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        type: ChallengeType.TOB,
        status: ChallengeStatus.ABANDONED,
        start_time: new Date('2024-01-01T13:00:00Z'),
        scale: 2,
      },
    ];
    const challengeResults = await sql`
      INSERT INTO challenges ${sql(challenges, ['session_id', 'uuid', 'type', 'status', 'start_time', 'scale'])} RETURNING id
    `;
    challengeIds = challengeResults.map((c) => c.id);

    // Set TOB-specific fields on the first two challenges.
    await sql`
      UPDATE challenges SET
        mode = ${ChallengeMode.TOB_REGULAR},
        stage = ${Stage.TOB_BLOAT},
        finish_time = '2024-01-01T10:10:00Z',
        challenge_ticks = 600,
        overall_ticks = 650,
        total_deaths = 2
      WHERE id = ${challengeIds[0]}
    `;
    await sql`
      UPDATE challenges SET
        mode = ${ChallengeMode.TOB_REGULAR},
        stage = ${Stage.TOB_VERZIK},
        finish_time = '2024-01-01T11:20:00Z',
        challenge_ticks = 1200,
        overall_ticks = 1250,
        total_deaths = 0
      WHERE id = ${challengeIds[1]}
    `;

    const cp = (cIdx: number, pIdx: number, username: string) => ({
      challenge_id: challengeIds[cIdx],
      player_id: playerIds[pIdx],
      username,
      orb: pIdx,
      primary_gear: 0,
    });

    await sql`
      INSERT INTO challenge_players ${sql(
        [
          cp(0, 0, 'PlayerA'),
          cp(0, 1, 'PlayerB'),
          cp(1, 0, 'PlayerA'),
          cp(1, 1, 'PlayerB'),
          cp(1, 2, 'PlayerC'),
          cp(2, 0, 'PlayerA'),
          cp(3, 0, 'PlayerA'),
          cp(3, 1, 'PlayerB'),
        ],
        ['challenge_id', 'player_id', 'username', 'orb', 'primary_gear'],
      )}
    `;
  });

  afterEach(async () => {
    await sql`DELETE FROM bloat_downs`;
    await sql`DELETE FROM tob_challenge_stats`;
    await sql`DELETE FROM challenge_players`;
    await sql`DELETE FROM challenges`;
    await sql`DELETE FROM challenge_sessions`;
    await sql`DELETE FROM players`;
  });

  describe('findChallenges', () => {
    describe('status filter', () => {
      it('excludes abandoned challenges by default', async () => {
        const [challenges] = await findChallenges(10, {});
        expect(challenges.map((c) => c.uuid).sort()).toEqual([
          'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
          'cccccccc-cccc-cccc-cccc-cccccccccccc',
          'dddddddd-dddd-dddd-dddd-dddddddddddd',
        ]);
      });

      it('returns only abandoned when status filter selects it', async () => {
        const [challenges] = await findChallenges(10, {
          status: ['==', ChallengeStatus.ABANDONED],
        });
        expect(challenges.map((c) => c.uuid)).toEqual([
          'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        ]);
      });

      it('includes abandoned alongside other statuses via in-list', async () => {
        const [challenges] = await findChallenges(10, {
          status: [
            'in',
            [ChallengeStatus.COMPLETED, ChallengeStatus.ABANDONED],
          ],
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([
          'cccccccc-cccc-cccc-cccc-cccccccccccc',
          'dddddddd-dddd-dddd-dddd-dddddddddddd',
          'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        ]);
      });

      it('includes abandoned challenges requested by UUID', async () => {
        const [challenges] = await findChallenges(null, {
          uuid: [
            'cccccccc-cccc-cccc-cccc-cccccccccccc',
            'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
          ],
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([
          'cccccccc-cccc-cccc-cccc-cccccccccccc',
          'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        ]);
      });
    });

    describe('bloat down filters', () => {
      beforeEach(async () => {
        await sql`
          INSERT INTO tob_challenge_stats ${sql([
            {
              challenge_id: challengeIds[0],
              bloat_down_count: 0,
              bloat_first_down_hp_percent: null,
            },
            {
              challenge_id: challengeIds[1],
              bloat_down_count: 1,
              bloat_first_down_hp_percent: 62.5,
            },
          ])}
        `;

        await sql`
          INSERT INTO bloat_downs ${sql([
            {
              challenge_id: challengeIds[1],
              down_number: 1,
              down_tick: 41,
              walk_ticks: 41,
              accurate: true,
            },
          ])}
        `;
      });

      it('matches zero-down raids for tob.bloatDownCount=eq0', async () => {
        const [challenges] = await findChallenges(10, {
          tob: { bloatDownCount: ['==', 0] },
        });

        expect(challenges).toHaveLength(1);
        expect(challenges[0].uuid).toBe('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
      });

      it('combines persisted down count and bloat down filters', async () => {
        const [challenges] = await findChallenges(10, {
          tob: {
            bloatDowns: new Map([[1, ['==', 41]]]),
            bloatDownCount: ['==', 1],
          },
        });

        expect(challenges).toHaveLength(1);
        expect(challenges[0].uuid).toBe('cccccccc-cccc-cccc-cccc-cccccccccccc');
      });

      it('matches the first down HP by a fractional threshold', async () => {
        const [atOrAbove] = await findChallenges(10, {
          tob: { bloatFirstDownHpPercent: ['>=', 62.5] },
        });
        expect(atOrAbove.map((c) => c.uuid)).toEqual([
          'cccccccc-cccc-cccc-cccc-cccccccccccc',
        ]);

        const [below] = await findChallenges(10, {
          tob: { bloatFirstDownHpPercent: ['<', 62.5] },
        });
        expect(below).toEqual([]);
      });

      it('pages the first down HP sort past a fractional cursor', async () => {
        const [after] = await findChallenges(
          10,
          parseChallengeQuery({
            sort: '+tob:bloatFirstDownHpPercent',
            after: '62.5',
          }),
        );
        expect(after.map((c) => c.uuid).sort()).toEqual([
          'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
          'dddddddd-dddd-dddd-dddd-dddddddddddd',
        ]);

        const [before] = await findChallenges(
          10,
          parseChallengeQuery({
            sort: '-tob:bloatFirstDownHpPercent',
            before: '62.5',
          }),
        );
        expect(before).toEqual([]);
      });
    });

    describe('xarpus healing filter', () => {
      beforeEach(async () => {
        await sql`
          INSERT INTO tob_challenge_stats ${sql([
            { challenge_id: challengeIds[0], xarpus_healing: 50 },
            { challenge_id: challengeIds[1], xarpus_healing: 200 },
          ])}
        `;
      });

      it('matches challenges above a threshold', async () => {
        const [challenges] = await findChallenges(10, {
          tob: { xarpusHealing: ['>', 100] },
        });

        expect(challenges.map((c) => c.uuid)).toEqual([
          'cccccccc-cccc-cccc-cccc-cccccccccccc',
        ]);
      });

      it('matches challenges below a threshold', async () => {
        const [challenges] = await findChallenges(10, {
          tob: { xarpusHealing: ['<=', 50] },
        });

        expect(challenges.map((c) => c.uuid)).toEqual([
          'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        ]);
      });

      it('excludes challenges without a tob_challenge_stats row', async () => {
        // dddd is Colosseum and has no row; it should never match a tob filter.
        const [challenges] = await findChallenges(10, {
          tob: { xarpusHealing: ['>=', 0] },
        });

        expect(challenges.map((c) => c.uuid).sort()).toEqual([
          'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
          'cccccccc-cccc-cccc-cccc-cccccccccccc',
        ]);
      });
    });

    describe('tfa route filters', () => {
      const BORK_MOIA_XARTH = 'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1';
      const EZEKIEL = 'a2a2a2a2-a2a2-a2a2-a2a2-a2a2a2a2a2a2';
      const EZEKIEL_DREADNOTH = 'a3a3a3a3-a3a3-a3a3-a3a3-a3a3a3a3a3a3';
      const NO_ROUTE = 'a4a4a4a4-a4a4-a4a4-a4a4-a4a4a4a4a4a4';

      beforeEach(async () => {
        const raids: [string, ChallengeStatus, Stage, number | null][] = [
          [BORK_MOIA_XARTH, ChallengeStatus.COMPLETED, Stage.TFA_OCELLUS, 5],
          [EZEKIEL, ChallengeStatus.WIPED, Stage.TFA_EZEKIEL, 0],
          [EZEKIEL_DREADNOTH, ChallengeStatus.WIPED, Stage.TFA_DAGONHAI, 2],
          [NO_ROUTE, ChallengeStatus.WIPED, Stage.TFA_OCELLUS, null],
        ];

        const rows = await sql`
          INSERT INTO challenges ${sql(
            raids.map(([uuid, status, stage], i) => ({
              session_id: sessionId,
              uuid,
              type: ChallengeType.TFA,
              status,
              stage,
              start_time: new Date(`2024-01-01T${14 + i}:00:00Z`),
              scale: 4,
            })),
            [
              'session_id',
              'uuid',
              'type',
              'status',
              'stage',
              'start_time',
              'scale',
            ],
          )} RETURNING id
        `;

        await sql`
          INSERT INTO tfa_challenge_stats ${sql(
            raids.map(([, , , route], i) => ({
              challenge_id: rows[i].id,
              route,
            })),
            ['challenge_id', 'route'],
          )}
        `;

        await sql`
          INSERT INTO challenges ${sql({
            session_id: sessionId,
            uuid: 'a5a5a5a5-a5a5-a5a5-a5a5-a5a5a5a5a5a5',
            type: ChallengeType.COLOSSEUM,
            status: ChallengeStatus.WIPED,
            stage: Stage.COLOSSEUM_WAVE_12,
            start_time: new Date('2024-01-01T18:00:00Z'),
            scale: 1,
          })}
        `;
      });

      it('matches the left boss only in raids that reached its row', async () => {
        const [challenges] = await findChallenges(10, {
          tfa: { route: [Stage.TFA_MOIA] },
        });
        expect(challenges.map((c) => c.uuid)).toEqual([BORK_MOIA_XARTH]);
      });

      it('matches the right boss by its route bit', async () => {
        const [challenges] = await findChallenges(10, {
          tfa: { route: [Stage.TFA_EZEKIEL, Stage.TFA_DREADNOTH] },
        });
        expect(challenges.map((c) => c.uuid)).toEqual([EZEKIEL_DREADNOTH]);
      });

      it('matches a full route, and never matches a raid without a route', async () => {
        const [challenges] = await findChallenges(10, {
          tfa: {
            route: [
              Stage.TFA_GUARDIAN,
              Stage.TFA_BORK,
              Stage.TFA_MOIA,
              Stage.TFA_XARTH,
              Stage.TFA_OCELLUS,
            ],
          },
        });
        expect(challenges.map((c) => c.uuid)).toEqual([BORK_MOIA_XARTH]);
      });

      it('matches every raid that reached Ocellus when only Ocellus is listed', async () => {
        const [challenges] = await findChallenges(10, {
          tfa: { route: [Stage.TFA_OCELLUS] },
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([
          BORK_MOIA_XARTH,
          NO_ROUTE,
        ]);
      });

      it('drops raids that wiped before Ocellus when Ocellus is listed', async () => {
        const [withoutOcellus] = await findChallenges(10, {
          tfa: { route: [Stage.TFA_EZEKIEL] },
        });
        expect(withoutOcellus.map((c) => c.uuid).sort()).toEqual([
          EZEKIEL,
          EZEKIEL_DREADNOTH,
        ]);

        const [withOcellus] = await findChallenges(10, {
          tfa: { route: [Stage.TFA_EZEKIEL, Stage.TFA_OCELLUS] },
        });
        expect(withOcellus).toEqual([]);
      });

      it('still applies an explicit stage filter', async () => {
        const [challenges] = await findChallenges(10, {
          stage: ['==', Stage.TFA_EZEKIEL],
          tfa: { route: [Stage.TFA_EZEKIEL] },
        });
        expect(challenges.map((c) => c.uuid)).toEqual([EZEKIEL]);
      });
    });

    describe('tfa guardian down filters', () => {
      const EZEKIEL = 'b1b1b1b1-b1b1-b1b1-b1b1-b1b1b1b1b1b1';
      const BORK = 'b2b2b2b2-b2b2-b2b2-b2b2-b2b2b2b2b2b2';
      const GUARDIAN_WIPE = 'b3b3b3b3-b3b3-b3b3-b3b3-b3b3b3b3b3b3';
      const NO_DOWN_COUNT = 'b4b4b4b4-b4b4-b4b4-b4b4-b4b4b4b4b4b4';

      beforeEach(async () => {
        const raids = [
          [EZEKIEL, ChallengeStatus.COMPLETED, Stage.TFA_OCELLUS, 6, 3],
          [BORK, ChallengeStatus.COMPLETED, Stage.TFA_OCELLUS, 7, 3],
          [GUARDIAN_WIPE, ChallengeStatus.WIPED, Stage.TFA_GUARDIAN, 0, 1],
          [NO_DOWN_COUNT, ChallengeStatus.WIPED, Stage.TFA_DREADNOTH, 2, null],
        ] as const;

        const rows = await sql`
          INSERT INTO challenges ${sql(
            raids.map(([uuid, status, stage], i) => ({
              session_id: sessionId,
              uuid,
              type: ChallengeType.TFA,
              status,
              stage,
              start_time: new Date(`2024-01-01T${14 + i}:00:00Z`),
              scale: 4,
            })),
            [
              'session_id',
              'uuid',
              'type',
              'status',
              'stage',
              'start_time',
              'scale',
            ],
          )} RETURNING id
        `;

        await sql`
          INSERT INTO tfa_challenge_stats ${sql(
            raids.map(([, , , route, guardianDownCount], i) => ({
              challenge_id: rows[i].id,
              route,
              guardian_down_count: guardianDownCount,
            })),
            ['challenge_id', 'route', 'guardian_down_count'],
          )}
        `;
      });

      it('matches raids by their guardian down count', async () => {
        const [challenges] = await findChallenges(10, {
          tfa: { guardianDownCount: ['==', 3] },
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([EZEKIEL, BORK]);
      });

      it('excludes raids without a guardian down count', async () => {
        const [challenges] = await findChallenges(10, {
          tfa: { guardianDownCount: ['>=', 0] },
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([
          EZEKIEL,
          BORK,
          GUARDIAN_WIPE,
        ]);
      });

      it('combines a guardian down count other filters', async () => {
        const [challenges] = await findChallenges(10, {
          tfa: { route: [Stage.TFA_BORK], guardianDownCount: ['==', 3] },
        });
        expect(challenges.map((c) => c.uuid)).toEqual([BORK]);
      });
    });

    describe('tfa bork stat filters', () => {
      const HITS = 'f1f1f1f1-f1f1-f1f1-f1f1-f1f1f1f1f1f1';
      const MISSES = 'f2f2f2f2-f2f2-f2f2-f2f2-f2f2f2f2f2f2';
      const EZEKIEL = 'f3f3f3f3-f3f3-f3f3-f3f3-f3f3f3f3f3f3';

      beforeEach(async () => {
        const raids = [
          [HITS, 0b001, 0, 3],
          [MISSES, 0b001, 2, 2],
          [EZEKIEL, 0b000, null, null],
        ] as const;

        const rows = await sql`
          INSERT INTO challenges ${sql(
            raids.map(([uuid], i) => ({
              session_id: sessionId,
              uuid,
              type: ChallengeType.TFA,
              status: ChallengeStatus.COMPLETED,
              stage: Stage.TFA_OCELLUS,
              start_time: new Date(`2026-11-21T${14 + i}:00:00Z`),
              scale: 4,
            })),
            [
              'session_id',
              'uuid',
              'type',
              'status',
              'stage',
              'start_time',
              'scale',
            ],
          )} RETURNING id
        `;

        await sql`
          INSERT INTO tfa_challenge_stats ${sql(
            raids.map(([, route, missed, total], i) => ({
              challenge_id: rows[i].id,
              route,
              bork_cannonballs_missed: missed,
              bork_cannonballs_total: total,
            })),
            [
              'challenge_id',
              'route',
              'bork_cannonballs_missed',
              'bork_cannonballs_total',
            ],
          )}
        `;
      });

      it('matches raids by each bork stat', async () => {
        const [missed] = await findChallenges(10, {
          tfa: { borkCannonballsMissed: ['==', 2] },
        });
        expect(missed.map((c) => c.uuid)).toEqual([MISSES]);

        const [total] = await findChallenges(10, {
          tfa: { borkCannonballsTotal: ['==', 3] },
        });
        expect(total.map((c) => c.uuid)).toEqual([HITS]);
      });

      it('excludes raids without bork stats', async () => {
        const [challenges] = await findChallenges(10, {
          tfa: { borkCannonballsTotal: ['>=', 0] },
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([HITS, MISSES]);
      });

      it('sorts by a bork stat with raids without it last', async () => {
        const [descending] = await findChallenges(10, {
          type: ['==', ChallengeType.TFA],
          sort: '-tfa:borkCannonballsTotal#nl',
        });
        expect(descending.map((c) => c.uuid)).toEqual([HITS, MISSES, EZEKIEL]);

        const [ascending] = await findChallenges(10, {
          type: ['==', ChallengeType.TFA],
          sort: '+tfa:borkCannonballsTotal#nl',
        });
        expect(ascending.map((c) => c.uuid)).toEqual([MISSES, HITS, EZEKIEL]);
      });
    });

    describe('tfa moia stat filters', () => {
      const PRE_ENRAGE = 'd1d1d1d1-d1d1-d1d1-d1d1-d1d1d1d1d1d1';
      const POST_ENRAGE = 'd2d2d2d2-d2d2-d2d2-d2d2-d2d2d2d2d2d2';
      const DREADNOTH = 'd3d3d3d3-d3d3-d3d3-d3d3-d3d3d3d3d3d3';

      beforeEach(async () => {
        const raids = [
          [PRE_ENRAGE, 0b000, 6, 4, 3],
          [POST_ENRAGE, 0b000, 2, 10, 1],
          [DREADNOTH, 0b010, null, null, null],
        ] as const;

        const rows = await sql`
          INSERT INTO challenges ${sql(
            raids.map(([uuid], i) => ({
              session_id: sessionId,
              uuid,
              type: ChallengeType.TFA,
              status: ChallengeStatus.COMPLETED,
              stage: Stage.TFA_OCELLUS,
              start_time: new Date(`2026-11-28T${14 + i}:00:00Z`),
              scale: 4,
            })),
            [
              'session_id',
              'uuid',
              'type',
              'status',
              'stage',
              'start_time',
              'scale',
            ],
          )} RETURNING id
        `;

        await sql`
          INSERT INTO tfa_challenge_stats ${sql(
            raids.map(([, route, preEnrage, postEnrage, chants], i) => ({
              challenge_id: rows[i].id,
              route,
              moia_binders_killed_pre_enrage: preEnrage,
              moia_binders_killed_post_enrage: postEnrage,
              moia_chant_count: chants,
            })),
            [
              'challenge_id',
              'route',
              'moia_binders_killed_pre_enrage',
              'moia_binders_killed_post_enrage',
              'moia_chant_count',
            ],
          )}
        `;
      });

      it('matches raids by each moia stat', async () => {
        const [preEnrage] = await findChallenges(10, {
          tfa: { moiaBindersKilledPreEnrage: ['==', 6] },
        });
        expect(preEnrage.map((c) => c.uuid)).toEqual([PRE_ENRAGE]);

        const [postEnrage] = await findChallenges(10, {
          tfa: { moiaBindersKilledPostEnrage: ['==', 10] },
        });
        expect(postEnrage.map((c) => c.uuid)).toEqual([POST_ENRAGE]);

        const [chants] = await findChallenges(10, {
          tfa: { moiaChantCount: ['==', 1] },
        });
        expect(chants.map((c) => c.uuid)).toEqual([POST_ENRAGE]);
      });

      it('excludes raids without moia stats', async () => {
        const [challenges] = await findChallenges(10, {
          tfa: { moiaChantCount: ['>=', 0] },
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([
          PRE_ENRAGE,
          POST_ENRAGE,
        ]);
      });

      it('sorts by each moia stat with raids without it last', async () => {
        const [preEnrage] = await findChallenges(10, {
          type: ['==', ChallengeType.TFA],
          sort: '-tfa:moiaBindersKilledPreEnrage#nl',
        });
        expect(preEnrage.map((c) => c.uuid)).toEqual([
          PRE_ENRAGE,
          POST_ENRAGE,
          DREADNOTH,
        ]);

        const [postEnrage] = await findChallenges(10, {
          type: ['==', ChallengeType.TFA],
          sort: '-tfa:moiaBindersKilledPostEnrage#nl',
        });
        expect(postEnrage.map((c) => c.uuid)).toEqual([
          POST_ENRAGE,
          PRE_ENRAGE,
          DREADNOTH,
        ]);

        const [chants] = await findChallenges(10, {
          type: ['==', ChallengeType.TFA],
          sort: '+tfa:moiaChantCount#nl',
        });
        expect(chants.map((c) => c.uuid)).toEqual([
          POST_ENRAGE,
          PRE_ENRAGE,
          DREADNOTH,
        ]);
      });
    });

    describe('tfa xarth stat filters', () => {
      const LEAKS = 'e1e1e1e1-e1e1-e1e1-e1e1-e1e1e1e1e1e1';
      const NO_LEAKS = 'e2e2e2e2-e2e2-e2e2-e2e2-e2e2e2e2e2e2';
      const DAGONHAI = 'e3e3e3e3-e3e3-e3e3-e3e3-e3e3e3e3e3e3';

      beforeEach(async () => {
        const raids = [
          [LEAKS, 0b100, 3, 1, 2, 4],
          [NO_LEAKS, 0b100, 0, 0, 0, 0],
          [DAGONHAI, 0b000, null, null, null, null],
        ] as const;

        const rows = await sql`
          INSERT INTO challenges ${sql(
            raids.map(([uuid], i) => ({
              session_id: sessionId,
              uuid,
              type: ChallengeType.TFA,
              status: ChallengeStatus.COMPLETED,
              stage: Stage.TFA_OCELLUS,
              start_time: new Date(`2026-11-13T${14 + i}:00:00Z`),
              scale: 4,
            })),
            [
              'session_id',
              'uuid',
              'type',
              'status',
              'stage',
              'start_time',
              'scale',
            ],
          )} RETURNING id
        `;

        await sql`
          INSERT INTO tfa_challenge_stats ${sql(
            raids.map(([, route, leaked, ignored, doused, p2Blasts], i) => ({
              challenge_id: rows[i].id,
              route,
              xarth_corpses_leaked: leaked,
              xarth_corpses_ignored: ignored,
              xarth_corpses_doused: doused,
              xarth_p2_blasts: p2Blasts,
            })),
            [
              'challenge_id',
              'route',
              'xarth_corpses_leaked',
              'xarth_corpses_ignored',
              'xarth_corpses_doused',
              'xarth_p2_blasts',
            ],
          )}
        `;
      });

      it('matches raids by each xarth stat', async () => {
        const [leaked] = await findChallenges(10, {
          tfa: { xarthCorpsesLeaked: ['==', 3] },
        });
        expect(leaked.map((c) => c.uuid)).toEqual([LEAKS]);

        const [ignored] = await findChallenges(10, {
          tfa: { xarthCorpsesIgnored: ['==', 1] },
        });
        expect(ignored.map((c) => c.uuid)).toEqual([LEAKS]);

        const [doused] = await findChallenges(10, {
          tfa: { xarthCorpsesDoused: ['==', 2] },
        });
        expect(doused.map((c) => c.uuid)).toEqual([LEAKS]);

        const [p2Blasts] = await findChallenges(10, {
          tfa: { xarthP2Blasts: ['==', 4] },
        });
        expect(p2Blasts.map((c) => c.uuid)).toEqual([LEAKS]);
      });

      it('excludes raids without xarth stats', async () => {
        const [challenges] = await findChallenges(10, {
          tfa: { xarthCorpsesLeaked: ['>=', 0] },
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([LEAKS, NO_LEAKS]);
      });
    });

    describe('tfa ocellus stat filters', () => {
      const WITH_UNTETHER = 'e4e4e4e4-e4e4-e4e4-e4e4-e4e4e4e4e4e4';
      const WITHOUT_UNTETHER = 'e5e5e5e5-e5e5-e5e5-e5e5-e5e5e5e5e5e5';
      const XARTH = 'e6e6e6e6-e6e6-e6e6-e6e6-e6e6e6e6e6e6';

      beforeEach(async () => {
        const raids = [
          [WITH_UNTETHER, 0b100, 62.5, 1, 2],
          [WITHOUT_UNTETHER, 0b100, 91.25, 0, 0],
          [XARTH, 0b000, null, null, null],
        ] as const;

        const rows = await sql`
          INSERT INTO challenges ${sql(
            raids.map(([uuid], i) => ({
              session_id: sessionId,
              uuid,
              type: ChallengeType.TFA,
              status: ChallengeStatus.COMPLETED,
              stage: Stage.TFA_OCELLUS,
              start_time: new Date(`2026-12-15T${14 + i}:00:00Z`),
              scale: 4,
            })),
            [
              'session_id',
              'uuid',
              'type',
              'status',
              'stage',
              'start_time',
              'scale',
            ],
          )} RETURNING id
        `;

        await sql`
          INSERT INTO tfa_challenge_stats ${sql(
            raids.map(
              (
                [, route, p3StartHpPercent, p3UntetherCount, p4MeleePhases],
                i,
              ) => ({
                challenge_id: rows[i].id,
                route,
                ocellus_p3_start_hp_percent: p3StartHpPercent,
                ocellus_p3_untether_count: p3UntetherCount,
                ocellus_p4_melee_phases: p4MeleePhases,
              }),
            ),
            [
              'challenge_id',
              'route',
              'ocellus_p3_start_hp_percent',
              'ocellus_p3_untether_count',
              'ocellus_p4_melee_phases',
            ],
          )}
        `;
      });

      it('matches raids by each ocellus stat', async () => {
        const [p3StartHp] = await findChallenges(10, {
          tfa: { ocellusP3StartHpPercent: ['<', 70] },
        });
        expect(p3StartHp.map((c) => c.uuid)).toEqual([WITH_UNTETHER]);

        const [untethers] = await findChallenges(10, {
          tfa: { ocellusP3UntetherCount: ['==', 1] },
        });
        expect(untethers.map((c) => c.uuid)).toEqual([WITH_UNTETHER]);

        const [meleePhases] = await findChallenges(10, {
          tfa: { ocellusP4MeleePhases: ['==', 2] },
        });
        expect(meleePhases.map((c) => c.uuid)).toEqual([WITH_UNTETHER]);
      });

      it('excludes raids without ocellus stats', async () => {
        const [challenges] = await findChallenges(10, {
          tfa: { ocellusP3UntetherCount: ['>=', 0] },
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([
          WITH_UNTETHER,
          WITHOUT_UNTETHER,
        ]);
      });
    });

    describe('colosseum handicap filters', () => {
      // dddd: bees III, quartet
      // ffff: quartet, doom I
      // gggg: solarflare I
      // hhhh: no stats row
      const DDDD = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
      const FFFF = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
      const NEIN = '99999999-9999-9999-9999-999999999999';
      const NO_STATS = '88888888-8888-8888-8888-888888888888';

      beforeEach(async () => {
        const extra = [FFFF, NEIN, NO_STATS].map((uuid, i) => ({
          session_id: sessionId,
          uuid,
          type: ChallengeType.COLOSSEUM,
          status: ChallengeStatus.COMPLETED,
          start_time: new Date(`2024-01-01T${14 + i}:00:00Z`),
          scale: 1,
        }));
        const rows = await sql`
          INSERT INTO challenges ${sql(extra, ['session_id', 'uuid', 'type', 'status', 'start_time', 'scale'])} RETURNING id
        `;
        const [ffffId, ggggId, hhhhId] = rows.map((r) => r.id);

        await sql`
          INSERT INTO challenge_players ${sql(
            [challengeIds[2], ffffId, ggggId, hhhhId].map((id) => ({
              challenge_id: id,
              player_id: playerIds[0],
              username: 'PlayerA',
              orb: 0,
              primary_gear: 0,
            })),
            ['challenge_id', 'player_id', 'username', 'orb', 'primary_gear'],
          )}
        `;

        await sql`
          INSERT INTO colosseum_challenge_stats ${sql([
            {
              challenge_id: challengeIds[2],
              handicaps: [
                Handicap.BEES,
                Handicap.BEES,
                Handicap.BEES,
                Handicap.QUARTET,
              ],
            },
            {
              challenge_id: ffffId,
              handicaps: [Handicap.QUARTET, Handicap.DOOM],
            },
            { challenge_id: ggggId, handicaps: [Handicap.SOLARFLARE] },
          ])}
        `;
      });

      it('matches runs that have a handicap', async () => {
        const [challenges] = await findChallenges(10, {
          colosseum: { has: ['==', Handicap.BEES] },
        });
        expect(challenges.map((c) => c.uuid)).toEqual([DDDD]);
      });

      it('excludes runs and rows without states', async () => {
        const [challenges] = await findChallenges(10, {
          colosseum: { has: ['!=', Handicap.BEES] },
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([NEIN, FFFF]);
      });

      it('matches any of a set', async () => {
        const [challenges] = await findChallenges(10, {
          colosseum: { has: ['in', [Handicap.BEES, Handicap.DOOM]] },
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([DDDD, FFFF]);
      });

      it('excludes all of a set', async () => {
        const [challenges] = await findChallenges(10, {
          colosseum: { has: ['nin', [Handicap.BEES, Handicap.DOOM]] },
        });
        expect(challenges.map((c) => c.uuid)).toEqual([NEIN]);
      });

      it('filters by exact level', async () => {
        const [challenges] = await findChallenges(10, {
          colosseum: { levels: new Map([[Handicap.BEES, ['==', 3]]]) },
        });
        expect(challenges.map((c) => c.uuid)).toEqual([DDDD]);
      });

      it('treats level 0 as absent', async () => {
        const [challenges] = await findChallenges(10, {
          colosseum: { levels: new Map([[Handicap.BEES, ['==', 0]]]) },
        });
        expect(challenges.map((c) => c.uuid).sort()).toEqual([NEIN, FFFF]);
      });
    });

    describe('sort by tob:xarpusHealing', () => {
      beforeEach(async () => {
        await sql`
          INSERT INTO tob_challenge_stats ${sql([
            { challenge_id: challengeIds[0], xarpus_healing: 200 },
            { challenge_id: challengeIds[1], xarpus_healing: 50 },
          ])}
        `;
      });

      it('sorts descending with non-tob challenges coming last (null)', async () => {
        const [challenges] = await findChallenges(10, {
          sort: '-tob:xarpusHealing#nl',
        });

        // bbbb (200), cccc (50), then dddd (Colosseum, null) last.
        expect(challenges.map((c) => c.uuid)).toEqual([
          'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
          'cccccccc-cccc-cccc-cccc-cccccccccccc',
          'dddddddd-dddd-dddd-dddd-dddddddddddd',
        ]);
      });

      it('sorts ascending with nulls last', async () => {
        const [challenges] = await findChallenges(10, {
          sort: '+tob:xarpusHealing#nl',
        });

        expect(challenges.map((c) => c.uuid)).toEqual([
          'cccccccc-cccc-cccc-cccc-cccccccccccc',
          'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
          'dddddddd-dddd-dddd-dddd-dddddddddddd',
        ]);
      });
    });
  });

  describe('aggregateChallenges', () => {
    beforeEach(async () => {
      await sql`
        INSERT INTO tob_challenge_stats ${sql([
          { challenge_id: challengeIds[0], xarpus_healing: 50 },
          { challenge_id: challengeIds[1], xarpus_healing: 200 },
        ])}
      `;
    });

    it('aggregates tob:xarpusHealing across all operations', async () => {
      const result = await aggregateChallenges(
        {},
        {
          'tob:xarpusHealing': [
            { type: 'avg' },
            { type: 'count' },
            { type: 'sum' },
            { type: 'min' },
            { type: 'max' },
          ],
        },
      );

      expect(result).not.toBeNull();
      expect(result!['tob:xarpusHealing'].count).toBe(2);
      expect(result!['tob:xarpusHealing'].sum).toBe(250);
      expect(result!['tob:xarpusHealing'].avg).toBe(125);
      expect(result!['tob:xarpusHealing'].min).toBe(50);
      expect(result!['tob:xarpusHealing'].max).toBe(200);
    });

    it('does not drop challenges without a tob_challenge_stats row', async () => {
      // Colosseum challenge (dddd) has no tob stats; the LEFT JOIN should
      // still include it in the total count while its healing is null.
      const result = await aggregateChallenges(
        {},
        { '*': { type: 'count' }, 'tob:xarpusHealing': { type: 'count' } },
      );

      expect(result!['*'].count).toBe(3);
      expect(result!['tob:xarpusHealing'].count).toBe(2);
    });

    it('aggregates tfa:guardianDownCount', async () => {
      const COMPLETED = 'c1c1c1c1-c1c1-c1c1-c1c1-c1c1c1c1c1c1';
      const GUARDIAN_WIPE = 'c2c2c2c2-c2c2-c2c2-c2c2-c2c2c2c2c2c2';
      const NO_DOWN_COUNT = 'c3c3c3c3-c3c3-c3c3-c3c3-c3c3c3c3c3c3';
      const raids = [
        [COMPLETED, ChallengeStatus.COMPLETED, Stage.TFA_OCELLUS, 3],
        [GUARDIAN_WIPE, ChallengeStatus.WIPED, Stage.TFA_GUARDIAN, 1],
        [NO_DOWN_COUNT, ChallengeStatus.WIPED, Stage.TFA_DREADNOTH, null],
      ] as const;

      const rows = await sql`
        INSERT INTO challenges ${sql(
          raids.map(([uuid, status, stage], i) => ({
            session_id: sessionId,
            uuid,
            type: ChallengeType.TFA,
            status,
            stage,
            start_time: new Date(`2024-01-01T${14 + i}:00:00Z`),
            scale: 4,
          })),
          [
            'session_id',
            'uuid',
            'type',
            'status',
            'stage',
            'start_time',
            'scale',
          ],
        )} RETURNING id
      `;

      await sql`
        INSERT INTO tfa_challenge_stats ${sql(
          raids.map(([, , , guardianDownCount], i) => ({
            challenge_id: rows[i].id,
            guardian_down_count: guardianDownCount,
          })),
          ['challenge_id', 'guardian_down_count'],
        )}
      `;

      const result = await aggregateChallenges(
        { tfa: { guardianDownCount: ['>=', 0] } },
        {
          '*': { type: 'count' },
          'tfa:guardianDownCount': [
            { type: 'avg' },
            { type: 'count' },
            { type: 'sum' },
            { type: 'min' },
            { type: 'max' },
          ],
        },
      );

      expect(result).toEqual({
        '*': { count: 2 },
        'tfa:guardianDownCount': { avg: 2, count: 2, sum: 4, min: 1, max: 3 },
      });
    });

    describe('grouping by username', () => {
      it("groups by the player's ID", async () => {
        // PlayerB renamed; both names' challenges should be counted.
        await sql`
          UPDATE challenge_players SET username = 'OldNameB'
          WHERE challenge_id = ${challengeIds[0]}
            AND player_id = ${playerIds[1]}
        `;

        const result = await aggregateChallenges(
          {},
          { '*': { type: 'count' } },
          {},
          'username',
        );

        expect(result).not.toBeNull();
        expect(Object.keys(result!).toSorted()).toEqual([
          'PlayerA',
          'PlayerB',
          'PlayerC',
        ]);
        expect(result!.PlayerB['*'].count).toBe(2);
      });

      it('separates players who held the same name', async () => {
        // PlayerD previously held the RSN "PlayerA" before its current owner.
        const [player] = await sql<[{ id: number }]>`
          INSERT INTO players ${sql({
            username: 'PlayerD',
            normalized_username: normalizeRsn('PlayerD'),
          })} RETURNING id
        `;
        const [challenge] = await sql<[{ id: number }]>`
          INSERT INTO challenges ${sql({
            session_id: sessionId,
            uuid: 'ffffffff-ffff-ffff-ffff-ffffffffffff',
            type: ChallengeType.COLOSSEUM,
            status: ChallengeStatus.COMPLETED,
            start_time: new Date('2024-01-01T14:00:00Z'),
            scale: 1,
          })} RETURNING id
        `;
        await sql`
          INSERT INTO challenge_players ${sql({
            challenge_id: challenge.id,
            player_id: player.id,
            username: 'PlayerA',
            orb: 0,
            primary_gear: 0,
          })}
        `;

        const result = await aggregateChallenges(
          {},
          { '*': { type: 'count' } },
          {},
          'username',
        );

        expect(result).not.toBeNull();
        expect(result!.PlayerA['*'].count).toBe(3);
        expect(result!.PlayerD['*'].count).toBe(1);
      });
    });

    describe('grouping validation', () => {
      it.each([
        'uuid',
        'splits:1',
        'tob:id',
        'tob:challengeId',
        'tob:ctid',
        'tob:xmin',
        'tob:notAColumn',
        'tfa:id',
        'tfa:challengeId',
        'tfa:ctid',
        'mok:id',
        'mok:challengeId',
        'mok:ctid',
      ])('rejects invalid grouping field %s', async (field) => {
        await expect(
          aggregateChallenges({}, { '*': { type: 'count' } }, {}, field),
        ).rejects.toThrow(InvalidQueryError);
      });

      it('allows grouping by valid stats columns', async () => {
        const result = await aggregateChallenges(
          {},
          { '*': { type: 'count' } },
          {},
          'tob:xarpusHealing',
        );
        expect(result).toEqual({
          '50': { '*': { count: 1 } },
          '200': { '*': { count: 1 } },
        });
      });
    });

    it('groups tob:xarpusHealing by scale', async () => {
      const result = await aggregateChallenges(
        { type: ['==', ChallengeType.TOB] },
        { 'tob:xarpusHealing': [{ type: 'avg' }, { type: 'count' }] },
        {},
        'scale',
      );

      expect(result).not.toBeNull();
      // Both ToB challenges are scale 2.
      expect(result!['2']['tob:xarpusHealing'].count).toBe(2);
      expect(result!['2']['tob:xarpusHealing'].avg).toBe(125);
    });

    it('groups a split aggregation by scale across scales', async () => {
      const inserted = await sql`
        INSERT INTO challenges ${sql(
          [
            {
              session_id: sessionId,
              uuid: 'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1',
              type: ChallengeType.TOB,
              status: ChallengeStatus.COMPLETED,
              start_time: new Date('2024-01-02T10:00:00Z'),
              scale: 3,
            },
          ],
          ['session_id', 'uuid', 'type', 'status', 'start_time', 'scale'],
        )} RETURNING id
      `;
      const scale3Id = inserted[0].id as number;

      const split = (challenge_id: number, scale: number, ticks: number) => ({
        challenge_id,
        type: SplitType.TOB_REG_MAIDEN,
        scale,
        ticks,
        accurate: true,
      });
      await sql`
        INSERT INTO challenge_splits ${sql(
          [
            split(challengeIds[0], 2, 100),
            split(challengeIds[1], 2, 200),
            split(scale3Id, 3, 300),
          ],
          ['challenge_id', 'type', 'scale', 'ticks', 'accurate'],
        )}
      `;

      const field = `splits:${SplitType.TOB_REG_MAIDEN}`;
      const result = await aggregateChallenges(
        { type: ['==', ChallengeType.TOB] },
        { [field]: [{ type: 'avg' }, { type: 'count' }] },
        {},
        'scale',
      );

      expect(result).toEqual({
        '2': { [field]: { avg: 150, count: 2 } },
        '3': { [field]: { avg: 300, count: 1 } },
      });
    });

    it('groups by startTime, truncating time of day to a date', async () => {
      await sql`
        INSERT INTO challenges ${sql(
          [
            {
              session_id: sessionId,
              uuid: 'b2b2b2b2-b2b2-b2b2-b2b2-b2b2b2b2b2b2',
              type: ChallengeType.TOB,
              status: ChallengeStatus.COMPLETED,
              start_time: new Date('2026-06-28T09:00:00Z'),
              scale: 2,
            },
            {
              session_id: sessionId,
              uuid: 'c3c3c3c3-c3c3-c3c3-c3c3-c3c3c3c3c3c3',
              type: ChallengeType.TOB,
              status: ChallengeStatus.COMPLETED,
              start_time: new Date('2026-06-28T21:00:00Z'),
              scale: 2,
            },
          ],
          ['session_id', 'uuid', 'type', 'status', 'start_time', 'scale'],
        )}
      `;

      const result = await aggregateChallenges(
        {},
        { '*': { type: 'count' } },
        {},
        'startTime',
      );

      expect(result).toEqual({
        '2024-01-01': { '*': { count: 3 } },
        '2026-06-28': { '*': { count: 2 } },
      });

      const snakeCase = await aggregateChallenges(
        {},
        { '*': { type: 'count' } },
        {},
        'start_time',
      );
      expect(snakeCase).toEqual(result);

      const limited = await aggregateChallenges(
        {},
        { '*': { type: 'count' } },
        { limit: 1 },
        'startTime',
      );
      expect(limited).toEqual({
        '2026-06-28': { '*': { count: 2 } },
      });
    });

    describe('percentiles', () => {
      beforeEach(async () => {
        // Five scale-5 ToB challenges keep this distribution isolated from the
        // fixture's scale 1-3 rows. Mean: 760, Median: 500.
        const ticks = [300, 400, 500, 600, 2000];
        const healing = [100, null, 200, null, 900];
        const challenges = ticks.map((challenge_ticks, i) => ({
          session_id: sessionId,
          uuid: `f000000${i}-0000-0000-0000-000000000000`,
          type: ChallengeType.TOB,
          status: ChallengeStatus.COMPLETED,
          start_time: new Date('2024-02-01T10:00:00Z'),
          scale: 5,
          challenge_ticks,
        }));
        const inserted = await sql`
          INSERT INTO challenges ${sql(challenges, [
            'session_id',
            'uuid',
            'type',
            'status',
            'start_time',
            'scale',
            'challenge_ticks',
          ])} RETURNING id
        `;

        const stats = inserted
          .map((row, i) => ({
            challenge_id: row.id as number,
            xarpus_healing: healing[i],
          }))
          .filter(
            (s): s is { challenge_id: number; xarpus_healing: number } => {
              return s.xarpus_healing !== null;
            },
          );
        await sql`
          INSERT INTO tob_challenge_stats ${sql(stats, [
            'challenge_id',
            'xarpus_healing',
          ])}
        `;
      });

      it('computes count, mean, and percentiles on data points', async () => {
        const result = await aggregateChallenges(
          { scale: ['==', 5] },
          {
            challengeTicks: [
              { type: 'count' },
              { type: 'avg' },
              { type: 'min' },
              { type: 'max' },
              { type: 'percentile', value: 25 },
              { type: 'percentile', value: 50 },
              { type: 'percentile', value: 75 },
            ],
          },
        );

        expect(result!.challengeTicks).toEqual({
          count: 5,
          avg: 760,
          min: 300,
          max: 2000,
          p25: 400,
          p50: 500,
          p75: 600,
        });
      });

      it('interpolates percentiles between data points', async () => {
        const result = await aggregateChallenges(
          { scale: ['==', 5] },
          {
            challengeTicks: [
              { type: 'percentile', value: 10 },
              { type: 'percentile', value: 90 },
            ],
          },
        );

        // p10 = 300 + 0.4 * (400 - 300); p90 = 600 + 0.6 * (2000 - 600).
        expect(result!.challengeTicks.p10).toBeCloseTo(340);
        expect(result!.challengeTicks.p90).toBeCloseTo(1440);
      });

      it('supports fractional percentiles', async () => {
        const result = await aggregateChallenges(
          { scale: ['==', 5] },
          { challengeTicks: [{ type: 'percentile', value: 99.9 }] },
        );

        // 600 + 0.996 * (2000 - 600).
        expect(result!.challengeTicks['p99.9']).toBeCloseTo(1994.4);
      });

      it('takes a percentile over a joined column, ignoring nulls', async () => {
        const result = await aggregateChallenges(
          { scale: ['==', 5] },
          {
            '*': { type: 'count' },
            'tob:xarpusHealing': [
              { type: 'count' },
              { type: 'percentile', value: 50 },
            ],
          },
        );

        // Healing recorded on three of five rows: 100, 200, 900.
        expect(result!['*'].count).toBe(5);
        expect(result!['tob:xarpusHealing'].count).toBe(3);
        expect(result!['tob:xarpusHealing'].p50).toBe(200);
      });

      it('rejects a percentile outside [0, 100]', async () => {
        await expect(
          aggregateChallenges(
            { scale: ['==', 5] },
            { challengeTicks: [{ type: 'percentile', value: 150 }] },
          ),
        ).rejects.toThrow(InvalidQueryError);
      });

      it('sorts grouped results by a percentile alias', async () => {
        const result = await aggregateChallenges(
          { scale: ['==', 5] },
          { challengeTicks: [{ type: 'percentile', value: 50 }] },
          { sort: '-p50' },
          'scale',
        );
        expect(result!['5'].challengeTicks.p50).toBe(500);
      });

      it('rejects an aggregate sort matching multiple fields', async () => {
        await expect(
          aggregateChallenges(
            { scale: ['==', 5] },
            {
              challengeTicks: [{ type: 'percentile', value: 50 }],
              overallTicks: [{ type: 'percentile', value: 50 }],
            },
            { sort: '-p50' },
            'scale',
          ),
        ).rejects.toThrow(InvalidQueryError);
      });
    });

    describe('split aggregates', () => {
      beforeEach(async () => {
        const ticks = [1150, 1200, 1250, 1300];
        const challenges = ticks.map((challenge_ticks, i) => ({
          session_id: sessionId,
          uuid: `e000000${i}-0000-0000-0000-000000000000`,
          type: ChallengeType.TOB,
          status: ChallengeStatus.COMPLETED,
          start_time: new Date('2024-03-01T10:00:00Z'),
          scale: 5,
          challenge_ticks,
        }));
        const inserted = await sql`
          INSERT INTO challenges ${sql(challenges, [
            'session_id',
            'uuid',
            'type',
            'status',
            'start_time',
            'scale',
            'challenge_ticks',
          ])} RETURNING id
        `;
        const ids = inserted.map((row) => row.id as number);

        // Two accurate Bloat splits, one inaccurate, and one challenge with no
        // split at all, so the split's sample diverges from the full four.
        const splits = [
          { challenge_id: ids[0], ticks: 65, accurate: true },
          { challenge_id: ids[1], ticks: 70, accurate: true },
          { challenge_id: ids[2], ticks: 83, accurate: false },
        ].map((s) => ({ ...s, type: SplitType.TOB_BLOAT, scale: 5 }));
        await sql`
          INSERT INTO challenge_splits ${sql(splits, [
            'challenge_id',
            'type',
            'scale',
            'ticks',
            'accurate',
          ])}
        `;
      });

      it('aggregates a split without restricting unrelated columns', async () => {
        const bloat = `splits:${SplitType.TOB_BLOAT}`;
        const result = await aggregateChallenges(
          { scale: ['==', 5] },
          {
            challengeTicks: [{ type: 'count' }, { type: 'avg' }],
            [bloat]: [{ type: 'count' }, { type: 'avg' }],
          },
          { accurateSplits: true },
        );

        // All four challenges count despite only three having a split and only
        // two an accurate one.
        expect(result!.challengeTicks).toEqual({ count: 4, avg: 1225 });
        expect(result![bloat]).toEqual({ count: 2, avg: 67.5 });
      });
    });
  });

  describe('countUniquePlayers', () => {
    describe('loose index scan', () => {
      it('should count all distinct players across non-abandoned challenges', async () => {
        const count = await countUniquePlayers({});
        expect(count).toBe(3);
      });

      it('should filter by challenge type', async () => {
        const tobCount = await countUniquePlayers({
          type: ['==', ChallengeType.TOB],
        });
        expect(tobCount).toBe(3);

        const coloCount = await countUniquePlayers({
          type: ['==', ChallengeType.COLOSSEUM],
        });
        expect(coloCount).toBe(1);
      });

      it('should count all participants in a party-filtered query', async () => {
        // PlayerA appears in challenges with B and C.
        const count = await countUniquePlayers({ party: ['PlayerA'] });
        expect(count).toBe(3);
      });

      it('should combine party and type filters', async () => {
        // PlayerC only has TOB challenges.
        const count = await countUniquePlayers({
          party: ['PlayerC'],
          type: ['==', ChallengeType.COLOSSEUM],
        });
        expect(count).toBe(0);
      });

      it('should return 0 for no matching challenges', async () => {
        const count = await countUniquePlayers({
          type: ['==', ChallengeType.INFERNO],
        });
        expect(count).toBe(0);
      });
    });

    // Multi-player party filters rewrite baseTable into a subquery and fall
    // back to the hash-DISTINCT form.
    describe('subquery fallback', () => {
      it('should count distinct players for a multi-player matchAll party', async () => {
        // Challenges 0 and 1 both include PlayerA and PlayerB; challenge 1
        // additionally includes PlayerC.
        const count = await countUniquePlayers({
          party: ['PlayerA', 'PlayerB'],
        });
        expect(count).toBe(3);
      });

      it('should count distinct players for a multi-player matchAny party', async () => {
        const count = await countUniquePlayers({
          party: ['PlayerA', 'PlayerC'],
          partyMatch: 'any',
        });
        expect(count).toBe(3);
      });

      it('should combine a multi-player matchAny party with a type filter', async () => {
        const count = await countUniquePlayers({
          party: ['PlayerA', 'PlayerB'],
          partyMatch: 'any',
          type: ['==', ChallengeType.COLOSSEUM],
        });
        expect(count).toBe(1);
      });

      it('should return 0 when no challenge satisfies matchAll', async () => {
        const count = await countUniquePlayers({
          party: ['PlayerA', 'PlayerB'],
          type: ['==', ChallengeType.COLOSSEUM],
        });
        expect(count).toBe(0);
      });
    });
  });
});

describe('loadChallenge', () => {
  const UUID = '25252525-2525-2525-2525-252525252525';

  afterEach(async () => {
    await sql`DELETE FROM challenge_players`;
    await sql`DELETE FROM challenges`;
    await sql`DELETE FROM challenge_sessions`;
    await sql`DELETE FROM players`;
    await dataRepository.deleteChallenge(UUID);
  });

  it('loads a tfa raid with its boss data and stats', async () => {
    const [{ id: sessionId }] = await sql<{ id: number }[]>`
      INSERT INTO challenge_sessions ${sql({
        uuid: '52525252-5252-5252-5252-525252525252',
        challenge_type: ChallengeType.TFA,
        challenge_mode: ChallengeMode.TFA_NORMAL,
        scale: 2,
        party_hash: 'party-tfa',
        start_time: new Date('2026-10-20T11:00:00Z'),
        status: SessionStatus.ACTIVE,
      })} RETURNING id
    `;
    const [{ id: challengeId }] = await sql<{ id: number }[]>`
      INSERT INTO challenges ${sql({
        session_id: sessionId,
        uuid: UUID,
        type: ChallengeType.TFA,
        mode: ChallengeMode.TFA_NORMAL,
        status: ChallengeStatus.IN_PROGRESS,
        stage: Stage.TFA_EZEKIEL,
        start_time: new Date('2026-10-20T11:00:00Z'),
        scale: 2,
      })} RETURNING id
    `;
    const players = await sql`
      INSERT INTO players ${sql(
        [
          { username: '715', normalized_username: normalizeRsn('715') },
          { username: 'Sacolyn', normalized_username: normalizeRsn('Sacolyn') },
        ],
        ['username', 'normalized_username'],
      )} RETURNING id
    `;
    await sql`
      INSERT INTO challenge_players ${sql(
        [
          {
            challenge_id: challengeId,
            player_id: players[0].id,
            username: '715',
            orb: 0,
            primary_gear: 0,
          },
          {
            challenge_id: challengeId,
            player_id: players[1].id,
            username: 'Sacolyn',
            orb: 1,
            primary_gear: 0,
          },
        ],
        ['challenge_id', 'player_id', 'username', 'orb', 'primary_gear'],
      )}
    `;
    await sql`
      INSERT INTO tfa_challenge_stats ${sql({
        challenge_id: challengeId,
        route: 0,
        guardian_deaths: 0,
        guardian_down_count: 2,
      })}
    `;

    const guardian = new ChallengeData.TfaBoss();
    guardian.setTicksLost(3);
    guardian.setGuardian(new ChallengeData.TfaBoss.Guardian());
    const raid = new ChallengeData.TfaRaid();
    raid.setBossesList([guardian]);
    const data = new ChallengeData();
    data.setChallengeId(UUID);
    data.setTfa(raid);
    await dataRepository.saveChallengeDataProto(UUID, data);

    expect(await loadChallenge(ChallengeType.TFA, UUID)).toEqual({
      uuid: UUID,
      sessionUuid: '52525252-5252-5252-5252-525252525252',
      type: ChallengeType.TFA,
      stage: Stage.TFA_EZEKIEL,
      startTime: new Date('2026-10-20T11:00:00Z'),
      finishTime: null,
      status: ChallengeStatus.IN_PROGRESS,
      mode: ChallengeMode.TFA_NORMAL,
      scale: 2,
      challengeTicks: 0,
      overallTicks: null,
      totalDeaths: 0,
      party: [
        {
          username: '715',
          currentUsername: '715',
          primaryGear: 0,
          deaths: [],
        },
        {
          username: 'Sacolyn',
          currentUsername: 'Sacolyn',
          primaryGear: 0,
          deaths: [],
        },
      ],
      splits: {},
      tfa: {
        bosses: [
          {
            stage: Stage.TFA_GUARDIAN,
            ticksLost: 3,
            offset: undefined,
            deaths: [],
            npcs: {},
          },
        ],
      },
      tfaStats: {
        route: 0,
        guardianDeaths: 0,
        ezekielDeaths: null,
        ezekielSwordsMissed: null,
        ezekielSwordsTotal: null,
        borkDeaths: null,
        borkCannonballsMissed: null,
        borkCannonballsTotal: null,
        moiaDeaths: null,
        moiaBindersKilledPreEnrage: null,
        moiaBindersKilledPostEnrage: null,
        moiaChantCount: null,
        dreadnothDeaths: null,
        dagonhaiDeaths: null,
        xarthDeaths: null,
        xarthCorpsesLeaked: null,
        xarthCorpsesIgnored: null,
        xarthCorpsesDoused: null,
        xarthP2Blasts: null,
        ocellusDeaths: null,
        ocellusP3StartHpPercent: null,
        ocellusP3UntetherCount: null,
        ocellusP4MeleePhases: null,
        guardianDownCount: 2,
      },
    });

    expect(
      await loadChallenge(ChallengeType.TFA, 'interior crocodile alligator'),
    ).toBeNull();
  });
});

describe('loadPlayerWithStats', () => {
  const ZERO_STATS: PlayerWithStats['stats'] = {
    tobCompletions: 0,
    tobWipes: 0,
    tobResets: 0,
    colosseumCompletions: 0,
    colosseumWipes: 0,
    colosseumResets: 0,
    infernoCompletions: 0,
    infernoWipes: 0,
    infernoResets: 0,
    mokhaiotlCompletions: 0,
    mokhaiotlWipes: 0,
    mokhaiotlResets: 0,
    mokhaiotlTotalDelves: 0,
    mokhaiotlDelvesCompleted: 0,
    mokhaiotlDeepDelvesCompleted: 0,
    tfaCompletions: 0,
    tfaWipes: 0,
    tfaResets: 0,
    deathsTotal: 0,
    deathsMaiden: 0,
    deathsBloat: 0,
    deathsNylocas: 0,
    deathsSotetseg: 0,
    deathsXarpus: 0,
    deathsVerzik: 0,
    bgsSmacks: 0,
    hammerBops: 0,
    challyPokes: 0,
    unchargedScytheSwings: 0,
    ralosAutos: 0,
    elderMaulSmacks: 0,
    tobBarragesWithoutProperWeapon: 0,
    tobVerzikP1TrollSpecs: 0,
    tobVerzikP3Melees: 0,
    chinsThrownTotal: 0,
    chinsThrownBlack: 0,
    chinsThrownRed: 0,
    chinsThrownGrey: 0,
    chinsThrownMaiden: 0,
    chinsThrownNylocas: 0,
    chinsThrownValue: 0,
    chinsThrownIncorrectlyMaiden: 0,
  };

  let playerId: number;

  beforeEach(async () => {
    [{ id: playerId }] = await sql<{ id: number }[]>`
      INSERT INTO players (username, normalized_username)
      VALUES ('Amili', ${normalizeRsn('Amili')})
      RETURNING id
    `;
  });

  afterEach(async () => {
    await sql`DELETE FROM player_stats WHERE player_id = ${playerId}`;
    await sql`DELETE FROM players WHERE id = ${playerId}`;
  });

  it("returns a player's latest snapshot", async () => {
    await sql`
      INSERT INTO player_stats (
        player_id,
        date,
        tob_completions,
        tfa_completions,
        tfa_wipes,
        tfa_resets,
        deaths_total
      )
      VALUES
        (${playerId}, ${new Date('2026-01-10')}, 5, 0, 1, 0, 3),
        (${playerId}, ${new Date('2026-05-10')}, 12, 2, 3, 4, 8)
    `;

    expect(await loadPlayerWithStats('Amili')).toEqual({
      id: playerId,
      username: 'Amili',
      totalRecordings: 0,
      firstRecorded: new Date('2026-01-10'),
      stats: {
        ...ZERO_STATS,
        tobCompletions: 12,
        tfaCompletions: 2,
        tfaWipes: 3,
        tfaResets: 4,
        deathsTotal: 8,
      },
    });
  });

  it('returns zero stats for a player that has never been recorded', async () => {
    expect(await loadPlayerWithStats('Amili')).toEqual({
      id: playerId,
      username: 'Amili',
      totalRecordings: 0,
      firstRecorded: null,
      stats: ZERO_STATS,
    });
  });

  it('returns null for a player that does not exist', async () => {
    expect(await loadPlayerWithStats('versik mele')).toBeNull();
  });
});

describe('loadPbsForPlayer', () => {
  beforeEach(async () => {
    const playerIds = (
      await sql<{ id: number }[]>`
        INSERT INTO players ${sql([
          { username: '1Ogp', normalized_username: normalizeRsn('1Ogp') },
          {
            username: 'WWWWWWWWWWQQ',
            normalized_username: normalizeRsn('WWWWWWWWWWQQ'),
          },
        ])}
        RETURNING id
      `
    ).map((p) => p.id);

    const challengeIds = (
      await sql<{ id: number }[]>`
        INSERT INTO challenges ${sql([
          {
            uuid: '11111111-1111-1111-1111-111111111111',
            type: ChallengeType.TOB,
            scale: 2,
          },
          {
            uuid: '22222222-2222-2222-2222-222222222222',
            type: ChallengeType.TOB,
            scale: 2,
          },
          {
            uuid: '33333333-3333-3333-3333-333333333333',
            type: ChallengeType.TOB,
            scale: 3,
          },
          {
            uuid: '44444444-4444-4444-4444-444444444444',
            type: ChallengeType.TOB,
            scale: 2,
          },
        ])}
        RETURNING id
      `
    ).map((c) => c.id);

    const splitIds = (
      await sql<{ id: number }[]>`
        INSERT INTO challenge_splits ${sql([
          {
            challenge_id: challengeIds[0],
            type: SplitType.TOB_REG_CHALLENGE,
            scale: 2,
            ticks: 2725,
            accurate: true,
          },
          {
            challenge_id: challengeIds[0],
            type: SplitType.TOB_REG_MAIDEN,
            scale: 2,
            ticks: 244,
            accurate: true,
          },
          {
            challenge_id: challengeIds[1],
            type: SplitType.TOB_REG_CHALLENGE,
            scale: 2,
            ticks: 2364,
            accurate: true,
          },
          {
            challenge_id: challengeIds[2],
            type: SplitType.TOB_REG_CHALLENGE,
            scale: 3,
            ticks: 1706,
            accurate: true,
          },
          {
            challenge_id: challengeIds[3],
            type: SplitType.TOB_REG_CHALLENGE,
            scale: 2,
            ticks: 2177,
            accurate: true,
          },
        ])}
        RETURNING id
      `
    ).map((s) => s.id);

    await sql`
      INSERT INTO personal_best_history ${sql([
        {
          player_id: playerIds[0],
          challenge_split_id: splitIds[0],
          created_at: new Date('2026-10-04T19:41:00Z'),
        },
        {
          player_id: playerIds[0],
          challenge_split_id: splitIds[1],
          created_at: new Date('2026-10-04T19:41:00Z'),
        },
        {
          player_id: playerIds[0],
          challenge_split_id: splitIds[2],
          created_at: new Date('2026-10-11T21:08:00Z'),
        },
        {
          player_id: playerIds[0],
          challenge_split_id: splitIds[3],
          created_at: new Date('2026-10-14T18:25:00Z'),
        },
        {
          player_id: playerIds[1],
          challenge_split_id: splitIds[4],
          created_at: new Date('2026-10-16T20:14:00Z'),
        },
      ])}
    `;
  });

  afterEach(async () => {
    await sql`DELETE FROM challenges`;
    await sql`DELETE FROM players`;
  });

  it("returns a player's current PB for every split and scale without filters", async () => {
    const pbs = await loadPbsForPlayer('1Ogp');

    expect(pbs.sort((a, b) => a.type - b.type || a.scale - b.scale)).toEqual([
      {
        type: SplitType.TOB_REG_CHALLENGE,
        scale: 2,
        ticks: 2364,
        cid: '22222222-2222-2222-2222-222222222222',
        date: new Date('2026-10-11T21:08:00Z'),
      },
      {
        type: SplitType.TOB_REG_CHALLENGE,
        scale: 3,
        ticks: 1706,
        cid: '33333333-3333-3333-3333-333333333333',
        date: new Date('2026-10-14T18:25:00Z'),
      },
      {
        type: SplitType.TOB_REG_MAIDEN,
        scale: 2,
        ticks: 244,
        cid: '11111111-1111-1111-1111-111111111111',
        date: new Date('2026-10-04T19:41:00Z'),
      },
    ]);
  });

  it('restricts PBs to the requested splits and scales', async () => {
    expect(
      await loadPbsForPlayer('1Ogp', {
        splits: [SplitType.TOB_REG_CHALLENGE],
        scales: [2],
      }),
    ).toEqual([
      {
        type: SplitType.TOB_REG_CHALLENGE,
        scale: 2,
        ticks: 2364,
        cid: '22222222-2222-2222-2222-222222222222',
        date: new Date('2026-10-11T21:08:00Z'),
      },
    ]);
  });

  it('returns nothing for a player that does not exist', async () => {
    expect(await loadPbsForPlayer('715')).toEqual([]);
  });
});

describe('getPlayerStatsHistory', () => {
  let playerId: number;

  beforeEach(async () => {
    [{ id: playerId }] = await sql<{ id: number }[]>`
      INSERT INTO players (username, normalized_username)
      VALUES ('1Ogp', ${normalizeRsn('1Ogp')})
      RETURNING id
    `;
    await sql`
      INSERT INTO player_stats (player_id, date, tob_completions, deaths_total)
      VALUES
        (${playerId}, ${new Date('2026-09-14')}, 5, 3),
        (${playerId}, ${new Date('2026-09-15')}, 6, 3)
    `;
  });

  afterEach(async () => {
    await sql`DELETE FROM player_stats WHERE player_id = ${playerId}`;
    await sql`DELETE FROM players WHERE id = ${playerId}`;
  });

  it('selects requested fields', async () => {
    expect(
      await getPlayerStatsHistory('1Ogp', undefined, {
        fields: ['tobCompletions', 'deathsTotal'],
      }),
    ).toEqual([
      { date: new Date('2026-09-15'), tobCompletions: 6, deathsTotal: 3 },
      { date: new Date('2026-09-14'), tobCompletions: 5, deathsTotal: 3 },
    ]);
  });

  it.each(['bogusField', 'id', 'playerId', 'player_id'])(
    'rejects field %s',
    async (field) => {
      await expect(
        getPlayerStatsHistory('1Ogp', undefined, {
          fields: ['tobCompletions', field],
        }),
      ).rejects.toThrow(
        new InvalidQueryError(
          `Invalid field: ${field === 'player_id' ? 'playerId' : field}`,
        ),
      );
    },
  );
});

describe('getTotalDeathsByStage', () => {
  beforeEach(async () => {
    const challengeIds = (
      await sql<{ id: number }[]>`
        INSERT INTO challenges ${sql([
          {
            uuid: '11111111-1111-1111-1111-111111111111',
            type: ChallengeType.TFA,
            status: ChallengeStatus.WIPED,
            stage: Stage.TFA_OCELLUS,
            scale: 5,
          },
          {
            uuid: '22222222-2222-2222-2222-222222222222',
            type: ChallengeType.TFA,
            status: ChallengeStatus.WIPED,
            stage: Stage.TFA_BORK,
            scale: 7,
          },
        ])}
        RETURNING id
      `
    ).map((c) => c.id);

    await sql`
      INSERT INTO tfa_challenge_stats ${sql([
        {
          challenge_id: challengeIds[0],
          route: 4,
          guardian_deaths: 0,
          ezekiel_deaths: 2,
          bork_deaths: null,
          moia_deaths: 1,
          dreadnoth_deaths: null,
          dagonhai_deaths: null,
          xarth_deaths: 0,
          ocellus_deaths: 5,
        },
        {
          challenge_id: challengeIds[1],
          route: 1,
          guardian_deaths: 2,
          ezekiel_deaths: null,
          bork_deaths: 7,
          moia_deaths: null,
          dreadnoth_deaths: null,
          dagonhai_deaths: null,
          xarth_deaths: null,
          ocellus_deaths: null,
        },
      ])}
    `;
  });

  afterEach(async () => {
    await sql`DELETE FROM challenges`;
    await sql`DELETE FROM players`;
  });

  it('adds up the deaths on each tfa boss across raids', async () => {
    expect(await getTotalDeathsByStage(ChallengeType.TFA)).toEqual({
      [Stage.TFA_GUARDIAN]: 2,
      [Stage.TFA_EZEKIEL]: 2,
      [Stage.TFA_BORK]: 7,
      [Stage.TFA_MOIA]: 1,
      [Stage.TFA_DREADNOTH]: 0,
      [Stage.TFA_DAGONHAI]: 0,
      [Stage.TFA_XARTH]: 0,
      [Stage.TFA_OCELLUS]: 5,
    });
  });

  it('returns zeros for tob when no player stats exist', async () => {
    expect(await getTotalDeathsByStage(ChallengeType.TOB)).toEqual({
      [Stage.TOB_MAIDEN]: 0,
      [Stage.TOB_BLOAT]: 0,
      [Stage.TOB_NYLOCAS]: 0,
      [Stage.TOB_SOTETSEG]: 0,
      [Stage.TOB_XARPUS]: 0,
      [Stage.TOB_VERZIK]: 0,
    });
  });

  it('sums only the latest player_stats snapshot per player for tob', async () => {
    const players = await sql<{ id: number }[]>`
      INSERT INTO players ${sql([
        {
          username: 'Caps lock13',
          normalized_username: normalizeRsn('Caps lock13'),
        },
        { username: 'vShawneh', normalized_username: normalizeRsn('vShawneh') },
        {
          username: 'TobDataEgirl',
          normalized_username: normalizeRsn('TobDataEgirl'),
        },
      ])}
      RETURNING id
    `;

    await sql`
      INSERT INTO player_stats ${sql([
        {
          player_id: players[0].id,
          date: new Date('2026-12-13T00:00:00Z'),
          deaths_maiden: 1,
          deaths_bloat: 2,
          deaths_nylocas: 3,
          deaths_sotetseg: 4,
          deaths_xarpus: 5,
          deaths_verzik: 6,
        },
        {
          player_id: players[0].id,
          date: new Date('2026-12-14T00:00:00Z'),
          deaths_maiden: 10,
          deaths_bloat: 20,
          deaths_nylocas: 30,
          deaths_sotetseg: 40,
          deaths_xarpus: 50,
          deaths_verzik: 60,
        },
        {
          player_id: players[1].id,
          date: new Date('2026-12-13T00:00:00Z'),
          deaths_maiden: 2,
          deaths_bloat: 3,
          deaths_nylocas: 4,
          deaths_sotetseg: 5,
          deaths_xarpus: 6,
          deaths_verzik: 7,
        },
      ])}
    `;

    expect(await getTotalDeathsByStage(ChallengeType.TOB)).toEqual({
      [Stage.TOB_MAIDEN]: 12,
      [Stage.TOB_BLOAT]: 23,
      [Stage.TOB_NYLOCAS]: 34,
      [Stage.TOB_SOTETSEG]: 45,
      [Stage.TOB_XARPUS]: 56,
      [Stage.TOB_VERZIK]: 67,
    });
  });
});

describe('getTfaReachedByStage', () => {
  beforeEach(async () => {
    const challengeIds = (
      await sql<{ id: number }[]>`
        INSERT INTO challenges ${sql([
          {
            uuid: '11111111-1111-1111-1111-111111111111',
            type: ChallengeType.TFA,
            status: ChallengeStatus.WIPED,
            stage: Stage.TFA_OCELLUS,
            scale: 5,
          },
          {
            uuid: '22222222-2222-2222-2222-222222222222',
            type: ChallengeType.TFA,
            status: ChallengeStatus.WIPED,
            stage: Stage.TFA_BORK,
            scale: 7,
          },
        ])}
        RETURNING id
      `
    ).map((c) => c.id);

    await sql`
      INSERT INTO tfa_challenge_stats ${sql([
        {
          challenge_id: challengeIds[0],
          route: 4,
          guardian_deaths: 0,
          ezekiel_deaths: 2,
          bork_deaths: null,
          moia_deaths: 1,
          dreadnoth_deaths: null,
          dagonhai_deaths: null,
          xarth_deaths: 0,
          ocellus_deaths: 5,
        },
        {
          challenge_id: challengeIds[1],
          route: 1,
          guardian_deaths: 2,
          ezekiel_deaths: null,
          bork_deaths: 7,
          moia_deaths: null,
          dreadnoth_deaths: null,
          dagonhai_deaths: null,
          xarth_deaths: null,
          ocellus_deaths: null,
        },
      ])}
    `;
  });

  afterEach(async () => {
    await sql`DELETE FROM challenges`;
  });

  it('counts the raids that fought each tfa boss', async () => {
    expect(await getTfaReachedByStage()).toEqual({
      [Stage.TFA_GUARDIAN]: 2,
      [Stage.TFA_EZEKIEL]: 1,
      [Stage.TFA_BORK]: 1,
      [Stage.TFA_MOIA]: 1,
      [Stage.TFA_DREADNOTH]: 0,
      [Stage.TFA_DAGONHAI]: 0,
      [Stage.TFA_XARTH]: 1,
      [Stage.TFA_OCELLUS]: 1,
    });
  });
});
