import { getOlmAnswers, getOlmLabels } from '@/actions/olm';

import { OlmAnswers } from './olm-answers';
import Overview from './overview';

type OverviewPageProps = {
  params: Promise<{ id: string }>;
};

export default async function OverviewPage({ params }: OverviewPageProps) {
  const { id } = await params;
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
