'use client';

import { stageName } from '@blert/common';

import { type OlmAnswerCount } from '@/actions/olm';
import Card from '@/components/card';
import { useClientOnly } from '@/hooks/client-only';

import styles from './style.module.scss';

function QuestionRows({ counts }: { counts: OlmAnswerCount[] }) {
  const total = counts.reduce((sum, { count }) => sum + count, 0);

  return counts.map(({ question, answer, reason, count, unsureCount }, i) => (
    <tr key={`${answer?.join() ?? ''} ${reason ?? ''}`}>
      {i === 0 && (
        <th scope="rowgroup" rowSpan={counts.length}>
          {question}
          <span>{total}</span>
        </th>
      )}
      <td className={reason === null ? undefined : styles.reason}>
        {reason ?? answer?.join(', ')}
      </td>
      <td>{count}</td>
      <td className={styles.share}>
        <span style={{ width: `${(count / total) * 100}%` }} />
        {((count / total) * 100).toFixed(1)}%
      </td>
      <td>{reason === null && unsureCount}</td>
    </tr>
  ));
}

function VersionCounts({ counts }: { counts: OlmAnswerCount[] }) {
  const isClient = useClientOnly();

  const { model, version, hash } = counts[0];
  const latest = counts.reduce((a, b) =>
    b.latestCreatedAt > a.latestCreatedAt ? b : a,
  ).latestCreatedAt;
  const countsByStage = Map.groupBy(counts, ({ stage }) => stage);

  return (
    <Card
      fixed
      className={styles.version}
      header={{
        title: `${model}-${version}`,
        styles: { flexWrap: 'wrap', gap: '4px 16px' },
        action: (
          <div className={styles.details}>
            <span className={styles.hash}>{hash}</span>
            {isClient && (
              <time dateTime={latest.toISOString()}>
                Latest answer{' '}
                {latest.toLocaleString(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'long',
                })}
              </time>
            )}
          </div>
        ),
      }}
    >
      <table>
        <thead>
          <tr>
            <th scope="col">Question</th>
            <th scope="col">Answer</th>
            <th scope="col">Count</th>
            <th scope="col">Share</th>
            <th scope="col">Under 90%</th>
          </tr>
        </thead>
        {countsByStage
          .entries()
          .map(([stage, stageCounts]) => (
            <tbody key={stage}>
              <tr className={styles.stage}>
                <th scope="rowgroup" colSpan={5}>
                  {stage === null ? 'Raid' : stageName(stage)}
                </th>
              </tr>
              {Map.groupBy(stageCounts, ({ question }) => question)
                .entries()
                .map(([question, questionCounts]) => (
                  <QuestionRows key={question} counts={questionCounts} />
                ))
                .toArray()}
            </tbody>
          ))
          .toArray()}
      </table>
    </Card>
  );
}

export default function AnswerCounts({ counts }: { counts: OlmAnswerCount[] }) {
  if (counts.length === 0) {
    return (
      <p className={styles.empty}>
        OLM hasn&apos;t answered any raids in the last 7 days.
      </p>
    );
  }

  return Map.groupBy(counts, ({ model, version }) => `${model}-${version}`)
    .entries()
    .map(([version, versionCounts]) => (
      <VersionCounts key={version} counts={versionCounts} />
    ))
    .toArray();
}
