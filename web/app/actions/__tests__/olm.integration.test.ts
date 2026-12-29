import { ChallengeMode, ChallengeType, Stage } from '@blert/common';

jest.mock('@/actions/users', () => ({
  getSignedInUserId: jest.fn(),
}));
jest.mock('@/permissions', () => ({
  hasPermission: jest.fn(),
}));

import { sql } from '@/actions/db';
import {
  deleteOlmLabel,
  getLabeledOlmAnswerCounts,
  getLabeledOlmAnswers,
  getOlmAnswers,
  getOlmLabels,
  getOlmQueueLabels,
  getOlmQueueRaid,
  getOlmQueueSize,
  isPendingInOlmQueue,
  OlmAnswer,
  OlmLabel,
  saveOlmLabel,
  saveOlmQueueLabels,
} from '@/actions/olm';
import { getSignedInUserId } from '@/actions/users';
import { hasPermission } from '@/permissions';

const mockedGetSignedInUserId = getSignedInUserId as jest.MockedFunction<
  typeof getSignedInUserId
>;
const mockedHasPermission = hasPermission as jest.MockedFunction<
  typeof hasPermission
>;

const CHALLENGE_UUID = '63636363-6363-6363-6363-636363636363';
const OTHER_CHALLENGE_UUID = '64646464-6464-6464-6464-646464646464';

const RED: OlmAnswer = {
  model: 'test-model',
  version: '0.10',
  hash: '9feba8d0c492d87f',
  stage: null,
  question: 'color',
  orb: null,
  answer: ['red'],
  likelihood: { red: 0.75, yellow: 0.25 },
  reason: null,
  createdAt: new Date('2026-12-28'),
};

const YELLOW: OlmAnswer = {
  model: 'test-model',
  version: '0.9',
  hash: '1c0e4b7a5d3f2986',
  stage: null,
  question: 'color',
  orb: null,
  answer: ['yellow'],
  likelihood: { red: 0.25, yellow: 0.75 },
  reason: null,
  createdAt: new Date('2026-12-27'),
};

const MAIDEN_SHAPES: OlmAnswer = {
  model: 'test-model',
  version: '0.10',
  hash: '9feba8d0c492d87f',
  stage: Stage.TOB_MAIDEN,
  question: 'shape',
  orb: null,
  answer: ['circle', 'square'],
  likelihood: { circle: 0.9, square: 0.8, triangle: 0.1 },
  reason: null,
  createdAt: new Date('2026-12-28'),
};

const MAIDEN_SIZE: OlmAnswer = {
  model: 'test-model',
  version: '0.10',
  hash: '9feba8d0c492d87f',
  stage: Stage.TOB_MAIDEN,
  question: 'size',
  orb: 1,
  answer: ['small'],
  likelihood: { small: 0.6, large: 0.4 },
  reason: null,
  createdAt: new Date('2026-12-28'),
};

const BLOAT_SHAPES: OlmAnswer = {
  model: 'test-model',
  version: '0.10',
  hash: '9feba8d0c492d87f',
  stage: Stage.TOB_BLOAT,
  question: 'shape',
  orb: null,
  answer: null,
  likelihood: null,
  reason: 'unknown',
  createdAt: new Date('2026-12-28'),
};

async function insertChallenge(
  uuid: string,
  values: { scale?: number; start_time?: Date; session_id?: number } = {},
): Promise<number> {
  const [{ id }] = await sql<{ id: number }[]>`
    INSERT INTO challenges ${sql({
      uuid,
      type: ChallengeType.TOB,
      mode: ChallengeMode.TOB_REGULAR,
      scale: 3,
      ...values,
    })}
    RETURNING id
  `;
  return id;
}

async function insertAnswers(
  challengeId: number,
  answers: OlmAnswer[],
): Promise<void> {
  const rows = answers.map(({ createdAt, ...answer }) => ({
    challenge_id: challengeId,
    created_at: createdAt,
    ...answer,
  }));
  await sql`INSERT INTO olm_answers ${sql(rows)}`;
}

beforeEach(async () => {
  const [{ id }] = await sql<{ id: number }[]>`
    INSERT INTO users (username, email)
    VALUES ('blert', 'blert@blert.io')
    RETURNING id
  `;
  mockedGetSignedInUserId.mockResolvedValue(id);
  mockedHasPermission.mockResolvedValue(true);
});

afterEach(async () => {
  await sql`DELETE FROM challenges`;
  await sql`DELETE FROM users`;
});

afterAll(async () => {
  await sql.end();
});

