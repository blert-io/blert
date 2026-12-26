import { CardDefinition, CardProps, entranceClass } from '../card';
import { PlayerYearSummary } from '../data';
import { recordedChallengeName, ticksAsTime } from '../format';

import cardStyles from '../card.module.scss';
import styles from './summary.module.scss';

const SUMMARY_FIELDS = [
  'username',
  'year',
  'recordedChallenges',
  'challengeTotals',
  'personalBestCount',
  'totalDeaths',
  'teammates',
] as const satisfies readonly (keyof PlayerYearSummary)[];

type SummaryCardData = Pick<PlayerYearSummary, (typeof SUMMARY_FIELDS)[number]>;

function playerStats({
  recordedChallenges: [mostPlayed],
  challengeTotals,
  personalBestCount,
  totalDeaths,
  teammates,
}: SummaryCardData): { label: string; value: string }[] {
  const time = ticksAsTime(challengeTotals.totalChallengeTicks);
  const entries = [
    { label: 'runs', value: challengeTotals.count.toLocaleString() },
    { label: time.unit, value: time.amount.toLocaleString() },
    { label: 'personal bests', value: personalBestCount.toLocaleString() },
    { label: 'deaths', value: totalDeaths.toLocaleString() },
    {
      label: 'most played',
      value: recordedChallengeName(mostPlayed.type, mostPlayed.mode),
    },
  ];
  if (teammates !== null) {
    entries.push({
      label: '#1 partner',
      value: teammates.topPartners[0].username,
    });
  }
  return entries;
}

const STATS_ENTRANCE_TICK = 3;

export function Summary({
  summary,
  tick,
  YearArtwork,
}: CardProps<SummaryCardData> & {
  YearArtwork: React.ComponentType<React.SVGProps<SVGElement>>;
}) {
  return (
    <section className={`${cardStyles.card} ${styles.summary}`}>
      <YearArtwork
        className={`${cardStyles.yearArtwork} ${styles.year} ${entranceClass(tick, 1)}`}
        role="img"
        aria-label={String(summary.year)}
      />
      <p className={`${styles.username} ${entranceClass(tick, 2)}`}>
        {summary.username}
      </p>
      <dl className={styles.stats}>
        {playerStats(summary).map(({ label, value }, index) => (
          <div
            key={label}
            className={entranceClass(tick, STATS_ENTRANCE_TICK + index)}
          >
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export const SUMMARY_DEFINITION: Omit<
  CardDefinition<SummaryCardData>,
  'Component'
> = {
  name: 'Summary',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 9,
  durationTicks: 15,
};
