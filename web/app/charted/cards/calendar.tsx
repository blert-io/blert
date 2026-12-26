import { formatLongMonthDay } from '@/utils/time';

import { CardDefinition, CardProps, entranceClass } from '../card';
import { Count } from '../count';
import { PlayerYearSummary } from '../data';

import cardStyles from '../card.module.scss';
import styles from './calendar.module.scss';

const SUMMARY_FIELDS = [
  'year',
  'dailyChallengeCounts',
] as const satisfies readonly (keyof PlayerYearSummary)[];

type CalendarSummary = Pick<PlayerYearSummary, (typeof SUMMARY_FIELDS)[number]>;

const MINIMUM_ACTIVE_DAYS = 20;

function activeDays(dailyCounts: number[]): number {
  return dailyCounts.filter((count) => count > 0).length;
}

function longestStreak(dailyCounts: number[]): number {
  let streak = 0;
  let longest = 0;
  for (const count of dailyCounts) {
    streak = count > 0 ? streak + 1 : 0;
    longest = Math.max(longest, streak);
  }
  return longest;
}

const MONTH_NAME = new Intl.DateTimeFormat('en-US', { month: 'short' });

function monthsOfYear(year: number) {
  let firstDay = 0;
  return Array.from({ length: 12 }, (_, index) => {
    const start = new Date(year, index, 1);
    const month = {
      name: MONTH_NAME.format(start),
      firstDay,
      length: new Date(year, index + 1, 0).getDate(),
      // Weeks start on Monday.
      firstColumn: ((start.getDay() + 6) % 7) + 1,
    };
    firstDay += month.length;
    return month;
  });
}

const MINIMUM_BRIGHTNESS = 0.2;

const MONTHS_ENTRANCE_TICK = 3;
const MONTH_STAGGER_SECONDS = 0.1;

function Months({
  year,
  dailyCounts,
  busiestDay,
  tick,
}: {
  year: number;
  dailyCounts: number[];
  busiestDay: number;
  tick: number;
}) {
  const activeCounts = dailyCounts.filter((count) => count > 0);

  const brightness = (count: number) => {
    if (count === 0) {
      return 0;
    }
    const quieterDays = activeCounts.filter((other) => other <= count).length;
    const rank = quieterDays / activeCounts.length;
    return MINIMUM_BRIGHTNESS + (1 - MINIMUM_BRIGHTNESS) * rank;
  };

  return (
    <div className={styles.months} aria-hidden="true">
      {monthsOfYear(year).map(
        ({ name, firstDay, length, firstColumn }, monthIndex) => (
          <div
            key={name}
            className={entranceClass(tick, MONTHS_ENTRANCE_TICK)}
            style={{
              transitionDelay: `${monthIndex * MONTH_STAGGER_SECONDS}s`,
            }}
          >
            <span className={styles.monthName}>{name}</span>
            <div className={styles.days}>
              {Array.from({ length }, (_, dayOfMonth) => {
                const day = firstDay + dayOfMonth;
                const collected = day < dailyCounts.length;
                return (
                  <i
                    key={day}
                    className={`${collected ? '' : styles.upcoming} ${day === busiestDay ? styles.busiest : ''}`}
                    style={
                      {
                        '--brightness': collected
                          ? brightness(dailyCounts[day])
                          : 0,
                        gridColumnStart:
                          dayOfMonth === 0 ? firstColumn : undefined,
                      } as React.CSSProperties
                    }
                  />
                );
              })}
            </div>
          </div>
        ),
      )}
    </div>
  );
}

const COUNT_START_TICK = 2;

function Calendar({ summary, tick }: CardProps<CalendarSummary>) {
  const { year, dailyChallengeCounts: dailyCounts } = summary;
  const streak = longestStreak(dailyCounts);
  const mostChallenges = Math.max(...dailyCounts);
  const busiestDay = dailyCounts.indexOf(mostChallenges);

  return (
    <section className={`${cardStyles.card} ${styles.calendar}`}>
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        You showed up on
      </p>
      <Count
        className={`${cardStyles.bigCount} ${entranceClass(tick, COUNT_START_TICK)}`}
        total={activeDays(dailyCounts)}
        tick={tick}
        startTick={COUNT_START_TICK}
      />
      <p
        className={`${cardStyles.countUnit} ${entranceClass(tick, COUNT_START_TICK)}`}
      >
        days of {dailyCounts.length}
      </p>
      <Months
        year={year}
        dailyCounts={dailyCounts}
        busiestDay={busiestDay}
        tick={tick}
      />
      <p className={`${cardStyles.figure} ${entranceClass(tick, 7)}`}>
        <strong>{streak}</strong> {streak === 1 ? 'day' : 'days'} in a row was
        your longest streak
      </p>
      <p className={`${cardStyles.figure} ${entranceClass(tick, 8)}`}>
        <strong>{mostChallenges}</strong> runs on{' '}
        {formatLongMonthDay(new Date(year, 0, busiestDay + 1))}
      </p>
    </section>
  );
}

export const CALENDAR_DEFINITION = {
  name: 'Calendar',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 9,
  durationTicks: 15,
  eligible: ({ dailyChallengeCounts }) =>
    activeDays(dailyChallengeCounts) >= MINIMUM_ACTIVE_DAYS,
  glow: { color: '#4fe0c8' },
  Component: Calendar,
} satisfies CardDefinition<CalendarSummary>;
