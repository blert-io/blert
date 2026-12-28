import {
  ChallengeMode,
  ChallengeStatus,
  ChallengeType,
  DataRepository,
  Stage,
} from '@blert/common';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { randomUUID } from 'crypto';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { gunzipSync } from 'zlib';

import { EffectEventKind } from '../../effects';
import { OlmHandler } from '../../handlers/olm';
import { OlmApiError } from '../../handlers/olm/client';
import { EffectEvent, TransientError } from '../../runner';
import { sql, truncateTables } from './setup';

const SERVER_URI = 'http://olm.example.com';

const MODEL = {
  name: 'test-model',
  version: '0.1',
  challengeTypes: [ChallengeType.TOB],
  inputStages: [Stage.TOB_MAIDEN, Stage.TOB_BLOAT],
};

const ANSWERS = {
  model: 'test-model-0.1',
  hash: '9feba8d0c492d87f',
  challenge: {
    color: { answer: 'red', likelihood: { red: 0.75, blue: 0.25 } },
  },
  stages: {
    [Stage.TOB_MAIDEN]: {
      size: [
        { answer: 'small', likelihood: { small: 1, large: 0 } },
        { reason: 'too_short' },
      ],
    },
    [Stage.TOB_BLOAT]: {
      shape: {
        answer: ['circle', 'square'],
        likelihood: { circle: 0.75, square: 0.5 },
      },
    },
  },
};

const MAIDEN_DATA = [10, 1, 2];

function challengeFinished(uuid: string): EffectEvent {
  return {
    id: 1n,
    kind: EffectEventKind.CHALLENGE_FINISHED,
    subject: { uuid },
    createdAt: new Date(),
  };
}

