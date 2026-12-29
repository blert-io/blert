'use server';

import { Stage } from '@blert/common';

import { hasPermission } from '@/permissions';
import { withServerAction } from '@/utils/metrics';

import { sql } from './db';
import { AuthenticationError } from './errors';
import { isUuid } from './query';
import { getSignedInUserId } from './users';

export type OlmAnswer = {
  model: string;
  version: string;
  hash: string;
  stage: Stage | null;
  question: string;
  orb: number | null;
  answer: string[] | null;
  likelihood: Record<string, number> | null;
  reason: string | null;
  createdAt: Date;
};

/**
 * Retrieves the latest stored answers from an OLM model for a given challenge,
 * if any ran. If multiple models ran, returns the latest answer from each.
 */
export async function getOlmAnswers(
  challengeUuid: string,
): Promise<OlmAnswer[] | null> {
  if (!(await hasPermission('olm.view_answers'))) {
    return null;
  }

  if (!isUuid(challengeUuid)) {
    return [];
  }

  return sql<OlmAnswer[]>`
    SELECT
      model,
      version,
      hash,
      stage,
      question,
      orb,
      answer,
      likelihood,
      reason,
      created_at AS "createdAt"
    FROM olm_answers
    WHERE (challenge_id, model, version) = (
      SELECT challenge_id, model, version
      FROM olm_answers
      JOIN challenges ON olm_answers.challenge_id = challenges.id
      WHERE challenges.uuid = ${challengeUuid}
      ORDER BY olm_answers.created_at DESC
      LIMIT 1
    )
    ORDER BY stage NULLS FIRST, olm_answers.id
  `;
}

export type OlmLabel = {
  stage: Stage | null;
  question: string;
  orb: number | null;
  answer: string[] | null;
  notSure: boolean;
  why: string | null;
};

export async function getOlmLabels(
  challengeUuid: string,
): Promise<OlmLabel[] | null> {
  if (!(await hasPermission('olm.view_answers'))) {
    return null;
  }

  if (!isUuid(challengeUuid)) {
    return [];
  }

  return sql<OlmLabel[]>`
    SELECT DISTINCT ON (stage, question, orb)
      stage,
      question,
      orb,
      answer,
      not_sure AS "notSure",
      why
    FROM olm_labels
    WHERE challenge_id = (
      SELECT id FROM challenges WHERE uuid = ${challengeUuid}
    )
    ORDER BY stage, question, orb, created_at DESC, id DESC
  `;
}

async function ensureCanEditLabels(): Promise<number> {
  const userId = await getSignedInUserId();
  if (userId === null || !(await hasPermission('olm.edit_labels'))) {
    throw new AuthenticationError('Not authorized');
  }
  return userId;
}

export async function saveOlmLabel(
  challengeUuid: string,
  label: OlmLabel & Pick<OlmAnswer, 'model' | 'version'>,
): Promise<void> {
  return withServerAction('saveOlmLabel', async () => {
    const userId = await ensureCanEditLabels();

    const [labeled] = await sql<
      { challenge_id: number; likelihood: OlmAnswer['likelihood'] }[]
    >`
      SELECT olm_answers.challenge_id, olm_answers.likelihood
      FROM olm_answers
      JOIN challenges ON olm_answers.challenge_id = challenges.id
      WHERE challenges.uuid = ${challengeUuid}
        AND olm_answers.model = ${label.model}
        AND olm_answers.version = ${label.version}
        AND olm_answers.stage IS NOT DISTINCT FROM ${label.stage}
        AND olm_answers.question = ${label.question}
        AND olm_answers.orb IS NOT DISTINCT FROM ${label.orb}
    `;
    if (!labeled) {
      throw new Error('Question not found');
    }

    const options = Object.keys(labeled.likelihood ?? {});
    if (label.answer?.some((option) => !options.includes(option))) {
      throw new Error('Invalid answer');
    }

    await sql`
      INSERT INTO olm_labels ${sql({
        challenge_id: labeled.challenge_id,
        stage: label.stage,
        question: label.question,
        orb: label.orb,
        answer: label.answer,
        not_sure: label.notSure,
        why: label.why,
        model: label.model,
        version: label.version,
        user_id: userId,
      })}
    `;
  });
}

export async function deleteOlmLabel(
  challengeUuid: string,
  { stage, question, orb }: Pick<OlmLabel, 'stage' | 'question' | 'orb'>,
): Promise<void> {
  return withServerAction('deleteOlmLabel', async () => {
    await ensureCanEditLabels();

    await sql`
      DELETE FROM olm_labels
      WHERE id = (
        SELECT olm_labels.id
        FROM olm_labels
        JOIN challenges ON olm_labels.challenge_id = challenges.id
        WHERE challenges.uuid = ${challengeUuid}
          AND olm_labels.stage IS NOT DISTINCT FROM ${stage}
          AND olm_labels.question = ${question}
          AND olm_labels.orb IS NOT DISTINCT FROM ${orb}
        ORDER BY olm_labels.created_at DESC, olm_labels.id DESC
        LIMIT 1
      )
    `;
  });
}
