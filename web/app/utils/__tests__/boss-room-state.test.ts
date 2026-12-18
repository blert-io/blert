/**
 * @jest-environment jsdom
 */
import {
  Challenge,
  ChallengeType,
  DataSource,
  EventType,
  NpcUpdateEvent,
  PlayerUpdateEvent,
  PrayerSet,
  RoomNpcType,
  SkillLevel,
  SplitType,
  Stage,
  TobRaid,
} from '@blert/common';
import { act, renderHook, waitFor } from '@testing-library/react';
import React from 'react';

jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

import { ChallengeContext } from '@/challenge-context';
import { NpcEntity, ObjectEntity } from '@/components/map-renderer';
import {
  buildEventMaps,
  computeNpcState,
  computePlayerState,
  useMapEntities,
  usePlayingState,
  useStageEvents,
} from '@/utils/boss-room-state';

describe('useMapEntities', () => {
  it('builds players with their previous state', () => {
    const challenge = {
      party: [{ username: '715' }, { username: '1Ogp' }],
    } as unknown as Challenge;
    const events: PlayerUpdateEvent[] = [
      {
        tick: 0,
        type: EventType.PLAYER_UPDATE as const,
        stage: Stage.TFA_EZEKIEL,
        xCoord: 4065,
        yCoord: 5538,
        player: {
          source: DataSource.SECONDARY,
          name: '715',
          offCooldownTick: 0,
          prayerSet: 0,
        },
      },
      {
        tick: 0,
        type: EventType.PLAYER_UPDATE as const,
        stage: Stage.TFA_EZEKIEL,
        xCoord: 4061,
        yCoord: 5537,
        player: {
          source: DataSource.PRIMARY,
          name: '1Ogp',
          offCooldownTick: 0,
          prayerSet: 0,
          hitpoints: 5767267,
        },
      },
      {
        tick: 1,
        type: EventType.PLAYER_UPDATE as const,
        stage: Stage.TFA_EZEKIEL,
        xCoord: 4064,
        yCoord: 5537,
        player: {
          source: DataSource.SECONDARY,
          name: '715',
          offCooldownTick: 0,
          prayerSet: 0,
        },
      },
      {
        tick: 1,
        type: EventType.PLAYER_UPDATE as const,
        stage: Stage.TFA_EZEKIEL,
        xCoord: 4062,
        yCoord: 5537,
        player: {
          source: DataSource.PRIMARY,
          name: '1Ogp',
          offCooldownTick: 0,
          prayerSet: 0,
          hitpoints: 6094947,
        },
      },
    ];
    const [eventsByTick, eventsByType] = buildEventMaps(events);
    const playerState = computePlayerState(
      ['715', '1Ogp'],
      2,
      eventsByTick,
      eventsByType,
    );

    const { result } = renderHook(() =>
      useMapEntities(challenge, playerState, new Map(), 2),
    );

    expect([0, 1].map((tick) => result.current(tick))).toMatchObject([
      [
        {
          name: '715',
          orb: 0,
          position: { x: 4065, y: 5538 },
          previousPosition: undefined,
          hitpoints: null,
        },
        {
          name: '1Ogp',
          orb: 1,
          position: { x: 4061, y: 5537 },
          previousPosition: undefined,
          hitpoints: { current: new SkillLevel(88, 99), previous: undefined },
        },
      ],
      [
        {
          name: '715',
          orb: 0,
          position: { x: 4064, y: 5537 },
          previousPosition: { x: 4065, y: 5538 },
          hitpoints: null,
        },
        {
          name: '1Ogp',
          orb: 1,
          position: { x: 4062, y: 5537 },
          previousPosition: { x: 4061, y: 5537 },
          hitpoints: {
            current: new SkillLevel(93, 99),
            previous: new SkillLevel(88, 99),
          },
        },
      ],
    ]);
  });

  it('builds NPCs with their previous state', () => {
    const challenge = { party: [] } as unknown as Challenge;
    const events: NpcUpdateEvent[] = [
      {
        tick: 8,
        type: EventType.NPC_UPDATE as const,
        stage: Stage.MOKHAIOTL_DELVE_2,
        xCoord: 3421,
        yCoord: 6435,
        npc: { roomId: 56656, id: 14707, hitpoints: 31392294, prayers: 0 },
      },
      {
        tick: 8,
        type: EventType.NPC_UPDATE as const,
        stage: Stage.MOKHAIOTL_DELVE_2,
        xCoord: 3425,
        yCoord: 6430,
        npc: { roomId: 56698, id: 14710, hitpoints: 131074, prayers: 262144 },
      },
      {
        tick: 9,
        type: EventType.NPC_UPDATE as const,
        stage: Stage.MOKHAIOTL_DELVE_2,
        xCoord: 3421,
        yCoord: 6435,
        npc: { roomId: 56656, id: 14707, hitpoints: 28574246, prayers: 0 },
      },
      {
        tick: 9,
        type: EventType.NPC_UPDATE as const,
        stage: Stage.MOKHAIOTL_DELVE_2,
        xCoord: 3425,
        yCoord: 6431,
        npc: { roomId: 56698, id: 14710, hitpoints: 131074, prayers: 262144 },
      },
    ];
    const [eventsByTick, eventsByType] = buildEventMaps(events);
    const npcState = computeNpcState(
      {
        56656: {
          roomId: 56656,
          spawnNpcId: 14707,
          spawnTick: 0,
          spawnPoint: { x: 3421, y: 6435 },
          dyingTick: 0,
          deathTick: 0,
          deathPoint: { x: 0, y: 0 },
          type: RoomNpcType.BASIC,
        },
        56698: {
          roomId: 56698,
          spawnNpcId: 14710,
          spawnTick: 6,
          spawnPoint: { x: 3425, y: 6429 },
          dyingTick: 20,
          deathTick: 22,
          deathPoint: { x: 3425, y: 6435 },
          type: RoomNpcType.BASIC,
        },
      },
      10,
      eventsByTick,
      eventsByType,
    );

    const { result } = renderHook(() =>
      useMapEntities(challenge, new Map(), npcState, 10),
    );

    expect([8, 9].map((tick) => result.current(tick))).toMatchObject([
      [
        {
          id: 14707,
          roomId: 56656,
          position: { x: 3421, y: 6435 },
          previousPosition: undefined,
          hitpoints: { current: new SkillLevel(479, 550), previous: undefined },
          prayers: PrayerSet.fromRaw(0),
          shield: null,
        },
        {
          id: 14710,
          roomId: 56698,
          position: { x: 3425, y: 6430 },
          previousPosition: undefined,
          hitpoints: { current: new SkillLevel(2, 2), previous: undefined },
          prayers: PrayerSet.fromRaw(262144),
          shield: null,
        },
      ],
      [
        {
          id: 14707,
          roomId: 56656,
          position: { x: 3421, y: 6435 },
          previousPosition: { x: 3421, y: 6435 },
          hitpoints: {
            current: new SkillLevel(436, 550),
            previous: new SkillLevel(479, 550),
          },
          prayers: PrayerSet.fromRaw(0),
          shield: null,
        },
        {
          id: 14710,
          roomId: 56698,
          position: { x: 3425, y: 6431 },
          previousPosition: { x: 3425, y: 6430 },
          hitpoints: {
            current: new SkillLevel(2, 2),
            previous: new SkillLevel(2, 2),
          },
          prayers: PrayerSet.fromRaw(262144),
          shield: null,
        },
      ],
    ]);
  });

  it('leaves out NPCs that are not rendered', () => {
    const challenge = { party: [] } as unknown as Challenge;
    const events: NpcUpdateEvent[] = [
      {
        tick: 224,
        type: EventType.NPC_UPDATE as const,
        stage: Stage.TFA_OCELLUS,
        xCoord: 4126,
        yCoord: 5672,
        npc: { roomId: 54691, id: 16675, hitpoints: 0, prayers: 0 },
      },
      {
        tick: 224,
        type: EventType.NPC_UPDATE as const,
        stage: Stage.TFA_OCELLUS,
        xCoord: 4126,
        yCoord: 5672,
        npc: { roomId: 64035, id: 16676, hitpoints: 0, prayers: 0 },
      },
    ];
    const [eventsByTick, eventsByType] = buildEventMaps(events);
    const npcState = computeNpcState(
      {
        54691: {
          roomId: 54691,
          spawnNpcId: 16674,
          spawnTick: 0,
          spawnPoint: { x: 4126, y: 5669 },
          dyingTick: 0,
          deathTick: 0,
          deathPoint: { x: 0, y: 0 },
          type: RoomNpcType.BASIC,
        },
        64035: {
          roomId: 64035,
          spawnNpcId: 16676,
          spawnTick: 223,
          spawnPoint: { x: 4126, y: 5672 },
          dyingTick: 0,
          deathTick: 0,
          deathPoint: { x: 0, y: 0 },
          type: RoomNpcType.BASIC,
        },
      },
      225,
      eventsByTick,
      eventsByType,
    );

    const { result } = renderHook(() =>
      useMapEntities(challenge, new Map(), npcState, 225),
    );

    expect(result.current(224)).toMatchObject([
      { id: 16675, roomId: 54691, position: { x: 4126, y: 5672 } },
    ]);
  });

  it('returns nothing for a tick beyond the end of the stage', () => {
    const challenge = { party: [{ username: '1Ogp' }] } as unknown as Challenge;
    const rock = new ObjectEntity(
      { x: 3423, y: 6433 },
      {
        kind: 'image',
        url: '/images/objects/mokhaiotl-rock.png',
        layFlat: false,
      },
      'Rock',
      1,
      '#958442',
    );

    const { result } = renderHook(() =>
      useMapEntities(challenge, new Map(), new Map(), 80, {
        customEntitiesForTick: () => [rock],
      }),
    );

    expect([34, 80].map((tick) => result.current(tick))).toEqual([[rock], []]);
  });

  it('applies modifyEntity to each NPC and appends from customEntitiesForTick', () => {
    const challenge = { party: [{ username: '1Ogp' }] } as unknown as Challenge;
    const events: (PlayerUpdateEvent | NpcUpdateEvent)[] = [
      {
        tick: 34,
        type: EventType.PLAYER_UPDATE as const,
        stage: Stage.MOKHAIOTL_DELVE_2,
        xCoord: 3422,
        yCoord: 6433,
        player: {
          source: DataSource.PRIMARY,
          name: '1Ogp',
          offCooldownTick: 0,
          prayerSet: 0,
          hitpoints: 5832803,
        },
      },
      {
        tick: 34,
        type: EventType.NPC_UPDATE as const,
        stage: Stage.MOKHAIOTL_DELVE_2,
        xCoord: 3421,
        yCoord: 6435,
        npc: { roomId: 56656, id: 14707, hitpoints: 19792422, prayers: 0 },
      },
    ];
    const [eventsByTick, eventsByType] = buildEventMaps(events);
    const playerState = computePlayerState(
      ['1Ogp'],
      80,
      eventsByTick,
      eventsByType,
    );
    const npcState = computeNpcState(
      {
        56656: {
          roomId: 56656,
          spawnNpcId: 14707,
          spawnTick: 0,
          spawnPoint: { x: 3421, y: 6435 },
          dyingTick: 0,
          deathTick: 0,
          deathPoint: { x: 0, y: 0 },
          type: RoomNpcType.BASIC,
        },
      },
      80,
      eventsByTick,
      eventsByType,
    );
    const rock = new ObjectEntity(
      { x: 3423, y: 6433 },
      {
        kind: 'image',
        url: '/images/objects/mokhaiotl-rock.png',
        layFlat: false,
      },
      'Rock',
      1,
      '#958442',
    );

    const { result } = renderHook(() =>
      useMapEntities(challenge, playerState, npcState, 80, {
        customEntitiesForTick: () => [rock],
        modifyEntity: (tick, entity) => {
          if (entity instanceof NpcEntity) {
            entity.label = `${tick}`;
          }
          return entity;
        },
      }),
    );

    expect(result.current(34)).toMatchObject([
      { name: '1Ogp', position: { x: 3422, y: 6433 } },
      { roomId: 56656, label: '34' },
      rock,
    ]);
  });

  it('sets shields from NPC properties', () => {
    const challenge = { party: [] } as unknown as Challenge;
    const events: NpcUpdateEvent[] = [
      {
        tick: 63,
        type: EventType.NPC_UPDATE as const,
        stage: Stage.MOKHAIOTL_DELVE_8,
        xCoord: 3549,
        yCoord: 6435,
        npc: {
          roomId: 46703,
          id: 14708,
          hitpoints: 33096355,
          prayers: 0,
          mokhaiotl: { charging: false, shield: 26214900 },
        },
      },
      {
        tick: 64,
        type: EventType.NPC_UPDATE as const,
        stage: Stage.MOKHAIOTL_DELVE_8,
        xCoord: 3549,
        yCoord: 6435,
        npc: {
          roomId: 46703,
          id: 14708,
          hitpoints: 33096355,
          prayers: 0,
          mokhaiotl: { charging: false, shield: 23003636 },
        },
      },
    ];
    const [eventsByTick, eventsByType] = buildEventMaps(events);
    const npcState = computeNpcState(
      {
        46703: {
          roomId: 46703,
          spawnNpcId: 14707,
          spawnTick: 0,
          spawnPoint: { x: 3549, y: 6435 },
          dyingTick: 0,
          deathTick: 0,
          deathPoint: { x: 0, y: 0 },
          type: RoomNpcType.BASIC,
        },
      },
      65,
      eventsByTick,
      eventsByType,
    );

    const { result } = renderHook(() =>
      useMapEntities(challenge, new Map(), npcState, 65),
    );

    expect([63, 64].map((tick) => result.current(tick))).toMatchObject([
      [
        {
          roomId: 46703,
          shield: { current: new SkillLevel(400, 500), previous: undefined },
        },
      ],
      [
        {
          roomId: 46703,
          shield: {
            current: new SkillLevel(351, 500),
            previous: new SkillLevel(400, 500),
          },
        },
      ],
    ]);
  });
});