describe('getOlmAnswers', () => {
  it('returns the newest answers for the challenge', async () => {
    const challengeId = await insertChallenge(CHALLENGE_UUID);
    const otherChallengeId = await insertChallenge(OTHER_CHALLENGE_UUID);

    await insertAnswers(challengeId, [
      BLOAT_SHAPES,
      MAIDEN_SHAPES,
      MAIDEN_SIZE,
      RED,
    ]);
    await insertAnswers(challengeId, [YELLOW]);
    await insertAnswers(otherChallengeId, [
      { ...YELLOW, version: '0.11', createdAt: new Date('2026-12-29') },
    ]);

    expect(await getOlmAnswers(CHALLENGE_UUID)).toEqual([
      RED,
      MAIDEN_SHAPES,
      MAIDEN_SIZE,
      BLOAT_SHAPES,
    ]);
  });

  it('returns nothing for a challenge without answers', async () => {
    await insertChallenge(CHALLENGE_UUID);

    expect(await getOlmAnswers(CHALLENGE_UUID)).toEqual([]);
  });

  it('returns null without permission', async () => {
    const challengeId = await insertChallenge(CHALLENGE_UUID);
    await insertAnswers(challengeId, [RED]);
    mockedHasPermission.mockResolvedValue(false);

    expect(await getOlmAnswers(CHALLENGE_UUID)).toBeNull();
  });
});

describe('OLM labels', () => {
  const MODEL = { model: 'test-model', version: '0.10' };

  const COLOR_LABEL: OlmLabel = {
    stage: null,
    question: 'color',
    orb: null,
    answer: ['yellow'],
    notSure: false,
    why: null,
  };

  const SIZE_LABEL: OlmLabel = {
    stage: Stage.TOB_MAIDEN,
    question: 'size',
    orb: 1,
    answer: ['large'],
    notSure: true,
    why: 'looks large',
  };

  beforeEach(async () => {
    const challengeId = await insertChallenge(CHALLENGE_UUID);
    await insertAnswers(challengeId, [RED, MAIDEN_SIZE]);
  });

  it.each([
    { name: 'an option', answer: ['red'] },
    { name: 'none of the options', answer: [] },
    { name: 'no answer', answer: null },
  ])('replaces a label with $name until it is deleted', async ({ answer }) => {
    const newLabel = { ...COLOR_LABEL, answer };
    await saveOlmLabel(CHALLENGE_UUID, { ...SIZE_LABEL, ...MODEL });
    await saveOlmLabel(CHALLENGE_UUID, { ...COLOR_LABEL, ...MODEL });
    await saveOlmLabel(CHALLENGE_UUID, { ...newLabel, ...MODEL });
    expect(await getOlmLabels(CHALLENGE_UUID)).toEqual([SIZE_LABEL, newLabel]);

    await deleteOlmLabel(CHALLENGE_UUID, COLOR_LABEL);
    expect(await getOlmLabels(CHALLENGE_UUID)).toEqual([
      SIZE_LABEL,
      COLOR_LABEL,
    ]);
  });

  it('rejects an option the model did not have', async () => {
    const label = { ...COLOR_LABEL, ...MODEL, answer: ['blue'] };

    await expect(saveOlmLabel(CHALLENGE_UUID, label)).rejects.toThrow(
      'Invalid answer',
    );
    expect(await getOlmLabels(CHALLENGE_UUID)).toEqual([]);
  });

  it('requires permission', async () => {
    const label = { ...COLOR_LABEL, ...MODEL };
    await saveOlmLabel(CHALLENGE_UUID, label);

    mockedHasPermission.mockResolvedValue(false);
    expect(await getOlmLabels(CHALLENGE_UUID)).toBeNull();
    await expect(saveOlmLabel(CHALLENGE_UUID, label)).rejects.toThrow(
      'Not authorized',
    );
    await expect(deleteOlmLabel(CHALLENGE_UUID, label)).rejects.toThrow(
      'Not authorized',
    );

    mockedHasPermission.mockResolvedValue(true);
    expect(await getOlmLabels(CHALLENGE_UUID)).toEqual([COLOR_LABEL]);
  });
});

