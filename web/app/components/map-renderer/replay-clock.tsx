'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';

import { useReplayContext } from './replay-context';

/** Advances a tick timer based on Three.js's internal clock. */
export default function ReplayClock() {
  const { config, playing, currentTick, onTick, playbackTick, replayTime } =
    useReplayContext();
  const lastTickTime = useRef<number | null>(null);

  const seekRef = useRef<{ hasSeeked: boolean; tick: number }>({
    hasSeeked: false,
    tick: currentTick,
  });

  const tickDuration = config.tickDuration;

  useEffect(() => {
    if (seekRef.current.tick !== currentTick) {
      seekRef.current = { hasSeeked: true, tick: currentTick };
    }
    if (playbackTick.current !== currentTick) {
      playbackTick.current = null;
    }
    replayTime.current = currentTick * tickDuration;
  }, [currentTick, tickDuration, playbackTick, replayTime]);

  useFrame((state, delta) => {
    const currentTime = state.clock.getElapsedTime() * 1000;

    // A manual seek (or any external change) has occurred.
    // Reset the timer to grant a full tick duration for the new tick.
    if (seekRef.current.hasSeeked) {
      lastTickTime.current = currentTime;
      seekRef.current.hasSeeked = false;
    }

    if (!playing) {
      // If paused, keep pushing the timer's start time forward so there isn't
      // a time gap when resuming playback.
      lastTickTime.current = currentTime;
      playbackTick.current = null;
      return;
    }

    replayTime.current += delta * 1000;

    lastTickTime.current ??= currentTime;

    const elapsed = currentTime - lastTickTime.current;

    if (elapsed >= config.tickDuration) {
      seekRef.current.tick++;
      lastTickTime.current += config.tickDuration;
      playbackTick.current = onTick();
    }
  });

  return null;
}

export function TimeoutReplayClock() {
  const { config, playing, currentTick, onTick } = useReplayContext();
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const onVisibilityChange = () => setHidden(document.hidden);
    onVisibilityChange();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    if (!playing || hidden) {
      return;
    }

    const timeout = window.setTimeout(onTick, config.tickDuration);
    return () => window.clearTimeout(timeout);
  }, [playing, hidden, currentTick, onTick, config.tickDuration]);

  return null;
}