describe('usePlayingState', () => {
  describe('keyboard shortcuts', () => {
    it('ignores modifier key combinations', () => {
      const { result } = renderHook(() => usePlayingState(0, 100, true));

      const events = [
        new KeyboardEvent('keydown', {
          key: 'ArrowLeft',
          metaKey: true,
          cancelable: true,
        }),
        new KeyboardEvent('keydown', {
          key: 'ArrowRight',
          altKey: true,
          cancelable: true,
        }),
        new KeyboardEvent('keydown', {
          key: 'l',
          ctrlKey: true,
          cancelable: true,
        }),
        new KeyboardEvent('keydown', {
          key: ' ',
          metaKey: true,
          cancelable: true,
        }),
      ];

      act(() => {
        for (const event of events) {
          window.dispatchEvent(event);
        }
      });

      for (const event of events) {
        expect(event.defaultPrevented).toBe(false);
      }
      expect(result.current.following).toBe(true);
      expect(result.current.currentTick).toBe(99);
      expect(result.current.playing).toBe(false);
    });

    it('pauses instead of starting playback when Space is pressed while following live', () => {
      const { result } = renderHook(() => usePlayingState(0, 100, true));
      expect(result.current.following).toBe(true);
      expect(result.current.playing).toBe(false);

      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: ' ', cancelable: true }),
        );
      });

      expect(result.current.following).toBe(false);
      expect(result.current.playing).toBe(false);
      expect(result.current.currentTick).toBe(99);

      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: ' ', cancelable: true }),
        );
      });

      expect(result.current.playing).toBe(true);
    });

    it('only handles L when streaming', () => {
      const nonLive = renderHook(() => usePlayingState(0, 100, false));
      const nonLiveEvent = new KeyboardEvent('keydown', {
        key: 'l',
        cancelable: true,
      });

      act(() => {
        window.dispatchEvent(nonLiveEvent);
      });

      expect(nonLiveEvent.defaultPrevented).toBe(false);
      expect(nonLive.result.current.following).toBe(false);
      expect(nonLive.result.current.currentTick).toBe(0);
      nonLive.unmount();

      const live = renderHook(() => usePlayingState(0, 100, true));
      act(() => {
        live.result.current.setTick(20);
      });
      expect(live.result.current.following).toBe(false);
      expect(live.result.current.currentTick).toBe(20);

      const liveEvent = new KeyboardEvent('keydown', {
        key: 'L',
        cancelable: true,
      });
      act(() => {
        window.dispatchEvent(liveEvent);
      });

      expect(liveEvent.defaultPrevented).toBe(true);
      expect(live.result.current.following).toBe(true);
      expect(live.result.current.currentTick).toBe(99);
    });

    it('ignores Space when a button is focused', () => {
      const { result } = renderHook(() => usePlayingState(0, 100, false));
      const button = document.createElement('button');
      document.body.appendChild(button);
      button.focus();

      const event = new KeyboardEvent('keydown', {
        key: ' ',
        bubbles: true,
        cancelable: true,
      });
      act(() => {
        button.dispatchEvent(event);
      });

      expect(event.defaultPrevented).toBe(false);
      expect(result.current.playing).toBe(false);
      document.body.removeChild(button);
    });
  });

  it('returns the new tick from advanceTick', () => {
    const recorded = renderHook(() => usePlayingState(1, 4, false));
    act(() => {
      recorded.result.current.setPlaying(true);
    });
    const newTicks: (number | null)[] = [];
    for (let step = 0; step < 3; step++) {
      act(() => {
        newTicks.push(recorded.result.current.advanceTick());
      });
    }

    expect(newTicks).toEqual([2, 3, null]);
    expect(recorded.result.current.currentTick).toBe(1);
    expect(recorded.result.current.playing).toBe(false);
    recorded.unmount();

    const live = renderHook(() => usePlayingState(0, 100, true));
    let liveTick: number | null = 0;
    act(() => {
      liveTick = live.result.current.advanceTick();
    });

    expect(liveTick).toBeNull();
    expect(live.result.current.following).toBe(true);
    expect(live.result.current.currentTick).toBe(99);
  });
});