describe('OlmHandler', () => {
  let root: string;
  let dataRepository: DataRepository;
  let handler: OlmHandler;
  let fetchSpy: jest.SpiedFunction<typeof fetch>;

  beforeEach(async () => {
    await truncateTables();
    root = await mkdtemp(join(tmpdir(), 'olm-'));
    dataRepository = new DataRepository(
      new DataRepository.FilesystemBackend(root),
    );
    handler = new OlmHandler(sql, SERVER_URI, dataRepository);
    fetchSpy = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(async () => {
    fetchSpy.mockRestore();
    await rm(root, { recursive: true, force: true });
  });

  function respondWith(status: number, answers: unknown) {
    fetchSpy.mockImplementation((url) =>
      Promise.resolve(
        url === `${SERVER_URI}/models`
          ? Response.json({ models: [MODEL] })
          : Response.json(answers, { status }),
      ),
    );
  }

  async function insertChallenge(type: ChallengeType): Promise<string> {
    const uuid = randomUUID();
    await sql`
      INSERT INTO challenges (uuid, type, mode, status, stage, scale)
      VALUES (
        ${uuid},
        ${type},
        ${ChallengeMode.TOB_REGULAR},
        ${ChallengeStatus.RESET},
        ${Stage.TOB_BLOAT},
        2
      )
    `;
    return uuid;
  }

  async function insertRecordedChallenge(): Promise<string> {
    const uuid = await insertChallenge(ChallengeType.TOB);
    await dataRepository.saveRaw(
      DataRepository.stageDataPath(uuid, Stage.TOB_MAIDEN),
      new Uint8Array(MAIDEN_DATA),
    );
    return uuid;
  }

  it('sends the recorded stages and saves the answers once', async () => {
    respondWith(200, ANSWERS);
    const uuid = await insertRecordedChallenge();

    for (let i = 0; i < 2; i++) {
      await expect(
        handler.deliver(challengeFinished(uuid), MODEL.name),
      ).resolves.toEqual({ status: 'delivered' });
    }

    const request = fetchSpy.mock.calls[0][1];
    const headers = new Headers(request?.headers);
    expect(headers.get('Content-Encoding')).toBe('gzip');
    const body = await new Response(gunzipSync(request?.body as Buffer), {
      headers,
    }).formData();
    expect(JSON.parse(body.get('request') as string)).toEqual({
      model: 'test-model',
      challenge: {
        uuid,
        type: ChallengeType.TOB,
        mode: ChallengeMode.TOB_REGULAR,
        stage: Stage.TOB_BLOAT,
      },
    });
    const files = await Promise.all(
      body.getAll('files').map((file) => (file as File).arrayBuffer()),
    );
    expect(files.map((file) => [...new Uint8Array(file)])).toEqual([
      MAIDEN_DATA,
    ]);

    const rows = await sql`
      SELECT
        c.uuid, a.model, a.version, a.hash, a.stage, a.question, a.orb,
        a.answer, a.likelihood, a.reason
      FROM olm_answers a
      JOIN challenges c ON c.id = a.challenge_id
      ORDER BY a.id
    `;
    const model = {
      uuid,
      model: 'test-model',
      version: '0.1',
      hash: '9feba8d0c492d87f',
    };
    expect([...rows]).toEqual([
      {
        ...model,
        stage: null,
        question: 'color',
        orb: null,
        answer: ['red'],
        likelihood: { red: 0.75, blue: 0.25 },
        reason: null,
      },
      {
        ...model,
        stage: Stage.TOB_MAIDEN,
        question: 'size',
        orb: 0,
        answer: ['small'],
        likelihood: { small: 1, large: 0 },
        reason: null,
      },
      {
        ...model,
        stage: Stage.TOB_MAIDEN,
        question: 'size',
        orb: 1,
        answer: null,
        likelihood: null,
        reason: 'too_short',
      },
      {
        ...model,
        stage: Stage.TOB_BLOAT,
        question: 'shape',
        orb: null,
        answer: ['circle', 'square'],
        likelihood: { circle: 0.75, square: 0.5 },
        reason: null,
      },
    ]);
  });

  it.each([
    [ChallengeType.TOB, ['test-model']],
    [ChallengeType.INFERNO, []],
  ])('plans a delivery per model for challenge type %s', async (type, keys) => {
    respondWith(200, ANSWERS);
    const uuid = await insertChallenge(type);

    await expect(handler.plan(challengeFinished(uuid))).resolves.toEqual(keys);
  });

  it.each([
    [
      'the server is down',
      () => Promise.reject(new TypeError('fetch failed')),
      TransientError,
    ],
    [
      'the server is rate limited',
      () => Promise.resolve(new Response(null, { status: 429 })),
      TransientError,
    ],
    [
      'the server rejects the request',
      () => Promise.resolve(new Response(null, { status: 404 })),
      OlmApiError,
    ],
  ])('fails to plan when %s', async (_, respond, error) => {
    fetchSpy.mockImplementation(respond);
    const uuid = await insertChallenge(ChallengeType.TOB);

    await expect(handler.plan(challengeFinished(uuid))).rejects.toBeInstanceOf(
      error,
    );
  });

  it('skips a challenge without data for any stage', async () => {
    respondWith(200, ANSWERS);
    const uuid = await insertChallenge(ChallengeType.TOB);

    await expect(
      handler.deliver(challengeFinished(uuid), MODEL.name),
    ).resolves.toEqual({
      status: 'skipped',
      reason: 'no data for any stage',
    });
  });

  it('fails when the server rejects the request', async () => {
    respondWith(400, { error: 'bad request' });
    const uuid = await insertRecordedChallenge();

    await expect(
      handler.deliver(challengeFinished(uuid), MODEL.name),
    ).resolves.toEqual({
      status: 'failed',
      reason: 'HTTP 400: {"error":"bad request"}',
    });
  });

  it.each([
    ['a server error', 500, { error: 'broken' }, 'HTTP 500'],
    ['a rate limit', 429, { error: 'too many requests' }, 'HTTP 429'],
    [
      'an invalid response',
      200,
      { ...ANSWERS, challenge: { color: { answer: 'red' } } },
      'Invalid response from /answers',
    ],
    [
      'answers from another model',
      200,
      { ...ANSWERS, model: 'other-model-0.1' },
      'expected answers from test-model, got other-model-0.1',
    ],
  ])('throws on %s', async (_, status, answers, message) => {
    respondWith(status, answers);
    const uuid = await insertRecordedChallenge();

    await expect(
      handler.deliver(challengeFinished(uuid), MODEL.name),
    ).rejects.toThrow(message);
    await expect(sql`SELECT id FROM olm_answers`).resolves.toHaveLength(0);
  });
});
