import {
  getOlmAnswers,
  getOlmLabels,
  isPendingInOlmQueue,
} from '@/actions/olm';
import { ButtonLink } from '@/components/button';

import { OlmAnswers } from './olm-answers';
import Overview from './overview';

import answersStyles from './olm-answers.module.scss';
import styles from './style.module.scss';

type OverviewPageProps = {
  params: Promise<{ id: string }>;
};

export default async function OverviewPage({ params }: OverviewPageProps) {
  const { id } = await params;

  if (await isPendingInOlmQueue(id)) {
    return (
      <Overview>
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2>OLM Answers</h2>
            <ButtonLink href="/admin/olm" simple fontSize="0.85rem">
              Label
            </ButtonLink>
          </div>
          <p className={answersStyles.empty}>
            This raid is in your queue. Label it to see the answers.
          </p>
        </section>
      </Overview>
    );
  }

  const [answers, labels] = await Promise.all([
    getOlmAnswers(id),
    getOlmLabels(id),
  ]);

  return (
    <Overview>
      {answers !== null && labels !== null && (
        <OlmAnswers challengeUuid={id} answers={answers} labels={labels} />
      )}
    </Overview>
  );
}
