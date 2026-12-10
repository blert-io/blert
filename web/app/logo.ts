import { ChallengeType } from '@blert/common';

import type { Season } from './season';

enum Logos {
  STANDARD = '/images/blert.png',
  CHRISTMAS = '/images/blert-christmas.png',
  HALLOWEEN = '/images/blert-halloween.png',
  TOB = '/images/tob.webp',
  COX = '/images/cox.webp',
  TOA = '/images/toa.webp',
  TFA = '/images/tfa.webp',
  COLOSSEUM = '/images/colosseum.png',
  INFERNO = '/images/inferno.png',
  MOKHAIOTL = '/images/mokhaiotl.webp',
}

export function mainLogo(season: Season | null): string {
  switch (season) {
    case 'christmas':
      return Logos.CHRISTMAS;
    case null:
      return Logos.STANDARD;
  }
}

/**
 * Returns the logo for the challenge with the given type.
 * @param challengeType Type of challenge.
 * @returns Logo for the challenge.
 */
export function challengeLogo(challengeType: ChallengeType): string {
  switch (challengeType) {
    case ChallengeType.TOB:
      return Logos.TOB;
    case ChallengeType.COX:
      return Logos.COX;
    case ChallengeType.TOA:
      return Logos.TOA;
    case ChallengeType.TFA:
      return Logos.TFA;
    case ChallengeType.COLOSSEUM:
      return Logos.COLOSSEUM;
    case ChallengeType.INFERNO:
      return Logos.INFERNO;
    case ChallengeType.MOKHAIOTL:
      return Logos.MOKHAIOTL;
  }
}
