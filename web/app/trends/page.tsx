import { ChallengeType } from '@blert/common';
import { ResolvingMetadata } from 'next';
import Image from 'next/image';
import { Suspense } from 'react';

import Card from '@/components/card';
import { challengeLogo } from '@/logo';
import BloatIcon from '@/svg/bloat.svg';
import logger from '@/utils/log';
import { basicMetadata } from '@/utils/metadata';

import ChallengeStats, {
  AnalysisLink,
  ChallengeStatsLoading,
} from './challenge-stats';
import { getChallengeTrendStats } from './data';

import styles from './style.module.scss';

// Define analysis links for each challenge type
const TOB_ANALYSIS_LINKS: AnalysisLink[] = [
  {
    href: '/trends/bloat-downs',
    title: 'Bloat Down Analysis',
    description:
      'Walk time distributions for Bloat downs across Theatre of Blood raids',
    icon: <BloatIcon width={32} height={32} />,
  },
  {
    href: '/trends/bloat-hands',
    title: 'Bloat Hand Spawn Analysis',
    description:
      'Detailed heatmaps and patterns of hand spawns during Bloat encounters',
    icon: <BloatIcon width={32} height={32} />,
  },
];

const COLOSSEUM_ANALYSIS_LINKS: AnalysisLink[] = [
  {
    href: '/trends/colosseum',
    title: 'Wave Times',
    description: 'Wave time percentiles across Fortis Colosseum runs',
    icon: (
      <Image
        src={challengeLogo(ChallengeType.COLOSSEUM)}
        alt="Fortis Colosseum"
        width={32}
        height={32}
        style={{ objectFit: 'contain' }}
      />
    ),
  },
];

const INFERNO_ANALYSIS_LINKS: AnalysisLink[] = [
  // Add Inferno-specific analysis links here when they become available
];

const MOKHAIOTL_ANALYSIS_LINKS: AnalysisLink[] = [
  // Add Mokhaiotl-specific analysis links here when they become available
];

const CHALLENGES: {
  challenge: ChallengeType;
  analysisLinks?: AnalysisLink[];
}[] = [
  { challenge: ChallengeType.TOB, analysisLinks: TOB_ANALYSIS_LINKS },
  { challenge: ChallengeType.TFA },
  {
    challenge: ChallengeType.COLOSSEUM,
    analysisLinks: COLOSSEUM_ANALYSIS_LINKS,
  },
  { challenge: ChallengeType.INFERNO, analysisLinks: INFERNO_ANALYSIS_LINKS },
  {
    challenge: ChallengeType.MOKHAIOTL,
    analysisLinks: MOKHAIOTL_ANALYSIS_LINKS,
  },
];

async function ChallengeStatsSection({
  challenge,
  analysisLinks,
}: {
  challenge: ChallengeType;
  analysisLinks?: AnalysisLink[];
}) {
  let stats = null;
  try {
    stats = await getChallengeTrendStats(challenge);
  } catch (error) {
    logger.error('trends_challenge_stats_failed', {
      challenge,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  return (
    <ChallengeStats
      challenge={challenge}
      stats={stats}
      analysisLinks={analysisLinks}
    />
  );
}

export default function TrendsPage() {
  return (
    <div className={styles.trends}>
      <Card primary className={styles.header}>
        <h1>Data Trends & Analysis</h1>
        <p className={styles.subtitle}>
          Explore community performance data and detailed analysis tools
        </p>
      </Card>

      <div className={styles.challengeGrid}>
        {CHALLENGES.map(({ challenge, analysisLinks }) => (
          <Suspense
            key={challenge}
            fallback={
              <ChallengeStatsLoading
                challenge={challenge}
                analysisLinks={analysisLinks}
              />
            }
          >
            <ChallengeStatsSection
              challenge={challenge}
              analysisLinks={analysisLinks}
            />
          </Suspense>
        ))}
      </div>
    </div>
  );
}

export async function generateMetadata(
  _props: Record<string, never>,
  parent: ResolvingMetadata,
) {
  return basicMetadata(await parent, {
    title: 'OSRS Data Trends & Analysis',
    description:
      'Explore community performance data and detailed analysis tools on Blert, ' +
      'Old School RuneScape’s premier PvM tracker.',
  });
}

export const dynamic = 'force-dynamic';
