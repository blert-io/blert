import { ChallengeType } from '@blert/common';
import { memo, useId } from 'react';
import {
  Area,
  ComposedChart,
  Label,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';

import { challengeSlug, scaleNameAndColor } from '@/utils/challenge';
import { TICK_MS, ticksToFormattedSeconds } from '@/utils/tick';
import { formatMonthDay, MS_PER_WEEK } from '@/utils/time';

import { CardDefinition, CardProps, entranceClass } from '../card';

import { Player2026Summary } from './data';

import cardStyles from '../card.module.scss';
import styles from './archive-progression.module.scss';

const SUMMARY_FIELDS = [
  'archive',
] as const satisfies readonly (keyof Player2026Summary)[];

type ArchiveProgressionSummary = Pick<
  Player2026Summary,
  (typeof SUMMARY_FIELDS)[number]
>;

type Progression = NonNullable<
  NonNullable<ArchiveProgressionSummary['archive']>['progression']
>;

type PersonalBest = Progression['personalBests'][number];

const LINE_DRAW_TICKS = 4;

// Memoized as Recharts restarts its animations whenever its data is recreated.
const ProgressionChart = memo(function ProgressionChart({
  progression,
  first,
  best,
  animated,
}: {
  progression: Progression;
  first: PersonalBest;
  best: PersonalBest;
  animated: boolean;
}) {
  const gradientId = useId();

  const personalBests = progression.personalBests.map(
    ({ recordedAt, ticks }) => ({
      time: new Date(recordedAt).getTime(),
      ticks,
    }),
  );
  // Places each week's median at the middle of its week.
  const medians = progression.weeklyMedians.map(({ weekStart, ticks }) => ({
    time: new Date(weekStart).getTime() + MS_PER_WEEK / 2,
    ticks,
  }));

  const firstTime = new Date(first.recordedAt).getTime();
  const bestTime = new Date(best.recordedAt).getTime();

  const allTimes = [...personalBests, ...medians].map(({ time }) => time);
  const minTime = Math.min(...allTimes);
  const maxTime = Math.max(...allTimes);
  const middleTime = (minTime + maxTime) / 2;
  // Keep the best time's label inside the plot wherever its point falls.
  const bestAnchor = bestTime > middleTime ? 'end' : 'start';

  const allTicks = [...personalBests, ...medians].map(({ ticks }) => ticks);
  const minTicks = Math.min(...allTicks);
  const maxTicks = Math.max(...allTicks);
  const tickPad = Math.max(20, Math.round((maxTicks - minTicks) * 0.16));

  const lineAnimation = {
    isAnimationActive: animated ? 'auto' : false,
    animationDuration: LINE_DRAW_TICKS * TICK_MS,
    animationEasing: 'ease-out',
  } as const;

  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart
        margin={{ top: 8, right: 12, bottom: 8, left: 12 }}
        accessibilityLayer={false}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              stopColor="var(--challenge-color)"
              stopOpacity={0.3}
            />
            <stop
              offset="100%"
              stopColor="var(--challenge-color)"
              stopOpacity={0.01}
            />
          </linearGradient>
        </defs>
        <XAxis
          dataKey="time"
          type="number"
          domain={[minTime, maxTime]}
          ticks={[firstTime, bestTime]}
          tickFormatter={(time: number) => formatMonthDay(new Date(time))}
          interval={0}
          height={24}
          tickLine={false}
          tickMargin={6}
          stroke="var(--blert-font-color-secondary)"
          axisLine={{
            stroke: 'var(--blert-font-color-primary)',
            strokeOpacity: 0.1,
          }}
        />
        <YAxis
          dataKey="ticks"
          type="number"
          domain={[minTicks - tickPad, maxTicks + tickPad]}
          hide
        />
        <ReferenceLine
          y={first.ticks}
          stroke="var(--blert-font-color-primary)"
          strokeOpacity={0.14}
          strokeDasharray="3 4"
        />
        <ReferenceLine
          y={best.ticks}
          stroke="var(--challenge-color)"
          strokeOpacity={0.22}
          strokeDasharray="3 4"
        />
        <Line
          data={medians}
          dataKey="ticks"
          stroke="var(--blert-font-color-primary)"
          strokeOpacity={0.45}
          strokeWidth="0.13em"
          strokeDasharray="4 4"
          dot={false}
          activeDot={false}
          {...lineAnimation}
        />
        <Area
          data={personalBests}
          dataKey="ticks"
          baseValue="dataMin"
          stroke="var(--challenge-color)"
          strokeWidth="0.24em"
          fill={`url(#${gradientId})`}
          dot={false}
          activeDot={false}
          {...lineAnimation}
        />
        <ReferenceDot
          className={styles.firstPoint}
          x={firstTime}
          y={first.ticks}
          r={3}
          fill="var(--challenge-color)"
          stroke="none"
        >
          <Label
            className={styles.firstTime}
            value={ticksToFormattedSeconds(first.ticks)}
            position="top"
            offset={6}
            textAnchor="start"
            fill="var(--blert-font-color-secondary)"
          />
        </ReferenceDot>
        <ReferenceDot
          className={styles.bestHalo}
          x={bestTime}
          y={best.ticks}
          r={9}
          fill="var(--challenge-color)"
          fillOpacity={0.22}
          stroke="none"
        />
        <ReferenceDot
          className={styles.bestPoint}
          x={bestTime}
          y={best.ticks}
          r={4.5}
          fill="var(--challenge-color)"
          stroke="none"
        >
          <Label
            className={styles.bestTime}
            value={ticksToFormattedSeconds(best.ticks)}
            position="bottom"
            offset={8}
            textAnchor={bestAnchor}
            fill="var(--blert-font-color-primary)"
          />
        </ReferenceDot>
      </ComposedChart>
    </ResponsiveContainer>
  );
});

