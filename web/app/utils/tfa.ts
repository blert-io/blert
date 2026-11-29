import {
  ChallengeType,
  isTfaStage,
  stagesForChallenge,
  TfaChallengeStats,
  TfaStage,
} from '@blert/common';

import { stagePath } from './url';

export const TFA_SCALAR_FIELDS = [
  'guardianDownCount',
  'borkCannonballsHit',
  'borkCannonballsMissed',
  'moiaBindersKilledPreEnrage',
  'moiaBindersKilledPostEnrage',
  'moiaChantCount',
  'xarthCorpsesLeaked',
  'xarthCorpsesIgnored',
  'xarthCorpsesDoused',
  'xarthP2Blasts',
] as const satisfies readonly (keyof TfaChallengeStats)[];

export type TfaScalarField = (typeof TFA_SCALAR_FIELDS)[number];

export function tfaBossFromToken(token: string): TfaStage | null {
  for (const stage of stagesForChallenge(ChallengeType.TFA)) {
    if (
      isTfaStage(stage) &&
      (stagePath(stage) === token || String(stage) === token)
    ) {
      return stage;
    }
  }
  return null;
}
