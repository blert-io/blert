import { ResolvingMetadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { getSession } from '@/auth';
import PlayerAvatar from '@/components/player-avatar';
import { isChartedSeason } from '@/season';
import YearArtwork from '@/svg/charted-2026.svg';
import { basicMetadata } from '@/utils/metadata';

import { VerzikGame } from './verzik-game';

import styles from './style.module.scss';

const SPARKLE_COUNT = 5;

export default async function ChartedHomePage() {
  if (!isChartedSeason()) {
    notFound();
  }

  const session = await getSession();
  const players = (session?.connectedPlayers ?? []).filter(
    ({ chartedId }) => chartedId !== null,
  );

  let content: React.ReactNode;
  if (session === null) {
    content = (
      <Link className={styles.option} href="/login?next=/charted">
        Sign in to see your year
        <i className="fas fa-arrow-right" aria-hidden="true" />
      </Link>
    );
  } else if (players.length === 0) {
    content = (
      <p className={styles.message}>
        You don&apos;t have a Charted this year. They were made for linked
        accounts with at least 10 recorded challenges in 2026.
      </p>
    );
  } else {
    content = (
      <div className={styles.options}>
        {players.map(({ id, username, chartedId }) => (
          <Link
            key={id}
            className={styles.option}
            href={`/charted/${chartedId}`}
            prefetch={false}
          >
            <PlayerAvatar id={id} username={username} />
            {username}
            <i className="fas fa-arrow-right" aria-hidden="true" />
          </Link>
        ))}
      </div>
    );
  }

  return (
    <div className={styles.charted}>
      <VerzikGame />
      <div className={styles.year}>
        <div className={styles.sunburst} />
        <YearArtwork role="img" aria-label="2026" />
        {Array.from({ length: SPARKLE_COUNT }, (_, index) => (
          <span key={index} className={styles.sparkle} />
        ))}
      </div>
      <h1 className={styles.title} data-text="Blert Charted">
        Blert Charted
      </h1>
      {content}
    </div>
  );
}

export async function generateMetadata(
  _props: Record<string, never>,
  parent: ResolvingMetadata,
) {
  return basicMetadata(await parent, {
    title: 'Blert Charted 2026',
    description: 'Your year in Old School RuneScape PvM.',
  });
}
