import {
  Challenge,
  ChallengeType,
  ColosseumChallenge,
  Coords,
  Event,
  EventType,
  InfernoChallenge,
  MokhaiotlChallenge,
  RoomNpcMap as RawRoomNpcMap,
  RoomNpcType,
  Skill,
  SkillLevel,
  SplitType,
  Stage,
  TfaRaid,
  TobRaid,
  TobRooms,
  fetchWithRetry,
  getNpcDefinition,
  isAbortError,
} from '@blert/common';
import { useSearchParams } from 'next/navigation';
import {
  SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { ChallengeContext, useLiveChallenge } from '@/challenge-context';
import { AnyEntity, NpcEntity, PlayerEntity } from '@/components/map-renderer';
import { relevantSplitsForStage } from '@/utils/challenge';
import { isEditableTarget } from '@/utils/dom';
import { useLiveStageState } from '@/utils/live-stage-state';
import { clamp } from '@/utils/math';

import { challengeApiUrl, npcImageUrl } from './url';

export * from './stage-state';

import {
  buildEventMaps,
  computeNpcState,
  computePlayerState,
  EventState,
  NpcProperties,
  PlayerStateMap,
  RoomNpcMap,
  StageEventsError,
  StageEventsState,
  StageState,
  toBcf,
} from './stage-state';

/**
 * Returns a stable reference to the events of a given type from the event map.
 * The reference only changes when the filtered contents change.
 *
 * @param eventsByType The event map from which to extract events.
 * @param type The event type to extract.
 * @param filter Optional filter function to restrict which events are included.
 * @returns A stable reference to the filtered events of the given type.
 */
export function useStableEvents<T extends Event>(
  eventsByType: Partial<Record<EventType, Event[]>>,
  type: EventType,
  filter?: (event: T) => boolean,
): T[] {
  const ref = useRef<T[]>([]);
  const rawCountRef = useRef(0);
  const rawCount = eventsByType[type]?.length ?? 0;

  if (rawCountRef.current !== rawCount) {
    rawCountRef.current = rawCount;
    let result: T[];
    if (filter !== undefined) {
      result = ((eventsByType[type] ?? []) as T[]).filter(filter);
    } else {
      result = ((eventsByType[type] ?? []) as T[]).slice();
    }
    if (ref.current.length !== result.length) {
      ref.current = result;
    }
  }

  return ref.current;
}

export const usePlayingState = (
  firstTick: number,
  totalTicks: number,
  isStreaming = false,
) => {
  const searchParams = useSearchParams();
  const initialTick = Number.parseInt(
    searchParams.get('tick') ?? String(firstTick),
    10,
  );
  const normalizedInitialTick = Number.isNaN(initialTick)
    ? firstTick
    : initialTick;
  const maxTick = Math.max(firstTick, totalTicks - 1);

  const [currentTick, setCurrentTick] = useState(() =>
    isStreaming ? maxTick : clamp(normalizedInitialTick, firstTick, maxTick),
  );
  const [playing, setPlaying] = useState(false);
  const [following, setFollowing] = useState(isStreaming);
  const effectiveTickRef = useRef(currentTick);

  // Keep a synced tick reference for functional updates while following.
  const displayTick = following ? maxTick : currentTick;
  effectiveTickRef.current = displayTick;

  const setTick = useCallback(
    (tickOrUpdater: SetStateAction<number>) => {
      setFollowing(false);
      const baseTick = effectiveTickRef.current;
      const nextTick =
        typeof tickOrUpdater === 'number'
          ? tickOrUpdater
          : tickOrUpdater(baseTick);
      const clampedTick = clamp(
        Number.isNaN(nextTick) ? firstTick : nextTick,
        firstTick,
        maxTick,
      );
      effectiveTickRef.current = clampedTick;
      setCurrentTick(clampedTick);
    },
    [firstTick, maxTick],
  );

  /** Returns new tick, or `null` if playback did not step forward. */
  const advanceTick = useCallback((): number | null => {
    const tick = effectiveTickRef.current;

    if (tick < maxTick) {
      const nextTick = tick + 1;
      effectiveTickRef.current = nextTick;
      setCurrentTick(nextTick);
      return nextTick;
    }

    if (isStreaming) {
      setFollowing(true);
      return null;
    }

    setPlaying(false);
    effectiveTickRef.current = firstTick;
    setCurrentTick(firstTick);
    return null;
  }, [firstTick, maxTick, isStreaming]);

  const jumpToLive = useCallback(() => {
    effectiveTickRef.current = maxTick;
    setFollowing(true);
    setPlaying(false);
  }, [maxTick]);

  // Clamp if totalTicks shrinks (e.g. stage change).
  useEffect(() => {
    if (!following) {
      setCurrentTick((tick) => {
        const clampedTick = clamp(tick, firstTick, maxTick);
        effectiveTickRef.current = clampedTick;
        return clampedTick;
      });
    }
  }, [following, firstTick, maxTick]);

  // Sync following with streaming state. When streaming stops, set
  // `currentTick` to the last tick of the stage so the scrubber stays in place.
  const liveTickRef = useRef({ tick: maxTick, wasStreaming: isStreaming });
  liveTickRef.current.tick = maxTick;

  useEffect(() => {
    if (liveTickRef.current.wasStreaming && !isStreaming) {
      effectiveTickRef.current = liveTickRef.current.tick;
      setCurrentTick(liveTickRef.current.tick);
    }
    liveTickRef.current.wasStreaming = isStreaming;
    setFollowing(isStreaming);
  }, [isStreaming]);

  const followingRef = useRef(following);
  followingRef.current = following;

  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      const target =
        e.target instanceof Element ? e.target : document.activeElement;
      if (isEditableTarget(target)) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setTick((tick) => tick - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setTick((tick) => tick + 1);
      } else if (e.key === ' ') {
        if (
          target !== null &&
          target.closest('button, a, summary, [role="button"]') !== null
        ) {
          return;
        }
        e.preventDefault();
        if (followingRef.current) {
          setCurrentTick(effectiveTickRef.current);
          setFollowing(false);
          setPlaying(false);
        } else {
          setPlaying((playing) => !playing);
        }
      } else if ((e.key === 'l' || e.key === 'L') && isStreaming) {
        e.preventDefault();
        jumpToLive();
      }
    };

    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [setTick, jumpToLive, isStreaming]);

  return {
    currentTick: displayTick,
    advanceTick,
    setTick,
    playing,
    setPlaying,
    following,
    jumpToLive,
  };
};