describe('OLM queue', () => {
  const THIRD_CHALLENGE_UUID = '65656565-6565-6565-6565-656565656565';

  const COLOR_LABEL: OlmLabel = {
    stage: null,
    question: 'color',
    orb: null,
    answer: ['yellow'],
    notSure: false,
    why: null,
  };

  const SIZE_LABEL: OlmLabel = {
    stage: Stage.TOB_MAIDEN,
    question: 'size',
    orb: 1,
    answer: null,
    notSure: true,
    why: 'looks large',
  };

  afterEach(async () => {
    jest.restoreAllMocks();
    await sql`DELETE FROM challenge_sessions`;
  });

  it('returns the same raid until it has been labeled', async () => {
    const start_time = new Date();
    const challengeId = await insertChallenge(CHALLENGE_UUID, { start_time });
    await insertAnswers(challengeId, [RED, MAIDEN_SIZE, BLOAT_SHAPES]);
    expect(await getOlmQueueSize()).toBe(1);

    const raid = await getOlmQueueRaid();
    expect(await getOlmQueueSize()).toBe(0);
    expect(raid).toEqual({
      id: expect.any(Number) as number,
      challengeId,
      challengeUuid: CHALLENGE_UUID,
      challengeType: ChallengeType.TOB,
      challengeMode: ChallengeMode.TOB_REGULAR,
      scale: 3,
      startTime: start_time,
      stages: [Stage.TOB_MAIDEN],
      questions: [
        {
          model: 'test-model',
          version: '0.10',
          stage: null,
          question: 'color',
          orb: null,
          options: ['red', 'yellow'],
        },
        {
          model: 'test-model',
          version: '0.10',
          stage: Stage.TOB_MAIDEN,
          question: 'size',
          orb: 1,
          options: ['large', 'small'],
        },
      ],
    });
    expect(await getOlmQueueRaid()).toEqual(raid);
    expect(await isPendingInOlmQueue(CHALLENGE_UUID)).toBe(true);
    expect(await isPendingInOlmQueue(OTHER_CHALLENGE_UUID)).toBe(false);

    await saveOlmQueueLabels(raid!.id, [COLOR_LABEL, SIZE_LABEL]);
    expect(await getOlmLabels(CHALLENGE_UUID)).toEqual([
      SIZE_LABEL,
      COLOR_LABEL,
    ]);
    expect(await getOlmQueueRaid()).toBeNull();
    expect(await isPendingInOlmQueue(CHALLENGE_UUID)).toBe(false);
  });

  it('returns the latest labels of an edited raid', async () => {
    const start_time = new Date();
    const challengeId = await insertChallenge(CHALLENGE_UUID, { start_time });
    await insertAnswers(challengeId, [RED, MAIDEN_SIZE]);
    const raid = await getOlmQueueRaid();
    expect(await getOlmQueueLabels()).toEqual([]);

    await saveOlmQueueLabels(raid!.id, [COLOR_LABEL, SIZE_LABEL]);
    expect(await getOlmQueueRaid(raid!.id)).toEqual(raid);

    const newLabel = { ...COLOR_LABEL, answer: ['red'] };
    await saveOlmQueueLabels(raid!.id, [newLabel, SIZE_LABEL]);

    const labeledRaid = {
      queueId: raid!.id,
      challengeUuid: CHALLENGE_UUID,
      challengeType: ChallengeType.TOB,
      challengeMode: ChallengeMode.TOB_REGULAR,
      scale: 3,
      startTime: start_time,
      labeledAt: expect.any(Date) as Date,
    };
    expect(await getOlmQueueLabels()).toEqual([
      { ...labeledRaid, ...newLabel },
      { ...labeledRaid, ...SIZE_LABEL },
    ]);
  });

  it('returns labels alongside their corresponding answers', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.1);
    const start_time = new Date();
    const challengeId = await insertChallenge(CHALLENGE_UUID, { start_time });
    await insertAnswers(challengeId, [RED, MAIDEN_SIZE]);

    const raid = await getOlmQueueRaid();
    await saveOlmQueueLabels(raid!.id, [COLOR_LABEL, SIZE_LABEL]);
    await saveOlmLabel(CHALLENGE_UUID, {
      ...COLOR_LABEL,
      model: 'test-model',
      version: '0.10',
      answer: ['red'],
    });

    const labeledRaid = {
      id: expect.any(Number) as number,
      challengeUuid: CHALLENGE_UUID,
      challengeType: ChallengeType.TOB,
      challengeMode: ChallengeMode.TOB_REGULAR,
      scale: 3,
      startTime: start_time,
      labeledAt: expect.any(Date) as Date,
      model: 'test-model',
      version: '0.10',
    };
    const relabeledColor = {
      ...labeledRaid,
      queueId: null,
      random: null,
      stage: null,
      question: 'color',
      orb: null,
      answer: ['red'],
      likelihood: { red: 0.75, yellow: 0.25 },
      label: ['red'],
      agrees: true,
      notSure: false,
      why: null,
    };
    const queueSize = {
      ...labeledRaid,
      queueId: raid!.id,
      random: true,
      stage: Stage.TOB_MAIDEN,
      question: 'size',
      orb: 1,
      answer: ['small'],
      likelihood: { small: 0.6, large: 0.4 },
      label: null,
      agrees: null,
      notSure: true,
      why: 'looks large',
    };
    const queueColor = {
      ...relabeledColor,
      queueId: raid!.id,
      random: true,
      label: ['yellow'],
      agrees: false,
    };

    expect(await getLabeledOlmAnswers({}, 50, 0)).toEqual({
      answers: [relabeledColor, queueSize, queueColor],
      total: 3,
    });
    expect(await getLabeledOlmAnswers({}, 1, 1)).toEqual({
      answers: [queueSize],
      total: 3,
    });
    expect(await getLabeledOlmAnswers({ label: null }, 50, 0)).toEqual({
      answers: [queueSize],
      total: 1,
    });
    expect(
      await getLabeledOlmAnswers({ stage: null, random: true }, 50, 0),
    ).toEqual({ answers: [queueColor], total: 1 });

    const counts = await getLabeledOlmAnswerCounts();
    expect(counts).toHaveLength(3);
    expect(counts).toEqual(
      expect.arrayContaining(
        [relabeledColor, queueSize, queueColor].map(
          ({
            model,
            version,
            stage,
            question,
            answer,
            label,
            agrees,
            random,
          }) => ({
            model,
            version,
            stage,
            question,
            answer,
            label,
            agrees,
            random,
            count: 1,
          }),
        ),
      ),
    );
  });

  it('picks the least likely outstanding answer when not in random mode', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.9);
    const start_time = new Date();
    await insertAnswers(await insertChallenge(CHALLENGE_UUID, { start_time }), [
      RED,
    ]);
    await insertAnswers(
      await insertChallenge(OTHER_CHALLENGE_UUID, { start_time }),
      [{ ...RED, likelihood: { red: 0.6, yellow: 0.4 } }],
    );
    await insertAnswers(
      await insertChallenge(THIRD_CHALLENGE_UUID, { start_time, scale: 5 }),
      [{ ...RED, likelihood: { red: 0.5, yellow: 0.5 } }],
    );

    const raid = await getOlmQueueRaid();
    expect(raid?.challengeUuid).toBe(OTHER_CHALLENGE_UUID);
  });

  it('picks a single raid from a session', async () => {
    const start_time = new Date();
    const [{ id: session_id }] = await sql<{ id: number }[]>`
      INSERT INTO challenge_sessions ${sql({
        uuid: THIRD_CHALLENGE_UUID,
        challenge_type: ChallengeType.TOB,
        challenge_mode: ChallengeMode.TOB_REGULAR,
        scale: 3,
        party_hash: 'test-party',
        start_time,
      })}
      RETURNING id
    `;
    for (const uuid of [CHALLENGE_UUID, OTHER_CHALLENGE_UUID]) {
      const challengeId = await insertChallenge(uuid, {
        start_time,
        session_id,
      });
      await insertAnswers(challengeId, [RED]);
    }

    const raid = await getOlmQueueRaid();
    await saveOlmQueueLabels(raid!.id, [COLOR_LABEL]);
    expect(await getOlmQueueRaid()).toBeNull();
  });

  it('picks a single raid for simultaneous requests', async () => {
    for (const uuid of [CHALLENGE_UUID, OTHER_CHALLENGE_UUID]) {
      const challengeId = await insertChallenge(uuid, {
        start_time: new Date(),
      });
      await insertAnswers(challengeId, [RED]);
    }

    const raids = await Promise.all([getOlmQueueRaid(), getOlmQueueRaid()]);
    expect(raids[0]).not.toBeNull();
    expect(raids[1]).toEqual(raids[0]);
    expect(await sql`SELECT id FROM olm_queue`).toHaveLength(1);
  });

  it.each([
    { name: 'a missing label', labels: [], error: 'Missing label' },
    {
      name: 'an option the model did not have',
      labels: [{ ...COLOR_LABEL, answer: ['blue'] }],
      error: 'Invalid answer',
    },
  ])('rejects $name', async ({ labels, error }) => {
    const challengeId = await insertChallenge(CHALLENGE_UUID, {
      start_time: new Date(),
    });
    await insertAnswers(challengeId, [RED]);

    const raid = await getOlmQueueRaid();
    await expect(saveOlmQueueLabels(raid!.id, labels)).rejects.toThrow(error);
    expect(await getOlmQueueRaid()).toEqual(raid);
  });

  it('requires labeling permissions', async () => {
    mockedHasPermission.mockResolvedValue(false);

    await expect(getOlmQueueRaid()).rejects.toThrow('Not authorized');
    await expect(saveOlmQueueLabels(1, [])).rejects.toThrow('Not authorized');
  });
});
