import { ResolvingMetadata } from 'next';
import { notFound } from 'next/navigation';

import { loadChartedSummary } from '@/actions/charted';
import { basicMetadata } from '@/utils/metadata';

import { Player2026Story } from '../2026/player-story';

import styles from './style.module.scss';

type ChartedPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ChartedPage({ params }: ChartedPageProps) {
  const { id } = await params;
  const summary = await loadChartedSummary(id);
  if (summary === null) {
    notFound();
  }

  return (
    <div className={styles.charted}>
      <Player2026Story summary={summary} />
    </div>
  );
}

export async function generateMetadata(
  { params }: ChartedPageProps,
  parent: ResolvingMetadata,
) {
  const [{ id }, metadata] = await Promise.all([params, parent]);
  const summary = await loadChartedSummary(id);
  if (summary === null) {
    return { title: 'Charted not found' };
  }

  const { username, year } = summary;
  return {
    ...basicMetadata(metadata, {
      title: `${username}'s Blert Charted ${year}`,
      description: `${username}'s year in Old School RuneScape PvM.`,
    }),
    robots: { index: false, follow: false },
  };
}