type StageInfo = {
  ticks: number;
  npcs: RawRoomNpcMap;
};

export function getStageInfo(
  challenge: Challenge | null,
  stage: Stage,
  attempt?: number,
): StageInfo {
  if (challenge === null) {
    return { ticks: -1, npcs: {} };
  }

  if (challenge.type === ChallengeType.TOB) {
    const raid = challenge as TobRaid;
    let room: keyof TobRooms = 'maiden';
    let split: SplitType;
    switch (stage) {
      case Stage.TOB_MAIDEN:
        room = 'maiden';
        split = SplitType.TOB_MAIDEN;
        break;
      case Stage.TOB_BLOAT:
        room = 'bloat';
        split = SplitType.TOB_BLOAT;
        break;
      case Stage.TOB_NYLOCAS:
        room = 'nylocas';
        split = SplitType.TOB_NYLO_ROOM;
        break;
      case Stage.TOB_SOTETSEG:
        room = 'sotetseg';
        split = SplitType.TOB_SOTETSEG;
        break;
      case Stage.TOB_XARPUS:
        room = 'xarpus';
        split = SplitType.TOB_XARPUS;
        break;
      case Stage.TOB_VERZIK:
        room = 'verzik';
        split = SplitType.TOB_VERZIK_ROOM;
        break;
    }

    return {
      ticks: challenge.splits[split!] ?? -1,
      npcs: raid.tobRooms[room]?.npcs ?? {},
    };
  }

  if (challenge.type === ChallengeType.TFA) {
    const raid = challenge as TfaRaid;
    const [split] = relevantSplitsForStage(stage);
    return {
      ticks: challenge.splits[split] ?? -1,
      npcs: raid.tfa.bosses.find((boss) => boss.stage === stage)?.npcs ?? {},
    };
  }

  if (challenge.type === ChallengeType.COLOSSEUM) {
    const colosseum = challenge as ColosseumChallenge;
    const waveIndex = stage - Stage.COLOSSEUM_WAVE_1;
    const split: SplitType = SplitType.COLOSSEUM_WAVE_1 + waveIndex;
    return {
      ticks: challenge.splits[split] ?? -1,
      npcs: colosseum.colosseum.waves[waveIndex]?.npcs ?? {},
    };
  }

  if (challenge.type === ChallengeType.INFERNO) {
    const inferno = challenge as InfernoChallenge;
    const waveIndex = stage - Stage.INFERNO_WAVE_1;
    return {
      ticks: inferno.inferno.waves[waveIndex]?.ticks ?? -1,
      npcs: inferno.inferno.waves[waveIndex]?.npcs ?? {},
    };
  }

  if (challenge.type === ChallengeType.MOKHAIOTL) {
    const mokhaiotl = challenge as MokhaiotlChallenge;
    let delveIndex;
    if (attempt !== undefined) {
      delveIndex = attempt + 7;
    } else {
      delveIndex = stage - Stage.MOKHAIOTL_DELVE_1;
    }
    return {
      ticks: mokhaiotl.mokhaiotl.delves[delveIndex]?.challengeTicks ?? -1,
      npcs: mokhaiotl.mokhaiotl.delves[delveIndex]?.npcs ?? {},
    };
  }

  return { ticks: -1, npcs: {} };
}

