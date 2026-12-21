import {
  adjustSplitForMode,
  Challenge,
  ChallengeMode,
  ChallengeStatus,
  ChallengeType,
  isColosseumStage,
  isCoxStage,
  isInfernoStage,
  isMokhaiotlStage,
  isToaStage,
  NpcId,
  SplitType,
  Stage,
  stageName,
} from '@blert/common';

export function statusNameAndColor(status: ChallengeStatus, stage?: Stage) {
  if (status === ChallengeStatus.IN_PROGRESS) {
    return ['In Progress', 'var(--blert-status-in-progress)'];
  }
  if (status === ChallengeStatus.COMPLETED) {
    return ['Completion', 'rgba(var(--blert-green-base), 0.9)'];
  }
  if (status === ChallengeStatus.ABANDONED) {
    return ['Abandoned', 'var(--blert-status-abandoned)'];
  }

  const prefix = stage ? `${stageName(stage)} ` : '';

  if (status === ChallengeStatus.RESET) {
    return [`${prefix}Reset`, 'var(--blert-status-reset)'];
  }
  return [`${prefix}Wipe`, 'rgba(var(--blert-red-base), 0.9)'];
}

export function modeName(
  type: ChallengeType,
  difficulty: ChallengeMode,
  prefix: boolean = true,
  short: boolean = false,
): string {
  if (type === ChallengeType.COLOSSEUM) {
    return short ? 'COL' : 'Colosseum';
  }
  if (type === ChallengeType.INFERNO) {
    return short ? 'INF' : 'Inferno';
  }
  if (type === ChallengeType.MOKHAIOTL) {
    return short ? 'MOK' : 'Mokhaiotl';
  }
  if (type === ChallengeType.TFA) {
    return short ? 'TFA' : 'Fractured Archive';
  }

  switch (difficulty) {
    case ChallengeMode.TOB_REGULAR:
      if (short) {
        return 'TOB';
      }
      return prefix ? 'ToB Regular' : 'Regular';
    case ChallengeMode.TOB_HARD:
      if (short) {
        return 'HMT';
      }
      return prefix ? 'ToB Hard' : 'Hard';
    case ChallengeMode.TOB_ENTRY:
      if (short) {
        return 'ENT';
      }
      return prefix ? 'ToB Entry' : 'Entry';
    default:
      return short ? 'UNK' : 'Unknown';
  }
}

/** Returns the identity slug for a challenge. */
export function challengeSlug(
  type: ChallengeType,
  mode: ChallengeMode = ChallengeMode.NO_MODE,
): string {
  if (type === ChallengeType.COLOSSEUM) {
    return 'col';
  }
  if (type === ChallengeType.INFERNO) {
    return 'inf';
  }
  if (type === ChallengeType.MOKHAIOTL) {
    return 'mok';
  }
  if (type === ChallengeType.TFA) {
    return 'tfa';
  }

  switch (mode) {
    case ChallengeMode.TOB_HARD:
      return 'hmt';
    case ChallengeMode.TOB_REGULAR:
    case ChallengeMode.NO_MODE:
      return type === ChallengeType.TOB ? 'tob' : 'unk';
    default:
      return 'unk';
  }
}

const SCALE_NAME_AND_COLOR: [string, string][] = [
  ['Solo', 'var(--blert-scale-1)'],
  ['Duo', 'var(--blert-scale-2)'],
  ['Trio', 'var(--blert-scale-3)'],
  ['4s', 'var(--blert-scale-4)'],
  ['5s', 'var(--blert-scale-5)'],
  ['6s', 'var(--blert-scale-6)'],
  ['7s', 'var(--blert-scale-7)'],
  ['8s', 'var(--blert-scale-8)'],
];

export function scaleNameAndColor(scale: number): [string, string] {
  return SCALE_NAME_AND_COLOR[scale - 1] ?? ['Unknown', '#c3c7c9'];
}

/**
 * Returns the appropriate term for a challenge attempt based on its type.
 *
 * @param type The type of challenge.
 * @param plural Whether to return the plural form.
 * @returns The appropriate term for the challenge attempt.
 */
export function challengeTerm(type: ChallengeType, plural: boolean = false) {
  if (
    type === ChallengeType.COLOSSEUM ||
    type === ChallengeType.INFERNO ||
    type === ChallengeType.MOKHAIOTL
  ) {
    return plural ? 'Runs' : 'Run';
  }
  return plural ? 'Raids' : 'Raid';
}

/**
 * Returns the appropriate term for a challenge's stages based on its type.
 *
 * @param type The type of challenge.
 * @param plural Whether to return the plural form.
 * @returns The appropriate term for the stages.
 */
