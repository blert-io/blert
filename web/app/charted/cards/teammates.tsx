import { ChallengeMode, ChallengeType } from '@blert/common';
import { useEffect, useRef, useState } from 'react';

import { scaleNameAndColor } from '@/utils/challenge';

import { CardDefinition, CardProps, entranceClass } from '../card';
import { Count } from '../count';
import { PlayerYearSummary } from '../data';
import { recordedChallengeName } from '../format';

import cardStyles from '../card.module.scss';
import styles from './teammates.module.scss';

const SUMMARY_FIELDS = [
  'teammates',
] as const satisfies readonly (keyof PlayerYearSummary)[];

type TeammatesSummary = Pick<
  PlayerYearSummary,
  (typeof SUMMARY_FIELDS)[number]
>;

function pluralScaledChallenge({
  type,
  mode,
  scale,
}: {
  type: ChallengeType;
  mode: ChallengeMode;
  scale: number;
}): string {
  const scaleName = scaleNameAndColor(scale)[0].toLowerCase();
  const plural = scaleName.endsWith('s') ? scaleName : `${scaleName}s`;
  return `${recordedChallengeName(type, mode)} ${plural}`;
}

const CLEAR_FAVORITE_RATIO = 2;

function openingLine({
  distinctPartners,
  topPartners: [closest, runnerUp],
}: NonNullable<TeammatesSummary['teammates']>): React.ReactNode {
  if (distinctPartners === 1) {
    return 'You stayed faithful this year.';
  }

  const partners = `You raided with ${distinctPartners.toLocaleString()} different players`;
  if (
    closest.challengeCount >=
    runnerUp.challengeCount * CLEAR_FAVORITE_RATIO
  ) {
    return (
      <>
        {partners}, but one was <em className={styles.special}>special</em>.
      </>
    );
  }
  return `${partners}. A few kept coming back.`;
}

function TopPartner({
  username,
  className,
}: {
  username: string;
  className: string;
}) {
  const nameRef = useRef<HTMLParagraphElement>(null);
  const [fit, setFit] = useState(1);

  useEffect(() => {
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) {
        const { clientWidth, scrollWidth } = nameRef.current!;
        setFit(clientWidth / scrollWidth);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <p
      ref={nameRef}
      className={`${styles.closest} ${className}`}
      style={{ '--fit': fit } as React.CSSProperties}
    >
      {username}
    </p>
  );
}

const COUNT_START_TICK = 4;
const OTHERS_ENTRANCE_TICK = 6;

function Teammates({ summary, tick }: CardProps<TeammatesSummary>) {
  if (summary.teammates === null) {
    return null;
  }
  const { topPartners, mostSharedChallenge } = summary.teammates;
  const [closest, ...others] = topPartners;

  return (
    <section className={`${cardStyles.card} ${styles.teammates}`}>
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        Your raid partners
      </p>
      <p className={`${styles.opening} ${entranceClass(tick, 2)}`}>
        {openingLine(summary.teammates)}
      </p>
      <TopPartner
        key={closest.username}
        username={closest.username}
        className={entranceClass(tick, 3)}
      />
      <p
        className={`${styles.challengeCount} ${entranceClass(tick, COUNT_START_TICK)}`}
      >
        <Count
          total={closest.challengeCount}
          tick={tick}
          startTick={COUNT_START_TICK}
        />{' '}
        raids together
      </p>
      <p className={`${styles.mostShared} ${entranceClass(tick, 5)}`}>
        Mostly {pluralScaledChallenge(mostSharedChallenge)}
      </p>
      <ol className={styles.others} start={2}>
        {others.map(({ username, challengeCount }, index) => (
          <li
            key={index}
            className={entranceClass(tick, OTHERS_ENTRANCE_TICK + index)}
          >
            <span>{index + 2}</span>
            <strong>{username}</strong>
            <span>{challengeCount.toLocaleString()}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export const TEAMMATES_DEFINITION = {
  name: 'Teammates',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 10,
  durationTicks: 16,
  eligible: ({ teammates }) => teammates !== null,
  glow: { color: '#ff9a5c' },
  Component: Teammates,
} satisfies CardDefinition<TeammatesSummary>;
