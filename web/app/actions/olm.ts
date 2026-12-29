'use server';

import { ChallengeMode, ChallengeType, Stage } from '@blert/common';

import { hasPermission } from '@/permissions';
import { withServerAction } from '@/utils/metrics';

import { sql } from './db';
import { AuthenticationError } from './errors';
import { isUuid, where } from './query';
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

export type OlmAnswerCount = Pick<
  OlmAnswer,
  'model' | 'version' | 'hash' | 'stage' | 'question' | 'answer' | 'reason'
> & {
  count: number;
  unsureCount: number;
  latestCreatedAt: Date;
};

export async function getOlmAnswerCounts(): Promise<OlmAnswerCount[] | null> {
  if (!(await hasPermission('olm.view_answers'))) {
    return null;
  }

  return sql<OlmAnswerCount[]>`
    SELECT
      model,
      version,
      hash,
      stage,
      question,
      answer,
      reason,
      COUNT(*)::INT AS count,
      COUNT(*) FILTER (
        WHERE (
          SELECT MAX(value::DOUBLE PRECISION)
          FROM jsonb_each_text(likelihood)
        ) < 0.9
      )::INT AS "unsureCount",
      MAX(created_at) AS "latestCreatedAt"
    FROM olm_answers
    WHERE created_at > NOW() - INTERVAL '7 days'
    GROUP BY model, version, hash, stage, question, answer, reason
    ORDER BY stage NULLS FIRST, question, count DESC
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

export type OlmQueueQuestion = Pick<
  OlmAnswer,
  'model' | 'version' | 'stage' | 'question' | 'orb'
> & { options: string[] };

export type OlmQueueRaid = {
  id: number;
  challengeId: number;
  challengeUuid: string;
  challengeType: ChallengeType;
  challengeMode: ChallengeMode;
  scale: number;
  startTime: Date;
  stages: Stage[];
  questions: OlmQueueQuestion[];
};

async function getQueueRaid(
  userId: number,
  queueId?: number,
): Promise<OlmQueueRaid | null> {
  const isSelected =
    queueId === undefined
      ? sql`NOT EXISTS (
          SELECT 1 FROM olm_labels WHERE queue_id = olm_queue.id
        )`
      : sql`olm_queue.id = ${queueId}`;

  const [raid] = await sql<Omit<OlmQueueRaid, 'questions'>[]>`
    SELECT
      olm_queue.id,
      olm_queue.challenge_id AS "challengeId",
      challenges.uuid AS "challengeUuid",
      challenges.type AS "challengeType",
      challenges.mode AS "challengeMode",
      challenges.scale,
      challenges.start_time AS "startTime",
      olm_queue.stages
    FROM olm_queue
    JOIN challenges ON olm_queue.challenge_id = challenges.id
    WHERE olm_queue.user_id = ${userId}
      AND ${isSelected}
    ORDER BY olm_queue.id
    LIMIT 1
  `;
  if (!raid) {
    return null;
  }

  const answers = (await getOlmAnswers(raid.challengeUuid)) ?? [];
  const questions = answers.flatMap(
    ({ model, version, stage, question, orb, likelihood }) =>
      likelihood === null
        ? []
        : {
            model,
            version,
            stage,
            question,
            orb,
            options: Object.keys(likelihood),
          },
  );
  return { ...raid, questions };
}

export async function isPendingInOlmQueue(
  challengeUuid: string,
): Promise<boolean> {
  const userId = await getSignedInUserId();
  if (
    userId === null ||
    !isUuid(challengeUuid) ||
    !(await hasPermission('olm.edit_labels'))
  ) {
    return false;
  }

  const pending = await sql`
    SELECT 1
    FROM olm_queue
    JOIN challenges ON olm_queue.challenge_id = challenges.id
    WHERE challenges.uuid = ${challengeUuid}
      AND olm_queue.user_id = ${userId}
      AND NOT EXISTS (
        SELECT 1 FROM olm_labels WHERE queue_id = olm_queue.id
      )
  `;
  return pending.length > 0;
}

const fromEligibleAnswers = () => sql`
  FROM olm_answers
  JOIN challenges ON olm_answers.challenge_id = challenges.id
  WHERE olm_answers.likelihood IS NOT NULL
    AND challenges.start_time > NOW() - INTERVAL '7 days'
    AND NOT EXISTS (
      SELECT 1 FROM olm_labels WHERE challenge_id = challenges.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM olm_queue
      JOIN challenges queued ON olm_queue.challenge_id = queued.id
      WHERE queued.id = challenges.id
        OR queued.session_id = challenges.session_id
    )
`;

export async function getOlmQueueSize(): Promise<number> {
  await ensureCanEditLabels();

  const [{ size }] = await sql<{ size: number }[]>`
    SELECT COUNT(DISTINCT challenges.id)::INT AS size
    ${fromEligibleAnswers()}
  `;
  return size;
}

export async function getOlmQueueRaid(
  queueId?: number,
): Promise<OlmQueueRaid | null> {
  const userId = await ensureCanEditLabels();

  const raid = await getQueueRaid(userId, queueId);
  if (raid !== null || queueId !== undefined) {
    return raid;
  }

  await sql.begin(async (tx) => {
    await tx`LOCK TABLE olm_queue IN SHARE ROW EXCLUSIVE MODE`;

    const pending = await tx`
      SELECT 1
      FROM olm_queue
      WHERE user_id = ${userId}
        AND NOT EXISTS (
          SELECT 1 FROM olm_labels WHERE queue_id = olm_queue.id
        )
    `;
    if (pending.length > 0) {
      return;
    }

    const answers = await tx<
      {
        raidId: number;
        scale: number;
        stage: Stage | null;
        question: string;
        topLikelihood: number;
      }[]
    >`
      SELECT
        challenges.id AS "raidId",
        challenges.scale,
        olm_answers.stage,
        olm_answers.question,
        (
          SELECT MAX(value::DOUBLE PRECISION)
          FROM jsonb_each_text(olm_answers.likelihood)
        ) AS "topLikelihood"
      ${fromEligibleAnswers()}
    `;

    const randomItem = <T>(items: Set<T> | Map<string, T>) =>
      items
        .values()
        .drop(Math.floor(Math.random() * items.size))
        .next().value;

    const random = Math.random() < 0.5;
    let selectedRaidId: number | undefined;
    if (random) {
      selectedRaidId = randomItem(
        new Set(answers.values().map(({ raidId }) => raidId)),
      );
    } else {
      const answersByQuestion = Map.groupBy(
        answers
          .values()
          .filter(({ scale, question }) => scale < 5 && question !== 'corrupt'),
        ({ stage, question }) => `${stage ?? ''} ${question}`,
      );
      selectedRaidId = randomItem(answersByQuestion)?.reduce((a, b) =>
        b.topLikelihood < a.topLikelihood ? b : a,
      ).raidId;
    }
    if (selectedRaidId === undefined) {
      return;
    }

    const stages = new Set(
      answers
        .values()
        .filter(({ raidId }) => raidId === selectedRaidId)
        .map(({ stage }) => stage)
        .filter((stage) => stage !== null),
    );
    await tx`
      INSERT INTO olm_queue ${tx({
        challenge_id: selectedRaidId,
        random,
        stages: stages
          .values()
          .toArray()
          .sort((a, b) => a - b),
        user_id: userId,
      })}
    `;
  });

  return getQueueRaid(userId);
}

export type OlmQueueLabel = OlmLabel &
  Omit<OlmQueueRaid, 'id' | 'challengeId' | 'stages' | 'questions'> & {
    queueId: number;
    labeledAt: Date;
  };

export async function getOlmQueueLabels(): Promise<OlmQueueLabel[]> {
  const userId = await ensureCanEditLabels();

  return sql<OlmQueueLabel[]>`
    SELECT DISTINCT ON (queue_id, olm_labels.stage, question, orb)
      queue_id AS "queueId",
      challenges.uuid AS "challengeUuid",
      challenges.type AS "challengeType",
      challenges.mode AS "challengeMode",
      challenges.scale,
      challenges.start_time AS "startTime",
      olm_labels.stage,
      question,
      orb,
      answer,
      not_sure AS "notSure",
      why,
      MIN(olm_labels.created_at) OVER (PARTITION BY queue_id) AS "labeledAt"
    FROM olm_labels
    JOIN olm_queue ON olm_labels.queue_id = olm_queue.id
    JOIN challenges ON olm_queue.challenge_id = challenges.id
    WHERE olm_queue.user_id = ${userId}
    ORDER BY
      queue_id DESC,
      olm_labels.stage NULLS FIRST,
      question,
      orb,
      olm_labels.id DESC
  `;
}

export async function saveOlmQueueLabels(
  queueId: number,
  labels: OlmLabel[],
): Promise<void> {
  return withServerAction('saveOlmQueueLabels', async () => {
    const userId = await ensureCanEditLabels();

    const raid = await getQueueRaid(userId, queueId);
    if (raid === null) {
      throw new Error('Raid not found');
    }

    const rows = raid.questions.map(({ options, ...question }) => {
      const label = labels.find(
        (label) =>
          label.stage === question.stage &&
          label.question === question.question &&
          label.orb === question.orb,
      );
      if (label === undefined) {
        throw new Error('Missing label');
      }
      if (label.answer?.some((option) => !options.includes(option))) {
        throw new Error('Invalid answer');
      }

      return {
        ...question,
        challenge_id: raid.challengeId,
        answer: label.answer,
        not_sure: label.notSure,
        why: label.why,
        user_id: userId,
        queue_id: raid.id,
      };
    });

    await sql`INSERT INTO olm_labels ${sql(rows)}`;
  });
}

const fromLabeledAnswers = () => sql`
  FROM (
    SELECT DISTINCT ON (challenge_id, queue_id, stage, question, orb) *
    FROM olm_labels
    ORDER BY challenge_id, queue_id, stage, question, orb, id DESC
  ) olm_labels
  JOIN olm_answers
    ON olm_labels.challenge_id = olm_answers.challenge_id
    AND olm_labels.model = olm_answers.model
    AND olm_labels.version = olm_answers.version
    AND olm_labels.stage IS NOT DISTINCT FROM olm_answers.stage
    AND olm_labels.question = olm_answers.question
    AND olm_labels.orb IS NOT DISTINCT FROM olm_answers.orb
  LEFT JOIN olm_queue ON olm_labels.queue_id = olm_queue.id
`;

const labelAgrees = () => sql`(
  olm_labels.answer @> olm_answers.answer
  AND olm_labels.answer <@ olm_answers.answer
)`;

export type LabeledOlmAnswerCount = Pick<
  OlmAnswer,
  'model' | 'version' | 'stage' | 'question' | 'answer'
> & {
  label: OlmLabel['answer'];
  agrees: boolean | null;
  random: boolean | null;
  count: number;
};

export async function getLabeledOlmAnswerCounts(): Promise<
  LabeledOlmAnswerCount[] | null
> {
  if (!(await hasPermission('olm.view_answers'))) {
    return null;
  }

  return sql<LabeledOlmAnswerCount[]>`
    SELECT
      olm_answers.model,
      olm_answers.version,
      olm_answers.stage,
      olm_answers.question,
      olm_answers.answer,
      olm_labels.answer AS label,
      ${labelAgrees()} AS agrees,
      olm_queue.random,
      COUNT(*)::INT AS count
    ${fromLabeledAnswers()}
    GROUP BY
      olm_answers.model,
      olm_answers.version,
      olm_answers.stage,
      olm_answers.question,
      olm_answers.answer,
      olm_labels.answer,
      olm_queue.random
    ORDER BY olm_answers.stage NULLS FIRST, olm_answers.question, count DESC
  `;
}

export type LabeledOlmAnswer = Omit<LabeledOlmAnswerCount, 'count'> &
  Pick<OlmAnswer, 'orb' | 'likelihood'> &
  Pick<OlmLabel, 'notSure' | 'why'> &
  Pick<
    OlmQueueRaid,
    'challengeUuid' | 'challengeType' | 'challengeMode' | 'scale' | 'startTime'
  > & {
    id: number;
    queueId: number | null;
    labeledAt: Date;
  };

export type LabeledOlmAnswerFilter = Partial<
  Omit<LabeledOlmAnswerCount, 'count'>
>;

export async function getLabeledOlmAnswers(
  filter: LabeledOlmAnswerFilter,
  limit: number,
  offset: number,
): Promise<{ answers: LabeledOlmAnswer[]; total: number } | null> {
  if (!(await hasPermission('olm.view_answers'))) {
    return null;
  }

  const columns = {
    model: sql`olm_answers.model`,
    version: sql`olm_answers.version`,
    stage: sql`olm_answers.stage`,
    question: sql`olm_answers.question`,
    answer: sql`olm_answers.answer`,
    label: sql`olm_labels.answer`,
    agrees: labelAgrees(),
    random: sql`olm_queue.random`,
  };
  const conditions = Object.entries(columns).flatMap(([name, column]) => {
    const value = filter[name as keyof typeof columns];
    return value === undefined
      ? []
      : sql`${column} IS NOT DISTINCT FROM ${value}`;
  });

  const rows = await sql<(LabeledOlmAnswer & { total: number })[]>`
    SELECT
      olm_labels.id,
      olm_labels.queue_id AS "queueId",
      olm_labels.created_at AS "labeledAt",
      olm_labels.answer AS label,
      olm_labels.not_sure AS "notSure",
      olm_labels.why,
      olm_answers.model,
      olm_answers.version,
      olm_answers.stage,
      olm_answers.question,
      olm_answers.orb,
      olm_answers.answer,
      olm_answers.likelihood,
      ${labelAgrees()} AS agrees,
      olm_queue.random,
      challenges.uuid AS "challengeUuid",
      challenges.type AS "challengeType",
      challenges.mode AS "challengeMode",
      challenges.scale,
      challenges.start_time AS "startTime",
      COUNT(*) OVER ()::INT AS total
    ${fromLabeledAnswers()}
    JOIN challenges ON olm_labels.challenge_id = challenges.id
    ${where(conditions)}
    ORDER BY olm_labels.id DESC
    LIMIT ${limit}
    OFFSET ${offset}
  `;
  return {
    answers: rows.map(({ total: _total, ...answer }) => answer),
    total: rows[0]?.total ?? 0,
  };
}