function createEmptyEventState(): EventState {
  return {
    eventsByTick: {},
    eventsByType: {},
    playerState: new Map(),
    npcState: new Map(),
    bcf: {
      version: '1.0',
      name: '',
      description: '',
      config: { totalTicks: 0, rowOrder: [], startTick: 0 },
      timeline: { actors: [], ticks: [] },
    },
  };
}

export function useStageEvents<T extends Challenge>(
  stage: Stage,
  attempt?: number,
): StageEventsState<T> {
  const [rawChallenge] = useContext(ChallengeContext) as [T | null, unknown];
  const live = useLiveChallenge();

  const { isLive, liveSplits, setRequestedStage } = live;

  const challenge = useMemo<T | null>(
    () =>
      rawChallenge !== null
        ? { ...rawChallenge, splits: { ...liveSplits, ...rawChallenge.splits } }
        : null,
    [rawChallenge, liveSplits],
  );

  const hasStaticData = getStageInfo(rawChallenge, stage, attempt).ticks > 0;

  // Request live streaming for a stage that has not yet been processed.
  useEffect(() => {
    if (isLive && !hasStaticData) {
      setRequestedStage(stage);
    }
    return () => setRequestedStage(null);
  }, [isLive, hasStaticData, setRequestedStage, stage]);

  const liveResult = useLiveStageState(
    challenge,
    hasStaticData,
    stage,
    attempt,
  );

  // Cache the last live result for bridging the live to processed transition.
  const previousLiveRef = useRef<StageState<T> | null>(null);
  if (liveResult !== null) {
    previousLiveRef.current = liveResult;
  }

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<StageEventsError | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const retry = useCallback(() => {
    setError(null);
    setLoading(true);
    setRetryCount((c) => c + 1);
  }, []);

  const isLiveStage = liveResult !== null;

  // Atomically set loading to true when transitioning from live to static.
  const [wasLiveStage, setWasLiveStage] = useState(isLiveStage);
  if (wasLiveStage !== isLiveStage) {
    setWasLiveStage(isLiveStage);
    if (wasLiveStage && hasStaticData) {
      setLoading(true);
    }
  }

  // Atomically reset error and loading when stage or attempt changes.
  const [loadedTarget, setLoadedTarget] = useState({ stage, attempt });
  if (loadedTarget.stage !== stage || loadedTarget.attempt !== attempt) {
    setLoadedTarget({ stage, attempt });
    setError(null);
    if (!isLiveStage && hasStaticData) {
      setLoading(true);
    }
  }

  const [events, setEvents] = useState<Event[]>([]);
  const [eventState, setEventState] = useState<EventState>(
    createEmptyEventState,
  );
  const challengeRef = useRef(challenge);

  let { ticks: totalTicks } = getStageInfo(
    challengeRef.current,
    stage,
    attempt,
  );
  if (totalTicks === -1 && events.length > 0) {
    totalTicks = events[events.length - 1].tick;
  }

  useEffect(() => {
    challengeRef.current = challenge;
  }, [challenge]);

  // Fetch events for the stage from the API when static data is available.
  useEffect(() => {
    if (isLiveStage) {
      return;
    }
    if (!hasStaticData) {
      setError(null);
      setLoading(false);
      return;
    }

    const c = challengeRef.current;
    if (c === null) {
      return;
    }

    const controller = new AbortController();
    setError(null);
    setLoading(true);

    const getEvents = async () => {
      let evts: Event[] = [];

      try {
        const url = `${challengeApiUrl(c.type, c.uuid)}/events?stage=${stage}${
          attempt !== undefined ? `&attempt=${attempt}` : ''
        }`;
        const res = await fetchWithRetry(url, { signal: controller.signal });
        if (!res.ok) {
          if (controller.signal.aborted) {
            return;
          }
          setEvents([]);
          setEventState(createEmptyEventState());
          setError(res.status === 429 ? 'rate-limited' : 'error');
          setLoading(false);
          return;
        }
        evts = (await res.json()) as Event[];
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) {
          return;
        }
        setEvents([]);
        setEventState(createEmptyEventState());
        setError('error');
        setLoading(false);
        return;
      }

      if (controller.signal.aborted) {
        return;
      }

      setEvents(evts);

      if (evts.length > 0) {
        const { ticks, npcs } = getStageInfo(c, stage, attempt);
        let totalTicks = ticks;
        if (totalTicks === -1) {
          totalTicks = evts[evts.length - 1].tick;
        }

        const [eventsByTick, eventsByType] = buildEventMaps(evts);
        const playerState = computePlayerState(
          c.party.map((p) => p.username),
          totalTicks,
          eventsByTick,
          eventsByType,
        );
        const npcState = computeNpcState(
          npcs,
          totalTicks,
          eventsByTick,
          eventsByType,
        );

        setEventState({
          eventsByTick,
          eventsByType,
          playerState,
          npcState,
          bcf: toBcf(
            c,
            stage,
            totalTicks,
            eventsByTick,
            eventsByType,
            playerState,
            npcState,
          ),
        });
      } else {
        setEventState(createEmptyEventState());
      }

      setError(null);
      setLoading(false);
    };

    void getEvents();

    return () => {
      controller.abort();
    };
  }, [stage, attempt, isLiveStage, hasStaticData, retryCount]);

  if (liveResult !== null) {
    return { ...liveResult, error: null, retry };
  }

  // When transitioning out of live, bridge with cached live data until static
  // data is fully available.
  if (previousLiveRef.current !== null && (!hasStaticData || loading)) {
    return { ...previousLiveRef.current, error: null, retry };
  }

  previousLiveRef.current = null;

  return {
    challenge,
    events,
    totalTicks,
    loading,
    error,
    retry,
    isLive: false,
    isStreaming: false,
    ...eventState,
  };
}