export function stageTerm(type: ChallengeType, plural: boolean = false) {
  if (type === ChallengeType.COLOSSEUM || type === ChallengeType.INFERNO) {
    return plural ? 'Waves' : 'Wave';
  }
  if (type === ChallengeType.MOKHAIOTL) {
    return plural ? 'Delves' : 'Delve';
  }
  return plural ? 'Rooms' : 'Room';
}

/** Returns the ID of the NPC that best represents a stage. */
export function canonicalNpcForStage(stage: Stage): NpcId | null {
  if (isColosseumStage(stage)) {
    if (stage === Stage.COLOSSEUM_WAVE_12) {
      return NpcId.SOL_HEREDIT;
    }
    if (stage >= Stage.COLOSSEUM_WAVE_8) {
      return NpcId.MINOTAUR;
    }
    if (stage === Stage.COLOSSEUM_WAVE_7) {
      return NpcId.SHOCKWAVE_COLOSSUS;
    }
    if (stage >= Stage.COLOSSEUM_WAVE_4) {
      return NpcId.MANTICORE;
    }
    if (stage >= Stage.COLOSSEUM_WAVE_2) {
      return NpcId.JAVELIN_COLOSSUS;
    }
    return NpcId.SERPENT_SHAMAN;
  }

  if (isInfernoStage(stage)) {
    if (stage === Stage.INFERNO_WAVE_69) {
      return NpcId.TZKAL_ZUK;
    }
    if (stage >= Stage.INFERNO_WAVE_67) {
      return NpcId.JALTOK_JAD;
    }
    if (stage >= Stage.INFERNO_WAVE_35) {
      return NpcId.JAL_ZEK;
    }
    if (stage >= Stage.INFERNO_WAVE_18) {
      return NpcId.JAL_XIL;
    }
    if (stage >= Stage.INFERNO_WAVE_9) {
      return NpcId.JAL_IMKOT;
    }
    if (stage >= Stage.INFERNO_WAVE_4) {
      return NpcId.JAL_AK;
    }
    return NpcId.JAL_MEJRAH;
  }

  if (isMokhaiotlStage(stage)) {
    return NpcId.MOKHAIOTL;
  }

  if (isCoxStage(stage) || isToaStage(stage)) {
    // See you in 2027
    return null;
  }

  switch (stage) {
    case Stage.TOB_MAIDEN:
      return NpcId.MAIDEN_REGULAR;
    case Stage.TOB_BLOAT:
      return NpcId.BLOAT_REGULAR;
    case Stage.TOB_NYLOCAS:
      return NpcId.NYLOCAS_VASILIAS_MELEE_REGULAR;
    case Stage.TOB_SOTETSEG:
      return NpcId.SOTETSEG_REGULAR;
    case Stage.TOB_XARPUS:
      return NpcId.XARPUS_REGULAR;
    case Stage.TOB_VERZIK:
      return NpcId.VERZIK_P3_REGULAR;

    case Stage.TFA_GUARDIAN:
      return NpcId.ARCHIVE_GUARDIAN;
    case Stage.TFA_EZEKIEL:
      return NpcId.EZEKIEL;
    case Stage.TFA_BORK:
      return NpcId.BORK;
    case Stage.TFA_MOIA:
      return NpcId.MOIA;
    case Stage.TFA_DREADNOTH:
      return NpcId.DREADNOTH;
    case Stage.TFA_DAGONHAI:
      return NpcId.DAGONHAI_ELDER;
    case Stage.TFA_XARTH:
      return NpcId.XARTH;
    case Stage.TFA_OCELLUS:
      return NpcId.OCELLUS_P3;

    case Stage.UNKNOWN:
      return null;
  }

  const _exhaustive: never = stage;
  return null;
}

export function relevantTicks(
  challenge: Pick<Challenge, 'type' | 'challengeTicks' | 'overallTicks'>,
): number | null {
  if (challenge.type === ChallengeType.TFA) {
    return challenge.overallTicks;
  }
  return challenge.challengeTicks;
}

