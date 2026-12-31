'use client';

import { NpcId, SplitType, Stage, stageName, TfaRaid } from '@blert/common';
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
} from '@/components/map-renderer';
import MissingStageData from '@/components/missing-stage-data';
import StageLoadError from '@/components/stage-load-error';
import { useDisplay } from '@/display';
import {
  useMapEntities,
  usePlayingState,
  usePreloads,
  useStageEvents,
} from '@/utils/boss-room-state';
import { ticksToFormattedSeconds } from '@/utils/tick';

import bossStyles from '../style.module.scss';
import {
  ANIMATED_SWORD_MODEL_URL,
  ANIMATED_SWORD_POSE_ANIMATION,
  entitiesByTick,
  ENTITY_MODELS,
} from './entities';

const EZEKIEL_MAP_DEFINITION: MapDefinition = {
  baseX: 4040,
  baseY: 5512,
  width: 48,
  height: 48,
  initialCameraPosition: { x: 4063.5, y: 5535 },
};

function modifyEntity(_tick: number, entity: AnyEntity): AnyEntity {
  if (entity.type !== EntityType.NPC) {
    return entity;
  }

  const npcEntity = entity as NpcEntity;
  if ((npcEntity.id as NpcId) === NpcId.EZEKIEL_ANIMATED_SWORD) {
    npcEntity.options.appearance = {
      kind: 'model',
      url: ANIMATED_SWORD_MODEL_URL,
      poseAnimation: {
        id: ANIMATED_SWORD_POSE_ANIMATION,
        cycleWhileNotInterpolating: 0,
      },
    };
  }
  return entity;
}

export default function EzekielPage() {
  const display = useDisplay();

  const compact = display.isCompact();

  const mapDefinition = useMemo(() => {
    const initialZoom = compact ? 10.5 : 23;
    return {
      ...EZEKIEL_MAP_DEFINITION,
      initialZoom,
    };
  }, [compact]);

  const {
    challenge,
    totalTicks,
    eventsByTick,
    playerState,
    npcState,
    bcf,
    loading,
    error,
    retry,
    isLive,
    isStreaming,
  } = useStageEvents<TfaRaid>(Stage.TFA_EZEKIEL);

  const timeline = useBossPageTimeline(bcf);
  const splits = useMemo(() => timeline.display.getSplits(), [timeline]);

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

  const ezekielNpc = useMemo(
    () =>
      npcState
        .values()
        .find((npc) => (npc.spawnNpcId as NpcId) === NpcId.EZEKIEL) ?? null,
    [npcState],
  );

  const entities = useMemo(
    () => entitiesByTick(ezekielNpc, eventsByTick, totalTicks),
    [ezekielNpc, eventsByTick, totalTicks],
  );

  const customEntitiesForTick = useCallback(
    (tick: number): AnyEntity[] => entities[tick] ?? [],
    [entities],
  );

  const getEntities = useMapEntities(
    challenge,
    playerState,
    npcState,
    totalTicks,
    { modifyEntity, customEntitiesForTick },
  );
  const preloads = usePreloads(npcState, isLive);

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

  const ezekiel = challenge.tfa.bosses.find(
    (boss) => boss.stage === Stage.TFA_EZEKIEL,
  );
  if (!isLive && ezekiel === undefined) {
    return <MissingStageData stage={Stage.TFA_EZEKIEL} />;
  }

  const sections: BossFightOverviewSection[] = [];

  const enrageTick = challenge.splits[SplitType.TFA_EZEKIEL_ENRAGE];
  if (enrageTick !== undefined) {
    sections.push({
      title: 'Splits',
      content: (
        <div className={bossStyles.phaseTimes}>
          <div className={bossStyles.phaseTime}>
            <span className={bossStyles.phaseLabel}>Enrage</span>
            <button
              className={bossStyles.phaseValue}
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
          name={stageName(Stage.TFA_EZEKIEL)}
          image="/images/tfa/ezekiel.webp"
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
