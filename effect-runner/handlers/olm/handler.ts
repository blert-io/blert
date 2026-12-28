import {
  ChallengeMode,
  ChallengeType,
  DataRepository,
  Stage,
  stagesForChallenge,
} from '@blert/common';

import { Sql } from '../../db';
import { EffectEventKind } from '../../effects';
import logger from '../../log';
import {
  DeliveryOutcome,
  EffectEvent,
  EffectHandler,
  TransientError,
} from '../../runner';
import { OlmAnswers, OlmApiError, OlmClient, OlmResult } from './client';

const MAX_ATTEMPTS = 5;

type ChallengeRow = {
  id: number;
  type: ChallengeType;
  mode: ChallengeMode;
  stage: Stage;
};

type AnswerRow = {
  stage: Stage | null;
  question: string;
  orb: number | null;
  answer: string[] | null;
  likelihood: Record<string, number> | null;
  reason: string | null;
};

export class OlmHandler implements EffectHandler {
  public readonly key = 'olm';
  public readonly kinds: readonly EffectEventKind[] = [
    EffectEventKind.CHALLENGE_FINISHED,
  ];
  public readonly attempts = MAX_ATTEMPTS;

  private readonly sql: Sql;
  private readonly client: OlmClient;
  private readonly dataRepository: DataRepository;

  public constructor(
    sql: Sql,
    serverUri: string,
    dataRepository: DataRepository,
  ) {
    this.sql = sql;
    this.client = new OlmClient(serverUri);
    this.dataRepository = dataRepository;
  }

  public async plan(event: EffectEvent): Promise<string[]> {
    const challenge = await this.loadChallenge(event.subject.uuid);
    if (challenge === null) {
      return [];
    }

    try {
      const models = await this.client.listModels();
      return models
        .filter((model) => model.challengeTypes.includes(challenge.type))
        .map((model) => model.name);
    } catch (e) {
      if (isRejectedRequest(e)) {
        throw e;
      }
      throw new TransientError(e instanceof Error ? e.message : String(e));
    }
  }

  public async deliver(
    event: EffectEvent,
    modelName: string,
  ): Promise<DeliveryOutcome> {
    const { uuid } = event.subject;
    const challenge = await this.loadChallenge(uuid);
    if (challenge === null) {
      return { status: 'skipped', reason: 'challenge does not exist' };
    }
    const { id: challengeId, type, mode, stage } = challenge;

    const stageData = await this.loadStageData(uuid, stagesForChallenge(type));
    if (stageData.length === 0) {
      return { status: 'skipped', reason: 'no data for any stage' };
    }

    try {
      const answers = await this.client.answer(
        modelName,
        { uuid, type, mode, stage },
        stageData,
      );
      await this.saveAnswers(challengeId, modelName, answers);
    } catch (e) {
      if (isRejectedRequest(e)) {
        logger.warn('olm_request_rejected', {
          uuid,
          model: modelName,
          error: e.message,
        });
        return { status: 'failed', reason: e.message };
      }
      throw e;
    }

    return { status: 'delivered' };
  }

  private async loadChallenge(uuid: string): Promise<ChallengeRow | null> {
    const challenges = await this.sql<ChallengeRow[]>`
      SELECT id, type, mode, stage FROM challenges WHERE uuid = ${uuid}
    `;
    return challenges[0] ?? null;
  }

  private async loadStageData(
    uuid: string,
    stages: Stage[],
  ): Promise<Uint8Array[]> {
    const stageData = await Promise.all(
      stages.map(async (stage) => {
        const path = DataRepository.stageDataPath(uuid, stage);
        try {
          return await this.dataRepository.loadRaw(path);
        } catch (e) {
          if (!(e instanceof DataRepository.NotFound)) {
            throw e;
          }
          return null;
        }
      }),
    );
    return stageData.filter((data) => data !== null);
  }

  private async saveAnswers(
    challengeId: number,
    modelName: string,
    { model, hash, challenge, stages }: OlmAnswers,
  ): Promise<void> {
    if (!model.startsWith(`${modelName}-`)) {
      throw new Error(`expected answers from ${modelName}, got ${model}`);
    }
    const version = model.slice(modelName.length + 1);

    const answerRows = [
      ...toAnswerRows(null, challenge),
      ...Object.entries(stages).flatMap(([stage, results = {}]) =>
        toAnswerRows(Number(stage), results),
      ),
    ];
    if (answerRows.length === 0) {
      return;
    }

    const insertedRows = answerRows.map((row) => ({
      challenge_id: challengeId,
      model: modelName,
      version,
      hash,
      ...row,
    }));
    await this.sql`
      INSERT INTO olm_answers ${this.sql(insertedRows)}
      ON CONFLICT DO NOTHING
    `;
  }
}

function isRejectedRequest(error: unknown): error is OlmApiError {
  return (
    error instanceof OlmApiError &&
    error.statusCode >= 400 &&
    error.statusCode < 500 &&
    error.statusCode !== 429
  );
}

function toAnswerRows(
  stage: Stage | null,
  results: Record<string, OlmResult | OlmResult[]>,
): AnswerRow[] {
  return Object.entries(results).flatMap(([question, result]) =>
    Array.isArray(result)
      ? result.map((playerResult, orb) =>
          toAnswerRow(stage, question, orb, playerResult),
        )
      : toAnswerRow(stage, question, null, result),
  );
}

function toAnswerRow(
  stage: Stage | null,
  question: string,
  orb: number | null,
  result: OlmResult,
): AnswerRow {
  if ('reason' in result) {
    const { reason } = result;
    return { stage, question, orb, answer: null, likelihood: null, reason };
  }
  const { likelihood } = result;
  const answer = Array.isArray(result.answer) ? result.answer : [result.answer];
  return { stage, question, orb, answer, likelihood, reason: null };
}
