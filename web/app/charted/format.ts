import { challengeName, ChallengeMode, ChallengeType } from '@blert/common';

import { TICK_MS } from '@/utils/tick';
import { MS_PER_HOUR, MS_PER_MINUTE } from '@/utils/time';

export function recordedChallengeName(
  type: ChallengeType,
  mode: ChallengeMode,
): string {
  return mode === ChallengeMode.TOB_HARD
    ? 'Hard Mode ToB'
    : challengeName(type);
}

/** Returns a readable wall clock time corresponding to `ticks`. */
export function ticksAsTime(ticks: number): { amount: number; unit: string } {
  const bossingMs = ticks * TICK_MS;
  const [amount, unit] =
    bossingMs < MS_PER_HOUR
      ? [Math.floor(bossingMs / MS_PER_MINUTE), 'minute']
      : [Math.round(bossingMs / MS_PER_HOUR), 'hour'];
  return { amount, unit: amount === 1 ? unit : `${unit}s` };
}