const CHART_ENTRANCE_TICK = 4;
const CHART_DRAWN_TICK = CHART_ENTRANCE_TICK + LINE_DRAW_TICKS;

const MINIMUM_IMPROVEMENT_TICKS = 100;

function ArchiveProgression({
  summary,
  tick,
}: CardProps<ArchiveProgressionSummary>) {
  const progression = summary.archive?.progression ?? null;
  if (progression === null) {
    return null;
  }

  const first = progression.personalBests[0];
  const best = progression.personalBests.at(-1)!;
  const playerImprovement = first.ticks - best.ticks;

  const [scaleName] = scaleNameAndColor(progression.scale);
  const firstDate = formatMonthDay(new Date(first.recordedAt));
  const bestDate = formatMonthDay(new Date(best.recordedAt));

  const firstMedian = progression.weeklyMedians[0];
  const latestMedian = progression.weeklyMedians.at(-1)!;
  const medianImprovement = firstMedian.ticks - latestMedian.ticks;
  const improvement = ticksToFormattedSeconds(playerImprovement);

  return (
    <section
      className={`${cardStyles.card} ${styles.archiveProgression}`}
      data-challenge={challengeSlug(ChallengeType.TFA)}
    >
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        Along the way, you cut
      </p>
      <p
        className={`${styles.heroDelta} ${entranceClass(tick, 2)}`}
        style={{ '--characters': improvement.length } as React.CSSProperties}
      >
        {improvement}
      </p>
      <p className={`${styles.measure} ${entranceClass(tick, 3)}`}>
        off your {scaleName} overall time
      </p>

      <div
        className={`${styles.chart} ${entranceClass(tick, CHART_ENTRANCE_TICK)}`}
        role="img"
        aria-label={`Your personal bests from ${firstDate} to ${bestDate}, against the Blert median`}
      >
        <div className={styles.chartLegend} aria-hidden="true">
          <span className={styles.legendYou}>
            <i />
            Your PB
          </span>
          <span className={styles.legendMedian}>
            <i />
            Blert median
          </span>
        </div>
        <div className={styles.chartPlot}>
          {tick >= CHART_ENTRANCE_TICK && (
            <ProgressionChart
              progression={progression}
              first={first}
              best={best}
              animated={tick < CHART_DRAWN_TICK}
            />
          )}
        </div>
      </div>

      {medianImprovement > 0 && (
        <p
          className={`${styles.medianChange} ${entranceClass(tick, CHART_DRAWN_TICK)}`}
        >
          The Blert median fell{' '}
          <strong>{ticksToFormattedSeconds(medianImprovement)}</strong> over the
          same stretch.
        </p>
      )}
    </section>
  );
}

export const ARCHIVE_PROGRESSION_DEFINITION = {
  name: 'Archive progression',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 9,
  durationTicks: 15,
  eligible: (summary) => {
    const progression = summary.archive?.progression ?? null;
    if (progression === null) {
      return false;
    }

    const first = progression.personalBests[0];
    const best = progression.personalBests.at(-1)!;
    return first.ticks - best.ticks >= MINIMUM_IMPROVEMENT_TICKS;
  },
  Component: ArchiveProgression,
} satisfies CardDefinition<ArchiveProgressionSummary>;
