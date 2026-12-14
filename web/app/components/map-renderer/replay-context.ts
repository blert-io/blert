import { createContext, RefObject, useContext } from 'react';

import { TICK_MS } from '@/utils/tick';

import { MapDefinition, ReplayConfig } from './types';

/** Number of client cycles in a tick. */
export const CYCLES_PER_TICK = 30;

export const DEFAULT_REPLAY_CONFIG: ReplayConfig = {
  interpolationEnabled: false,
  tickDuration: TICK_MS,
  debug: false,
};

type ReplayContextType = {
  config: Readonly<ReplayConfig>;
  currentTick: number;
  isFullscreen: boolean;
  mapDefinition: Readonly<MapDefinition>;
  onResetAvailable: (resetFn: () => void) => void;
  onTick: () => number | null;
  playbackTick: RefObject<number | null>;
  playing: Readonly<boolean>;
  referenceHeight: number | null;
  referenceWidth: number | null;
  replayTime: RefObject<number>;
  resetCamera: () => void;
  updateConfig: (updater: (config: ReplayConfig) => ReplayConfig) => void;
};

export const ReplayContext = createContext<ReplayContextType>({
  config: DEFAULT_REPLAY_CONFIG,
  currentTick: 0,
  isFullscreen: false,
  mapDefinition: {
    baseX: 0,
    baseY: 0,
    width: 0,
    height: 0,
  },
  onResetAvailable: () => {
    /* noop */
  },
  onTick: () => null,
  playbackTick: { current: null },
  playing: false,
  referenceHeight: null,
  referenceWidth: null,
  replayTime: { current: 0 },
  resetCamera: () => {
    /* noop */
  },
  updateConfig: () => {
    /* noop */
  },
});

export function useReplayContext(): ReplayContextType {
  const context = useContext(ReplayContext);
  if (!context) {
    throw new Error('useReplayContext must be used within a ReplayProvider');
  }
  return context;
}

/** Returns whether the replay is animating between ticks. */
export function isInterpolating({
  config,
  playing,
}: ReplayContextType): boolean {
  return playing && config.interpolationEnabled;
}

/** Returns whether entities move from their previous to current state. */
export function interpolatesFromPreviousTick(
  replay: ReplayContextType,
): boolean {
  return (
    isInterpolating(replay) &&
    replay.playbackTick.current === replay.currentTick
  );
}

/**
 * Returns the replay's current position in client cycles from the start of the
 * stage. When the replay is not interpolating, this is the start of the current
 * tick.
 */
export function replayCycle(replay: ReplayContextType): number {
  const { config, currentTick, replayTime } = replay;
  if (!isInterpolating(replay)) {
    return currentTick * CYCLES_PER_TICK;
  }
  const progress = replayTime.current / config.tickDuration - currentTick;
  return (currentTick + Math.min(Math.max(progress, 0), 1)) * CYCLES_PER_TICK;
}

export function cycleToTick(cycle: number): number {
  return Math.floor(cycle / CYCLES_PER_TICK);
}