describe('useStageEvents', () => {
  const originalFetch = globalThis.fetch;

  const mockChallenge = {
    type: ChallengeType.TOB,
    uuid: 'test-uuid',
    party: [{ username: 'Player1' }],
    splits: {
      [SplitType.TOB_MAIDEN]: 100,
      [SplitType.TOB_BLOAT]: 80,
    },
    tobRooms: {
      maiden: { npcs: {} },
      bloat: { npcs: {} },
      nylocas: null,
      sotetseg: null,
      xarpus: null,
      verzik: null,
    },
  } as unknown as TobRaid;

  function wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(
      ChallengeContext.Provider,
      {
        value: [
          mockChallenge,
          () => {
            /* noop */
          },
        ],
      },
      children,
    );
  }

  function mockResponse(
    status: number,
    body: unknown = null,
    headers: Record<string, string> = {},
  ): Response {
    const normalizedHeaders = new Map(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
    );
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: {
        get: (name: string) =>
          normalizedHeaders.get(name.toLowerCase()) ?? null,
      },
      json: () => Promise.resolve(body),
    } as unknown as Response;
  }

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('shows a rate limit error on a long Retry-After and recovers after retry()', async () => {
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce(
        mockResponse(
          429,
          { error: 'rate_limit_exceeded' },
          {
            'Retry-After': '45',
          },
        ),
      )
      .mockResolvedValueOnce(
        mockResponse(200, [
          {
            tick: 1,
            type: EventType.PLAYER_UPDATE,
            stage: Stage.TOB_MAIDEN,
            xCoord: 3170,
            yCoord: 4447,
            player: {
              source: DataSource.SECONDARY,
              name: 'Player1',
              offCooldownTick: 0,
              prayerSet: 0,
            },
          },
        ]),
      );
    globalThis.fetch = mockFetch;

    const { result } = renderHook(
      () => useStageEvents<TobRaid>(Stage.TOB_MAIDEN),
      { wrapper },
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.error).toBe('rate-limited');
    expect(result.current.events).toEqual([]);

    act(() => {
      result.current.retry();
    });
    expect(result.current.loading).toBe(true);
    expect(result.current.error).toBeNull();

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.events).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('shows a generic error on a non-retryable error status', async () => {
    globalThis.fetch = jest.fn().mockResolvedValueOnce(mockResponse(404));

    const { result } = renderHook(
      () => useStageEvents<TobRaid>(Stage.TOB_MAIDEN),
      { wrapper },
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.error).toBe('error');
    expect(result.current.events).toEqual([]);
  });

  it('keeps loading true across retries until events load', async () => {
    jest.useFakeTimers();
    try {
      const mockFetch = jest
        .fn()
        .mockResolvedValueOnce(mockResponse(429, '<html>429</html>'))
        .mockResolvedValueOnce(mockResponse(429, '<html>429</html>'))
        .mockResolvedValueOnce(
          mockResponse(200, [
            {
              tick: 1,
              type: EventType.PLAYER_UPDATE,
              stage: Stage.TOB_MAIDEN,
              xCoord: 3170,
              yCoord: 4447,
              player: {
                source: DataSource.SECONDARY,
                name: 'Player1',
                offCooldownTick: 0,
                prayerSet: 0,
              },
            },
          ]),
        );
      globalThis.fetch = mockFetch;

      const loadingSnapshots: boolean[] = [];
      const { result } = renderHook(
        () => {
          const state = useStageEvents<TobRaid>(Stage.TOB_MAIDEN);
          loadingSnapshots.push(state.loading);
          return state;
        },
        { wrapper },
      );

      // First attempt returns 429; hook stays loading during the first backoff.
      await act(async () => {
        await Promise.resolve();
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(result.current.loading).toBe(true);
      expect(result.current.error).toBeNull();

      // Advance past first retry wait (150–300 ms); second attempt returns 429.
      await act(async () => {
        await jest.advanceTimersByTimeAsync(300);
      });
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(result.current.loading).toBe(true);
      expect(result.current.error).toBeNull();

      // Advance past second retry wait (300–600 ms); third attempt succeeds.
      await act(async () => {
        await jest.advanceTimersByTimeAsync(600);
      });
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.events).toHaveLength(1);

      // Loading remained true on every render until the final resolved render.
      expect(loadingSnapshots.slice(0, -1).every(Boolean)).toBe(true);
      expect(loadingSnapshots.at(-1)).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('aborts an in-flight request on stage change and unmount', async () => {
    const signals: AbortSignal[] = [];
    const mockFetch = jest.fn(
      (_url: string | URL | Request, init?: RequestInit) => {
        if (init?.signal !== undefined && init.signal !== null) {
          signals.push(init.signal);
        }
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(
              new DOMException('The operation was aborted.', 'AbortError'),
            );
          });
        });
      },
    );
    globalThis.fetch = mockFetch;

    const { result, rerender, unmount } = renderHook(
      ({ stage }: { stage: Stage }) => useStageEvents<TobRaid>(stage),
      {
        initialProps: { stage: Stage.TOB_MAIDEN },
        wrapper,
      },
    );

    await waitFor(() => {
      expect(signals).toHaveLength(1);
    });
    expect(result.current.loading).toBe(true);
    expect(signals[0].aborted).toBe(false);

    rerender({ stage: Stage.TOB_BLOAT });

    await waitFor(() => {
      expect(signals).toHaveLength(2);
    });
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
    expect(result.current.loading).toBe(true);

    unmount();
    expect(signals[1].aborted).toBe(true);
  });
});
