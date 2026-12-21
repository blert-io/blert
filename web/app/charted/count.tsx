import { useEffect, useRef, useState } from 'react';

import { TICK_MS } from '@/utils/tick';

const COUNT_TICKS = 3;

function countAfterTick(
  total: number,
  tick: number,
  startTick: number,
): number {
  const progress = (tick + 1 - startTick) / COUNT_TICKS;
  const clamped = Math.min(Math.max(progress, 0), 1);
  return Math.round(total * (1 - (1 - clamped) ** 2));
}

function useGlidingValue(value: number, tick: number): number {
  const [shown, setShown] = useState(value);
  const last = useRef({ tick, shown: value });

  useEffect(() => {
    const from = last.current.shown;
    const advancedByOne = tick === last.current.tick + 1;
    last.current.tick = tick;

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (!advancedByOne || reducedMotion) {
      last.current.shown = value;
      setShown(value);
      return;
    }

    const start = performance.now();
    let frame = requestAnimationFrame(function glide(now) {
      const progress = Math.min((now - start) / TICK_MS, 1);
      last.current.shown = from + (value - from) * progress;
      setShown(last.current.shown);
      if (progress < 1) {
        frame = requestAnimationFrame(glide);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [value, tick]);

  return shown;
}

/** Smoothly counts up to `total` between `startTick` and `tick`. */
export function Count({
  total,
  tick,
  startTick,
  className,
}: {
  total: number;
  tick: number;
  startTick: number;
  className?: string;
}) {
  const shown = useGlidingValue(countAfterTick(total, tick, startTick), tick);

  return (
    <span
      className={className}
      style={
        { '--characters': total.toLocaleString().length } as React.CSSProperties
      }
    >
      {Math.round(shown).toLocaleString()}
    </span>
  );
}
