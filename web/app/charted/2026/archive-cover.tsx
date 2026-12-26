import { challengeName, ChallengeMode, ChallengeType } from '@blert/common';
import Image from 'next/image';

import { challengeSlug } from '@/utils/challenge';
import { formatMonthDay } from '@/utils/time';

import { CardDefinition, CardProps, entranceClass } from '../card';
import { Count } from '../count';

import { Player2026Summary } from './data';

import cardStyles from '../card.module.scss';
import styles from './archive-cover.module.scss';

const SUMMARY_FIELDS = [
  'year',
  'recordedChallenges',
  'archive',
] as const satisfies readonly (keyof Player2026Summary)[];

type ArchiveCoverSummary = Pick<
  Player2026Summary,
  (typeof SUMMARY_FIELDS)[number]
>;

function tfaCount(summary: ArchiveCoverSummary): number {
  const raids = summary.recordedChallenges.find(
    (challenge) => challenge.mode === ChallengeMode.TFA_NORMAL,
  );
  return raids?.stats.count ?? 0;
}

const DOMINANT_SHARE_PERCENT = 75;
const MINOR_SHARE_PERCENT = 25;

function firstRaidSentence(
  firstRecorded: Date,
  raids: number,
  sharePercent: number,
): React.ReactNode {
  const date = <strong>{formatMonthDay(firstRecorded)}</strong>;

  if (sharePercent === 100) {
    return (
      <>
        Since {date}, you&apos;ve done nothing else. The rest of the game misses
        you.
      </>
    );
  }

  if (sharePercent >= DOMINANT_SHARE_PERCENT) {
    return (
      <>
        You&apos;ve barely left TFA since {date}, recording {sharePercent}% of
        all your challenges there.
      </>
    );
  }

  if (sharePercent < MINOR_SHARE_PERCENT && raids < 40) {
    return (
      <>
        You tried it on {date}, and quickly decided that it wasn&apos;t for you.
      </>
    );
  }

  return (
    <>
      Since {date}, it&apos;s made up {sharePercent}% of all your runs.
    </>
  );
}

const COUNT_START_TICK = 4;

function ArchiveCover({ summary, tick }: CardProps<ArchiveCoverSummary>) {
  const { archive } = summary;
  if (archive === null) {
    return null;
  }

  const raids = tfaCount(summary);
  const sharePercent = Math.floor(
    (raids * 100) / archive.challengesSinceFirstRaid,
  );

  return (
    <section
      className={`${cardStyles.card} ${styles.archiveCover}`}
      data-challenge={challengeSlug(ChallengeType.TFA)}
    >
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        New in {summary.year}
      </p>
      <div className={`${styles.logo} ${entranceClass(tick, 2)}`}>
        <Image
          src="/images/tfa.webp"
          alt={`The ${challengeName(ChallengeType.TFA)}`}
          fill
          sizes="360px"
        />
      </div>
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 3)}`}>
        You recorded
      </p>
      <p
        className={`${styles.raidCount} ${entranceClass(tick, COUNT_START_TICK)}`}
      >
        <Count
          className={`${cardStyles.bigCount} ${styles.raids}`}
          total={raids}
          tick={tick}
          startTick={COUNT_START_TICK}
        />
        <span className={cardStyles.countUnit}>raids</span>
      </p>
      <p className={`${styles.firstRaid} ${entranceClass(tick, 7)}`}>
        {firstRaidSentence(
          new Date(archive.firstRecordedAt),
          raids,
          sharePercent,
        )}
      </p>
    </section>
  );
}

export const ARCHIVE_COVER_DEFINITION = {
  name: 'Archive',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 8,
  durationTicks: 14,
  eligible: ({ archive }) => archive !== null,
  glow: { challenge: ChallengeType.TFA },
  Component: ArchiveCover,
} satisfies CardDefinition<ArchiveCoverSummary>;
