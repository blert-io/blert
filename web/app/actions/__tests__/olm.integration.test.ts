import { ChallengeType, Stage } from '@blert/common';

jest.mock('@/actions/users', () => ({
  getSignedInUserId: jest.fn(),
}));
jest.mock('@/permissions', () => ({
  hasPermission: jest.fn(),
}));

import { sql } from '@/actions/db';
import {
  deleteOlmLabel,
  getOlmAnswers,
  getOlmLabels,
  OlmAnswer,
  OlmLabel,
  saveOlmLabel,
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

async function insertChallenge(uuid: string): Promise<number> {
  const [{ id }] = await sql<{ id: number }[]>`
    INSERT INTO challenges ${sql({ uuid, type: ChallengeType.TOB, scale: 3 })}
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
