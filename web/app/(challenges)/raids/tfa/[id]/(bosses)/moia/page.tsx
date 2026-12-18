'use client';

import {
  EventType,
  Npc,
  SplitType,
  Stage,
  stageName,
  TfaMoiaChantEvent,
  TfaRaid,
} from '@blert/common';
import { useGLTF } from '@react-three/drei';
import { useCallback, useContext, useEffect, useMemo } from 'react';

import { ActorContext } from '@/(challenges)/raids/tfa/context';
import BossFightOverview, {
  BossFightOverviewSection,
} from '@/components/boss-fight-overview';
import BossPageAttackTimeline, {
  useBossPageTimeline,
} from '@/components/boss-page-attack-timeline';
import BossPageControls from '@/components/boss-page-controls';
import BossPageParty from '@/components/boss-page-party';
import BossPageReplay from '@/components/boss-page-replay';
import Loading from '@/components/loading';
import {
  AnyEntity,
  EntityType,
  MapDefinition,
  NpcEntity,
  overheadTextByTick,
} from '@/components/map-renderer';
import MissingStageData from '@/components/missing-stage-data';
import StageLoadError from '@/components/stage-load-error';
import { useDisplay } from '@/display';
import {
  useMapEntities,
  usePlayingState,
  usePreloads,
  useStableEvents,
  useStageEvents,
} from '@/utils/boss-room-state';
import { ticksToFormattedSeconds } from '@/utils/tick';

import {
  binderSpawnsByTick,
  ENTITY_MODELS,
  ENTITY_TEXTURES,
  projectilesByTick,
} from './entities';

import bossStyles from '../style.module.scss';
import styles from './style.module.scss';

const MOIA_MAP_DEFINITION: MapDefinition = {
  baseX: 4040,
  baseY: 5640,
  width: 48,
  height: 48,
  initialCameraPosition: { x: 4062.5, y: 5663 },
};

export default function MoiaPage() {
  const display = useDisplay();

  const compact = display.isCompact();

  const mapDefinition = useMemo(() => {
    const initialZoom = compact ? 10.5 : 24;
    return {
      ...MOIA_MAP_DEFINITION,
      initialZoom,
    };
  }, [compact]);

  const {
    challenge,
    totalTicks,
    playerState,
    npcState,
    eventsByType,
    bcf,
    loading,
    error,
    retry,
    isLive,
    isStreaming,
  } = useStageEvents<TfaRaid>(Stage.TFA_MOIA);

  const timeline = useBossPageTimeline(bcf);
  const splits = useMemo(
    () =>
      timeline.display
        .getSplits()
        .filter((split) => split.phaseType !== 'TFA_MOIA_CHANT'),
    [timeline],
  );

  const {
    currentTick,
    setTick,
    playing,
    setPlaying,
    advanceTick,
    following,
    jumpToLive,
  } = usePlayingState(1, totalTicks, isStreaming);

  const { selectedActor, setSelectedActor } = useContext(ActorContext);

  const moiaNpc = useMemo(
    () => npcState.values().find((npc) => Npc.isMoia(npc.spawnNpcId)) ?? null,
    [npcState],
  );

  const projectiles = useMemo(
    () =>
      moiaNpc === null
        ? []
        : projectilesByTick(moiaNpc, playerState, totalTicks),
    [moiaNpc, playerState, totalTicks],
  );

  const binderSpawns = useMemo(
    () => binderSpawnsByTick(npcState, totalTicks),
    [npcState, totalTicks],
  );

  const customEntitiesForTick = useCallback(
    (tick: number): AnyEntity[] => [
      ...(projectiles[tick] ?? []),
      ...(binderSpawns[tick] ?? []),
    ],
    [projectiles, binderSpawns],
  );

  const chantEvents = useStableEvents<TfaMoiaChantEvent>(
    eventsByType,
    EventType.TFA_MOIA_CHANT,
  );

  const overheadTexts = useMemo(
    () =>
      overheadTextByTick(
        chantEvents.slice(1).map(({ tick }) => ({ tick, text: 'Again!' })),
        totalTicks,
      ),
    [chantEvents, totalTicks],
  );

  const modifyEntity = useCallback(
    (tick: number, entity: AnyEntity) => {
      if (entity.type !== EntityType.NPC) {
        return entity;
      }
      const npcEntity = entity as NpcEntity;
      if (npcEntity.roomId === moiaNpc?.roomId) {
        npcEntity.overheadText = overheadTexts[tick] ?? null;
      }
      return npcEntity;
    },
    [moiaNpc, overheadTexts],
  );

  const getEntities = useMapEntities(
    challenge,
    playerState,
    npcState,
    totalTicks,
    { modifyEntity, customEntitiesForTick },
  );
  const npcPreloads = usePreloads(npcState, isLive);
  const preloads = useMemo(
    () => [...npcPreloads, ...ENTITY_TEXTURES],
    [npcPreloads],
  );

  useEffect(() => {
    for (const url of ENTITY_MODELS) {
      useGLTF.preload(url);
    }
  }, []);

  if (loading || challenge === null) {
    return <Loading />;
  }

  if (error !== null) {
    return <StageLoadError error={error} onRetry={retry} />;
  }

  const moia = challenge.tfa.bosses.find(
    (boss) => boss.stage === Stage.TFA_MOIA,
  );
  if (!isLive && moia === undefined) {
    return <MissingStageData stage={Stage.TFA_MOIA} />;
  }

  const sections: BossFightOverviewSection[] = [];

  const enrageTick = challenge.splits[SplitType.TFA_MOIA_ENRAGE];
  if (enrageTick !== undefined) {
    sections.push({
      title: 'Splits',
      content: (
        <div className={styles.phaseTimes}>
          <div className={styles.phaseTime}>
            <span className={styles.phaseLabel}>Enrage</span>
            <button
              className={styles.phaseValue}
              onClick={() => setTick(enrageTick)}
            >
              {ticksToFormattedSeconds(enrageTick)}
            </button>
          </div>
        </div>
      ),
    });
  }

  return (
    <>
      <div className={bossStyles.overview}>
        <BossFightOverview
          name={stageName(Stage.TFA_MOIA)}
          image="/images/tfa/moia.webp"
          time={totalTicks}
          sections={sections}
        />
      </div>

      <div className={bossStyles.timeline}>
        <BossPageAttackTimeline
          currentTick={currentTick}
          playerState={playerState}
          updateTickOnPage={setTick}
          npcs={npcState}
          timeline={timeline}
          liveFollowing={following}
        />
      </div>

      <div className={bossStyles.replayAndParty}>
        <BossPageReplay
          entities={getEntities(currentTick)}
          preloads={preloads}
          mapDef={mapDefinition}
          playing={playing}
          width={compact ? 340 : 800}
          height={compact ? 220 : 500}
          currentTick={currentTick}
          advanceTick={advanceTick}
        />
        <BossPageParty
          party={challenge.party.map((player) => player.username)}
          playerState={playerState}
          currentTick={currentTick}
          selectedActor={selectedActor}
          setSelectedActor={setSelectedActor}
        />
      </div>

      <BossPageControls
        currentlyPlaying={playing}
        firstTick={1}
        totalTicks={totalTicks}
        currentTick={currentTick}
        updateTick={setTick}
        updatePlayingState={setPlaying}
        splits={splits}
        following={following}
        onJumpToLive={isStreaming ? jumpToLive : undefined}
      />
    </>
  );
}