type CustomEntitiesCallback = (tick: number) => AnyEntity[];
type ModifyEntityCallback = (tick: number, entity: AnyEntity) => AnyEntity;

type CustomEntitiesOptions = {
  customEntitiesForTick?: CustomEntitiesCallback;
  modifyEntity?: ModifyEntityCallback;
};

function buildEntitiesForTick(
  tick: number,
  partyOrb: Record<string, number>,
  playerState: PlayerStateMap,
  npcState: RoomNpcMap,
  modifyEntity: ModifyEntityCallback,
  customEntitiesForTick: CustomEntitiesCallback,
): AnyEntity[] {
  const entitiesForTick: AnyEntity[] = [];

  for (const [playerName, player] of playerState) {
    const ps = player.stateByTick.at(tick);
    if (!ps) {
      continue;
    }

    const orb = partyOrb[playerName] ?? 7;

    let previousPosition: Coords | undefined = undefined;
    let previousHitpoints: SkillLevel | undefined = undefined;
    if (tick > 0) {
      const previousState = player.stateByTick.at(tick - 1);
      if (previousState) {
        previousPosition = { x: previousState.xCoord, y: previousState.yCoord };
        previousHitpoints = previousState.skills[Skill.HITPOINTS];
      }
    }

    const playerEntity = new PlayerEntity(
      { x: ps.xCoord, y: ps.yCoord },
      playerName,
      orb,
      { current: ps.skills[Skill.HITPOINTS], previous: previousHitpoints },
      previousPosition,
    );

    entitiesForTick.push(modifyEntity(tick, playerEntity));
  }

  for (const [roomId, npc] of npcState) {
    const ns = npc.stateByTick[tick];
    if (!ns || getNpcDefinition(ns.id)?.renderable === false) {
      continue;
    }

    let previousPosition: Coords | undefined = undefined;
    let previousHitpoints: SkillLevel | undefined = undefined;
    let previousShield: SkillLevel | undefined = undefined;
    if (tick > 0) {
      const previousState = npc.stateByTick[tick - 1];
      if (previousState) {
        previousPosition = previousState.position;
        previousHitpoints = previousState.hitpoints;
        previousShield = npcShield(previousState.properties);
      }
    }

    let npcEntity = new NpcEntity(
      ns.position,
      ns.id,
      roomId,
      { current: ns.hitpoints, previous: previousHitpoints },
      ns.prayers,
      previousPosition,
    );

    const shield = npcShield(ns.properties);
    if (shield !== undefined) {
      npcEntity.shield = { current: shield, previous: previousShield };
    }

    npcEntity = modifyEntity(tick, npcEntity) as NpcEntity;
    entitiesForTick.push(npcEntity);
  }

  entitiesForTick.push(...customEntitiesForTick(tick));

  return entitiesForTick;
}

