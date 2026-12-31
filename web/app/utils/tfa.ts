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
  'ezekielSwordsMissed',
  'ezekielSwordsTotal',
  'borkCannonballsMissed',
  'borkCannonballsTotal',
  'moiaBindersKilledPreEnrage',
  'moiaBindersKilledPostEnrage',
  'moiaChantCount',
  'xarthCorpsesLeaked',
  'xarthCorpsesIgnored',
  'xarthCorpsesDoused',
  'xarthP2Blasts',
  'ocellusP3StartHpPercent',
  'ocellusP3UntetherCount',
  'ocellusP4MeleePhases',
] as const satisfies readonly (keyof TfaChallengeStats)[];

export type TfaScalarField = (typeof TFA_SCALAR_FIELDS)[number];

export const TFA_PERCENT_FIELDS: ReadonlySet<TfaScalarField> = new Set([
  'ocellusP3StartHpPercent',
]);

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
