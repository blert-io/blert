'use client';

import { Npc, Stage, stageName, TfaRaid } from '@blert/common';
import { useGLTF } from '@react-three/drei';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';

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
  MapDefinition,
  ObjectEntity,
  ProjectileEntity,
  ReplayConfig,
  SpotAnimEntity,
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

import { ENTITY_MODELS, entitiesByTick } from './entities';

import bossStyles from '../style.module.scss';
import styles from './style.module.scss';

const OCELLUS_MAP_DEFINITION: MapDefinition = {
  baseX: 4096,
  baseY: 5632,
  width: 64,
  height: 64,
  plane: 1,
  initialCameraPosition: { x: 4127, y: 5673 },
  hideOsrsMapTiles: true,
};

const MODEL_PRELOAD_TICKS_AHEAD = 10;

const PHASE_END_TYPES = new Set<string | undefined>([
  'TFA_OCELLUS_P1_END',
  'TFA_OCELLUS_P2_END',
  'TFA_OCELLUS_P3_QUADRANT_1_END',
  'TFA_OCELLUS_P3_QUADRANT_2_END',
  'TFA_OCELLUS_P3_QUADRANT_3_END',
]);

export default function OcellusPage() {
  const display = useDisplay();

  const compact = display.isCompact();

  const mapDefinition = useMemo(() => {
    const initialZoom = compact ? 12.5 : 21;
    return {
      ...OCELLUS_MAP_DEFINITION,
      initialZoom,
    };
  }, [compact]);

  const {
    challenge,
    totalTicks,
    eventsByTick,
    eventsByType,
    playerState,
    npcState,
    bcf,
    loading,
    error,
    retry,
    isLive,
    isStreaming,
  } = useStageEvents<TfaRaid>(Stage.TFA_OCELLUS);

  const timeline = useBossPageTimeline(bcf);
  const splits = useMemo(
    () =>
      timeline.display
        .getSplits()
        .filter((split) => !PHASE_END_TYPES.has(split.phaseType)),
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

  const [replayConfig, setReplayConfig] = useState<ReplayConfig | null>(null);
  const interpolating = playing && replayConfig?.interpolationEnabled === true;

  const { selectedActor, setSelectedActor } = useContext(ActorContext);

  const ocellusNpc = useMemo(
    () =>
      npcState.values().find((npc) => Npc.isOcellus(npc.spawnNpcId)) ?? null,
    [npcState],
  );

  const ocellusData = challenge?.tfa.bosses.find(
    (boss) => boss.stage === Stage.TFA_OCELLUS,
  );
  const recordingStartTick = ocellusData?.offset ?? 0;

  const entities = useMemo(
    () =>
      entitiesByTick(
        ocellusNpc,
        playerState,
        eventsByTick,
        eventsByType,
        recordingStartTick,
        totalTicks,
        interpolating,
      ),
    [
      ocellusNpc,
      playerState,
      eventsByTick,
      eventsByType,
      recordingStartTick,
      totalTicks,
      interpolating,
    ],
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
    { customEntitiesForTick },
  );
  const preloads = usePreloads(npcState, isLive);

  useEffect(() => {
    for (const url of ENTITY_MODELS) {
      useGLTF.preload(url);
    }
  }, []);

  useEffect(() => {
    if (!playing) {
      return;
    }
    const lastPreloadTick = Math.min(
      currentTick + MODEL_PRELOAD_TICKS_AHEAD,
      entities.length - 1,
    );
    for (let tick = currentTick; tick <= lastPreloadTick; tick++) {
      for (const entity of entities[tick]) {
        if (
          entity instanceof ObjectEntity &&
          entity.appearance.kind === 'model'
        ) {
          useGLTF.preload(entity.appearance.url);
        } else if (entity instanceof SpotAnimEntity) {
          useGLTF.preload(entity.data.definition.modelUrl);
        } else if (entity instanceof ProjectileEntity) {
          useGLTF.preload(entity.data.definition.modelUrl);
        }
      }
    }
  }, [playing, currentTick, entities]);

  if (loading || challenge === null) {
    return <Loading />;
  }

  if (error !== null) {
    return <StageLoadError error={error} onRetry={retry} />;
  }

  if (!isLive && ocellusData === undefined) {
    return <MissingStageData stage={Stage.TFA_OCELLUS} />;
  }

  const sections: BossFightOverviewSection[] = [];

  if (splits.length > 0) {
    sections.push({
      title: 'Splits',
      content: (
        <div className={styles.phaseTimes}>
          {splits.map((split) => (
            <div key={split.tick} className={styles.phaseTime}>
              <span className={styles.phaseLabel}>{split.splitName}</span>
              <button
                className={styles.phaseValue}
                onClick={() => setTick(split.tick)}
              >
                {ticksToFormattedSeconds(split.tick)}
              </button>
            </div>
          ))}
        </div>
      ),
    });
  }

  return (
    <>
      <div className={bossStyles.overview}>
        <BossFightOverview
          name={stageName(Stage.TFA_OCELLUS)}
          image="/images/tfa/ocellus.webp"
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
          width={compact ? 340 : 600}
          height={compact ? 340 : 600}
          currentTick={currentTick}
          advanceTick={advanceTick}
          onConfigChange={setReplayConfig}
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