export function relevantSplitsForStage(
  stage: Stage,
  mode: ChallengeMode = ChallengeMode.NO_MODE,
): SplitType[] {
  let splits: SplitType[] = [];

  switch (stage) {
    case Stage.TOB_MAIDEN:
      splits = [
        SplitType.TOB_MAIDEN,
        SplitType.TOB_MAIDEN_70S,
        SplitType.TOB_MAIDEN_50S,
        SplitType.TOB_MAIDEN_30S,
      ];
      break;

    case Stage.TOB_BLOAT:
      splits = [SplitType.TOB_BLOAT];
      break;

    case Stage.TOB_NYLOCAS:
      splits = [
        SplitType.TOB_NYLO_ROOM,
        SplitType.TOB_NYLO_BOSS_SPAWN,
        SplitType.TOB_NYLO_BOSS,
      ];
      break;
    case Stage.TOB_SOTETSEG:
      splits = [
        SplitType.TOB_SOTETSEG,
        SplitType.TOB_SOTETSEG_66,
        SplitType.TOB_SOTETSEG_33,
      ];
      break;

    case Stage.TOB_XARPUS:
      splits = [SplitType.TOB_XARPUS, SplitType.TOB_XARPUS_SCREECH];
      break;

    case Stage.TOB_VERZIK:
      splits = [
        SplitType.TOB_VERZIK_ROOM,
        SplitType.TOB_VERZIK_P1,
        SplitType.TOB_VERZIK_REDS_PUSH,
        SplitType.TOB_VERZIK_REDS,
        SplitType.TOB_VERZIK_P2,
      ];
      break;

    case Stage.TFA_GUARDIAN:
      splits = [SplitType.TFA_GUARDIAN];
      break;
    case Stage.TFA_EZEKIEL:
      splits = [SplitType.TFA_EZEKIEL];
      break;
    case Stage.TFA_BORK:
      splits = [SplitType.TFA_BORK];
      break;
    case Stage.TFA_MOIA:
      splits = [SplitType.TFA_MOIA];
      break;
    case Stage.TFA_DREADNOTH:
      splits = [SplitType.TFA_DREADNOTH];
      break;
    case Stage.TFA_DAGONHAI:
      splits = [SplitType.TFA_DAGONHAI];
      break;
    case Stage.TFA_XARTH:
      splits = [SplitType.TFA_XARTH];
      break;
    case Stage.TFA_OCELLUS:
      splits = [SplitType.TFA_OCELLUS];
      break;

    case Stage.INFERNO_WAVE_9:
      splits = [SplitType.INFERNO_WAVE_9_START];
      break;
    case Stage.INFERNO_WAVE_18:
      splits = [SplitType.INFERNO_WAVE_18_START];
      break;
    case Stage.INFERNO_WAVE_25:
      splits = [SplitType.INFERNO_WAVE_25_START];
      break;
    case Stage.INFERNO_WAVE_35:
      splits = [SplitType.INFERNO_WAVE_35_START];
      break;
    case Stage.INFERNO_WAVE_42:
      splits = [SplitType.INFERNO_WAVE_42_START];
      break;
    case Stage.INFERNO_WAVE_50:
      splits = [SplitType.INFERNO_WAVE_50_START];
      break;
    case Stage.INFERNO_WAVE_57:
      splits = [SplitType.INFERNO_WAVE_57_START];
      break;
    case Stage.INFERNO_WAVE_60:
      splits = [SplitType.INFERNO_WAVE_60_START];
      break;
    case Stage.INFERNO_WAVE_63:
      splits = [SplitType.INFERNO_WAVE_63_START];
      break;
    case Stage.INFERNO_WAVE_66:
      splits = [SplitType.INFERNO_WAVE_66_START];
      break;
    case Stage.INFERNO_WAVE_68:
      splits = [SplitType.INFERNO_WAVE_68_START];
      break;
    case Stage.INFERNO_WAVE_69:
      splits = [SplitType.INFERNO_WAVE_69_START];
      break;

    case Stage.COLOSSEUM_WAVE_1:
    case Stage.COLOSSEUM_WAVE_2:
    case Stage.COLOSSEUM_WAVE_3:
    case Stage.COLOSSEUM_WAVE_4:
    case Stage.COLOSSEUM_WAVE_5:
    case Stage.COLOSSEUM_WAVE_6:
    case Stage.COLOSSEUM_WAVE_7:
    case Stage.COLOSSEUM_WAVE_8:
    case Stage.COLOSSEUM_WAVE_9:
    case Stage.COLOSSEUM_WAVE_10:
    case Stage.COLOSSEUM_WAVE_11:
    case Stage.COLOSSEUM_WAVE_12:
      const wave = stage - Stage.COLOSSEUM_WAVE_1;
      splits = [SplitType.COLOSSEUM_WAVE_1 + wave];
      break;

    case Stage.MOKHAIOTL_DELVE_1:
    case Stage.MOKHAIOTL_DELVE_2:
    case Stage.MOKHAIOTL_DELVE_3:
    case Stage.MOKHAIOTL_DELVE_4:
    case Stage.MOKHAIOTL_DELVE_5:
    case Stage.MOKHAIOTL_DELVE_6:
    case Stage.MOKHAIOTL_DELVE_7:
    case Stage.MOKHAIOTL_DELVE_8:
      const delve = stage - Stage.MOKHAIOTL_DELVE_1;
      splits = [SplitType.MOKHAIOTL_DELVE_1 + delve];
      break;

    default:
      break;
  }

  return splits.map((split) => adjustSplitForMode(split, mode));
}