function npcShield(properties: NpcProperties): SkillLevel | undefined {
  switch (properties.type) {
    case RoomNpcType.BASIC:
    case RoomNpcType.MOIA:
    case RoomNpcType.OCELLUS:
      return undefined;

    case RoomNpcType.MOKHAIOTL:
    case RoomNpcType.GUARDIAN:
      return properties.value.shield !== undefined
        ? SkillLevel.fromRaw(properties.value.shield)
        : undefined;
  }

  const _exhaustive: never = properties;
  return undefined;
}

/**
 * Returns a function that builds entities for a given tick in a stage, plus
 * accumulated preload entity sprite URLs.
 *
 * @param challenge Challenge to which the stage belongs.
 * @param playerState Player state for the stage.
 * @param npcState NPC state for the stage.
 * @param totalTicks Total number of ticks in the stage.
 * @param options Options to configure the entities.
 * @returns A function that builds entities for a given tick.
 */
export function useMapEntities(
  challenge: Challenge | null,
  playerState: PlayerStateMap,
  npcState: RoomNpcMap,
  totalTicks: number,
  options: CustomEntitiesOptions = {},
): (tick: number) => AnyEntity[] {
  const { customEntitiesForTick = () => [], modifyEntity = (_, e) => e } =
    options;

  const partyOrb = useMemo(() => {
    if (challenge === null) {
      return {};
    }
    return challenge.party.reduce(
      (acc, p, i) => {
        acc[p.username] = i;
        return acc;
      },
      {} as Record<string, number>,
    );
  }, [challenge]);

  return useCallback(
    (tick: number): AnyEntity[] => {
      if (challenge === null || tick < 0 || tick >= totalTicks) {
        return [];
      }
      return buildEntitiesForTick(
        tick,
        partyOrb,
        playerState,
        npcState,
        modifyEntity,
        customEntitiesForTick,
      );
    },
    [
      challenge,
      totalTicks,
      partyOrb,
      playerState,
      npcState,
      modifyEntity,
      customEntitiesForTick,
    ],
  );
}

/**
 * Collects sprite URLs from state maps for preloading.
 *
 * @param npcState NPC state for the stage.
 * @returns Preload URLs for the stage.
 */
export function usePreloads(npcState: RoomNpcMap, skip = false): string[] {
  return useMemo(() => {
    if (skip) {
      return [];
    }
    const urls = new Set<string>();
    for (const [, npc] of npcState) {
      for (const state of npc.stateByTick) {
        if (
          state !== null &&
          getNpcDefinition(state.id)?.renderable !== false
        ) {
          urls.add(npcImageUrl(state.id));
        }
      }
    }
    return Array.from(urls);
  }, [npcState, skip]);
}
