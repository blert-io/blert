import { ChallengeMode, ChallengeType } from '@blert/common';

import { formatMonthDay } from '@/utils/time';

import { CardDefinition, CardProps, entranceClass } from '../card';
import { Count } from '../count';
import { PlayerYearSummary } from '../data';
import { ticksAsTime } from '../format';

import cardStyles from '../card.module.scss';
import styles from './overview.module.scss';

const SUMMARY_FIELDS = [
  'year',
  'recordedChallenges',
  'challengeTotals',
  'challengeCountPercentile',
  'firstRecordedAt',
] as const satisfies readonly (keyof PlayerYearSummary)[];

type OverviewSummary = Pick<PlayerYearSummary, (typeof SUMMARY_FIELDS)[number]>;

const COUNT_START_TICK = 2;

const CUTOFF_PERCENTILE = 60;

const APRIL = 3; // 0-based

function closingLine(summary: OverviewSummary): string | null {
  const percent = Math.floor(summary.challengeCountPercentile);
  if (percent >= 99) {
    return "You're in the top 1% of Blert users. Feel special?";
  }

  const tobStats = summary.recordedChallenges.find(
    (c) => c.mode === ChallengeMode.TOB_REGULAR,
  )?.stats;
  if (
    tobStats !== undefined &&
    tobStats.outcomes.resets > 100 &&
    tobStats.outcomes.resets / tobStats.count > 0.29
  ) {
    return 'Maiden might have to file a restraining order.';
  }

  const colosseumStats = summary.recordedChallenges.find(
    (c) => c.type === ChallengeType.COLOSSEUM,
  )?.stats;
  if (
    colosseumStats !== undefined &&
    colosseumStats.outcomes.resets > 100 &&
    colosseumStats.outcomes.resets / colosseumStats.count >= 0.45
  ) {
    return 'You occasionally get to Wave 5.';
  }

  if (percent >= 90) {
    return `That's more than ${percent}% of Blert users. Thanks for the data.`;
  }
  if (percent > CUTOFF_PERCENTILE) {
    return `That's more than ${percent}% of Blert users.`;
  }

  const firstRecorded = new Date(summary.firstRecordedAt);
  if (
    firstRecorded.getFullYear() === summary.year &&
    firstRecorded.getMonth() >= APRIL &&
    summary.challengeTotals.count >= 50
  ) {
    return `Not bad for someone who first turned up on ${formatMonthDay(firstRecorded)}.`;
  }

  return null;
}

function Overview({ summary, tick }: CardProps<OverviewSummary>) {
  const { completions, wipes, resets } = summary.challengeTotals.outcomes;
  const ticks = summary.challengeTotals.totalChallengeTicks;
  const challenges = summary.challengeTotals.count;

  const outcomes = [
    { name: 'completed', count: completions },
    { name: 'wiped', count: wipes },
    { name: 'reset', count: resets },
  ];
  const totalTime = ticksAsTime(ticks);
  const closing = closingLine(summary);

  return (
    <section className={`${cardStyles.card} ${styles.overview}`}>
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        In {summary.year} you recorded
      </p>
      <Count
        className={`${cardStyles.bigCount} ${entranceClass(tick, COUNT_START_TICK)}`}
        total={challenges}
        tick={tick}
        startTick={COUNT_START_TICK}
      />
      <p
        className={`${cardStyles.countUnit} ${entranceClass(tick, COUNT_START_TICK)}`}
      >
        challenges
      </p>
      <div className={`${styles.outcomes} ${entranceClass(tick, 5)}`}>
        <div className={styles.outcomeBar}>
          {outcomes.map(({ name, count }) => (
            <span key={name} style={{ flexGrow: count }} />
          ))}
        </div>
        <ul className={styles.outcomeLegend}>
          {outcomes.map(({ name, count }) => (
            <li key={name}>
              <strong>{count.toLocaleString()}</strong> {name}
            </li>
          ))}
        </ul>
      </div>
      <p className={`${cardStyles.figure} ${entranceClass(tick, 6)}`}>
        <strong>{totalTime.amount.toLocaleString()}</strong> {totalTime.unit}{' '}
        potting
      </p>
      <p className={`${cardStyles.figure} ${entranceClass(tick, 7)}`}>
        <strong>{ticks.toLocaleString()}</strong> game ticks
      </p>
      {closing !== null && (
        <p className={`${cardStyles.closingLine} ${entranceClass(tick, 8)}`}>
          {closing}
        </p>
      )}
    </section>
  );
}

export const OVERVIEW_DEFINITION: CardDefinition<OverviewSummary> = {
  name: 'Overview',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 9,
  durationTicks: 15,
  challengeFill: (summary) => summary.recordedChallenges.at(0) ?? null,
  Component: Overview,
};
