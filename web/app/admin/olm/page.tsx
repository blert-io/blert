import { Metadata } from 'next';
import { notFound } from 'next/navigation';

import {
  getOlmAnswerCounts,
  getOlmQueueLabels,
  getOlmQueueRaid,
  getOlmQueueSize,
} from '@/actions/olm';

import AnswerCounts from './answer-counts';
import Nav from './nav';
import Queue from './queue';

import styles from './style.module.scss';

type OlmPageProps = {
  searchParams: Promise<{ raid?: string }>;
};

export default async function OlmPage({ searchParams }: OlmPageProps) {
  const answerCounts = await getOlmAnswerCounts();
  if (answerCounts === null) {
    notFound();
  }

  const { raid } = await searchParams;
  const queueId = raid === undefined ? undefined : Number(raid);
  if (queueId !== undefined && !Number.isInteger(queueId)) {
    notFound();
  }

  const queueRaid = await getOlmQueueRaid(queueId);
  if (queueId !== undefined && queueRaid === null) {
    notFound();
  }

  const [queueLabels, queueSize] = await Promise.all([
    getOlmQueueLabels(),
    getOlmQueueSize(),
  ]);

  return (
    <div className={styles.page}>
      <Nav />
      <div className={styles.halves}>
        <Queue raid={queueRaid} labels={queueLabels} size={queueSize} />
        <div className={styles.versions}>
          <AnswerCounts counts={answerCounts} />
        </div>
      </div>
    </div>
  );
}

export const metadata: Metadata = {
  title: 'OLM',
};
