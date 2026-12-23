import {
  challengeForStage,
  ChallengeType,
  encodeTfaRoute,
  isColosseumStage,
  isCoxStage,
  isInfernoStage,
  isMokhaiotlStage,
  isTfaStage,
  isToaStage,
  isTobStage,
  Stage,
  stagesForChallenge,
  TfaStage,
} from '../challenge';

describe('Stage classification', () => {
  const allStages = Object.values(Stage).filter(
    (stage) => typeof stage === 'number' && stage !== Stage.UNKNOWN,
  ) as Stage[];

  it('classifies colosseum stages correctly', () => {
    const colosseumStages = new Set(
      stagesForChallenge(ChallengeType.COLOSSEUM),
    );
    for (const stage of allStages) {
      if (isColosseumStage(stage)) {
        expect(colosseumStages.has(stage)).toBe(true);
      } else {
        expect(colosseumStages.has(stage)).toBe(false);
      }
    }
  });

  it('classifies cox stages correctly', () => {
    const coxStages = new Set(stagesForChallenge(ChallengeType.COX));
    for (const stage of allStages) {
      if (isCoxStage(stage)) {
        expect(coxStages.has(stage)).toBe(true);
      } else {
        expect(coxStages.has(stage)).toBe(false);
      }
    }
  });

  it('classifies inferno stages correctly', () => {
    const infernoStages = new Set(stagesForChallenge(ChallengeType.INFERNO));
    for (const stage of allStages) {
      if (isInfernoStage(stage)) {
        expect(infernoStages.has(stage)).toBe(true);
      } else {
        expect(infernoStages.has(stage)).toBe(false);
      }
    }
  });

  it('classifies mokhaiotl stages correctly', () => {
    const mokhaiotlStages = new Set(
      stagesForChallenge(ChallengeType.MOKHAIOTL),
    );
    for (const stage of allStages) {
      if (isMokhaiotlStage(stage)) {
        expect(mokhaiotlStages.has(stage)).toBe(true);
      } else {
        expect(mokhaiotlStages.has(stage)).toBe(false);
      }
    }
  });

  it('classifies tfa stages correctly', () => {
    const tfaStages = new Set(stagesForChallenge(ChallengeType.TFA));
    for (const stage of allStages) {
      if (isTfaStage(stage)) {
        expect(tfaStages.has(stage)).toBe(true);
      } else {
        expect(tfaStages.has(stage)).toBe(false);
      }
    }
  });

  it('classifies toa stages correctly', () => {
    const toaStages = new Set(stagesForChallenge(ChallengeType.TOA));
    for (const stage of allStages) {
      if (isToaStage(stage)) {
        expect(toaStages.has(stage)).toBe(true);
      } else {
        expect(toaStages.has(stage)).toBe(false);
      }
    }
  });

  it('classifies tob stages correctly', () => {
    const tobStages = new Set(stagesForChallenge(ChallengeType.TOB));
    for (const stage of allStages) {
      if (isTobStage(stage)) {
        expect(tobStages.has(stage)).toBe(true);
      } else {
        expect(tobStages.has(stage)).toBe(false);
      }
    }
  });

  it('returns the challenge each stage belongs to', () => {
    const predicates: [ChallengeType, (stage: Stage) => boolean][] = [
      [ChallengeType.COLOSSEUM, isColosseumStage],
      [ChallengeType.COX, isCoxStage],
      [ChallengeType.INFERNO, isInfernoStage],
      [ChallengeType.MOKHAIOTL, isMokhaiotlStage],
      [ChallengeType.TFA, isTfaStage],
      [ChallengeType.TOA, isToaStage],
      [ChallengeType.TOB, isTobStage],
    ];
    const stages = [Stage.UNKNOWN, ...allStages];
    expect(stages.map((stage) => [stage, challengeForStage(stage)])).toEqual(
      stages.map((stage) => [
        stage,
        predicates.find(([, isStage]) => isStage(stage))?.[0] ?? null,
      ]),
    );
  });
});

describe('encodeTfaRoute', () => {
  it('sets a bit for each right side boss, starting from the first row', () => {
    const { TFA_GUARDIAN, TFA_OCELLUS } = Stage;
    const { TFA_EZEKIEL, TFA_MOIA, TFA_DAGONHAI } = Stage;
    const { TFA_BORK, TFA_DREADNOTH, TFA_XARTH } = Stage;

    const routes: [TfaStage[], number][] = [
      [[TFA_GUARDIAN], 0b000],
      [[TFA_GUARDIAN, TFA_BORK], 0b001],
      [[TFA_GUARDIAN, TFA_EZEKIEL, TFA_DREADNOTH], 0b010],
      [[TFA_GUARDIAN, TFA_EZEKIEL, TFA_MOIA, TFA_DAGONHAI, TFA_OCELLUS], 0b000],
      [[TFA_GUARDIAN, TFA_EZEKIEL, TFA_MOIA, TFA_XARTH, TFA_OCELLUS], 0b100],
      [[TFA_GUARDIAN, TFA_BORK, TFA_MOIA, TFA_XARTH, TFA_OCELLUS], 0b101],
      [[TFA_GUARDIAN, TFA_BORK, TFA_DREADNOTH, TFA_XARTH, TFA_OCELLUS], 0b111],
    ];
    expect(routes.map(([bosses]) => encodeTfaRoute(bosses))).toEqual(
      routes.map(([, route]) => route),
    );
  });
});
