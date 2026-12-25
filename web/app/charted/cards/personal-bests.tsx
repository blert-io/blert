import { ChallengeType, maxPartySize } from '@blert/common';
import Image from 'next/image';

import { challengeLogo } from '@/logo';
import { challengeSlug, scaleNameAndColor } from '@/utils/challenge';
import { ticksToFormattedSeconds } from '@/utils/tick';

import { CardDefinition, CardProps, entranceClass } from '../card';
import { Count } from '../count';
import { PlayerYearSummary } from '../data';
import { recordedChallengeName } from '../format';

import cardStyles from '../card.module.scss';
import styles from './personal-bests.module.scss';

const SUMMARY_FIELDS = [
  'personalBestCount',
  'topPersonalBests',
] as const satisfies readonly (keyof PlayerYearSummary)[];

type PersonalBestsSummary = Pick<
  PlayerYearSummary,
  (typeof SUMMARY_FIELDS)[number]
>;

const MINIMUM_SHOWN_PBS = 2;
const MAXIMUM_SHOWN_PBS = 3;

const COUNT_START_TICK = 2;
const PBS_ENTRANCE_TICK = 5;

type PersonalBest = PersonalBestsSummary['topPersonalBests'][number];

function improvementLine({
  ticks,
  lastYearPb,
  firstTimeThisYear,
}: PersonalBest): string {
  if (lastYearPb !== null) {
    return `${ticksToFormattedSeconds(lastYearPb - ticks)} faster than last year`;
  }
  if (ticks < firstTimeThisYear) {
    return `${ticksToFormattedSeconds(firstTimeThisYear - ticks)} faster than your first run`;
  }
  return 'Your first PB';
}

function completionMessage(type: ChallengeType): string | null {
  switch (type) {
    case ChallengeType.TOB:
      return 'Theatre of Blood completion time:';
    case ChallengeType.TFA:
      return 'The Fractured Archive: Total completion time:';
    case ChallengeType.COLOSSEUM:
      return 'Colosseum duration:';
    case ChallengeType.INFERNO:
      return 'Duration:';
    case ChallengeType.MOKHAIOTL:
      return 'Delve level 1 - 8 duration:';
    case ChallengeType.COX:
    case ChallengeType.TOA:
      return null;
  }
}

function PersonalBests({ summary, tick }: CardProps<PersonalBestsSummary>) {
  const { personalBestCount, topPersonalBests } = summary;
  if (topPersonalBests.length === 0) {
    return null;
  }
  const pbs = topPersonalBests.slice(0, MAXIMUM_SHOWN_PBS);
  const topPb = pbs[0];
  const topPbMessage = completionMessage(topPb.type);

  return (
    <section className={`${cardStyles.card} ${styles.personalBestsCard}`}>
      <i
        className={`fas fa-angles-up ${cardStyles.backgroundIcon}`}
        aria-hidden="true"
      />
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        You set
      </p>
      <Count
        className={`${cardStyles.bigCount} ${entranceClass(tick, COUNT_START_TICK)}`}
        total={personalBestCount}
        tick={tick}
        startTick={COUNT_START_TICK}
      />
      <p
        className={`${cardStyles.countUnit} ${entranceClass(tick, COUNT_START_TICK)}`}
      >
        new personal best{personalBestCount !== 1 ? 's' : ''}
      </p>
      <ol className={styles.personalBests}>
        {pbs.map((pb, index) => (
          <li
            key={index}
            className={`${styles.personalBest} ${entranceClass(tick, PBS_ENTRANCE_TICK + index)}`}
            data-challenge={challengeSlug(pb.type, pb.mode)}
          >
            <span className={styles.logo}>
              <Image src={challengeLogo(pb.type)} alt="" fill sizes="160px" />
            </span>
            <span className={styles.challenge}>
              {recordedChallengeName(pb.type, pb.mode)}
              {maxPartySize(pb.type) > 1 && (
                <span className={styles.scale}>
                  {scaleNameAndColor(pb.scale)[0]}
                </span>
              )}
            </span>
            <strong className={styles.time}>
              {ticksToFormattedSeconds(pb.ticks)}
            </strong>
            <span className={styles.improvement}>{improvementLine(pb)}</span>
          </li>
        ))}
      </ol>
      {topPbMessage !== null && (
        <p
          className={`${cardStyles.chatMessage} ${styles.completionMessage} ${entranceClass(tick, 8)}`}
        >
          {topPbMessage} <span>{ticksToFormattedSeconds(topPb.ticks)}0</span>{' '}
          (new personal best)
        </p>
      )}
    </section>
  );
}

export const PERSONAL_BESTS_DEFINITION = {
  name: 'Personal bests',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 9,
  durationTicks: 15,
  eligible: ({ topPersonalBests }) =>
    topPersonalBests.length >= MINIMUM_SHOWN_PBS,
  glow: { color: '#b48cff' },
  Component: PersonalBests,
} satisfies CardDefinition<PersonalBestsSummary>;
