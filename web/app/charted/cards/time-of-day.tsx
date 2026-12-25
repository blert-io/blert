import { formatHour } from '@/utils/time';

import { CardDefinition, CardProps, entranceClass } from '../card';
import { Count } from '../count';
import { PlayerYearSummary } from '../data';

import cardStyles from '../card.module.scss';
import styles from './time-of-day.module.scss';

const SUMMARY_FIELDS = [
  'weeklyHourCounts',
] as const satisfies readonly (keyof PlayerYearSummary)[];

type TimeOfDaySummary = Pick<
  PlayerYearSummary,
  (typeof SUMMARY_FIELDS)[number]
>;

const MINIMUM_CHALLENGES = 25;

function utcWeekToLocal(utcCounts: number[]): number[] {
  const localCounts = utcCounts.map(() => 0);
  utcCounts.forEach((count, utcHour) => {
    // January 1, 2024 was a Monday.
    const date = new Date(Date.UTC(2024, 0, 1, utcHour));
    const daysSinceMonday = (date.getDay() + 6) % 7;
    localCounts[daysSinceMonday * 24 + date.getHours()] += count;
  });
  return localCounts;
}

const FRIDAY = 4;
const SATURDAY = 5;
const SUNDAY = 6;

function toDayAndHour(hourOfWeek: number): { day: number; hour: number } {
  return { day: Math.floor(hourOfWeek / 24), hour: hourOfWeek % 24 };
}

function weekToHoursOfDay(weeklyCounts: number[]): number[] {
  const counts = new Array<number>(24).fill(0);
  weeklyCounts.forEach((count, hourOfWeek) => {
    counts[toDayAndHour(hourOfWeek).hour] += count;
  });
  return counts;
}

function weekToDays(weeklyCounts: number[]): number[] {
  const counts = new Array<number>(7).fill(0);
  weeklyCounts.forEach((count, hourOfWeek) => {
    counts[toDayAndHour(hourOfWeek).day] += count;
  });
  return counts;
}

const BUSIEST_HOURS = 4;

function findBusiest(counts: number[]): { start: number; count: number } {
  const totals = counts.map((_, start) => {
    let total = 0;
    for (let offset = 0; offset < BUSIEST_HOURS; offset++) {
      total += counts[(start + offset) % counts.length];
    }
    return total;
  });
  const count = Math.max(...totals);
  return { start: totals.indexOf(count), count };
}

function shareOfWeek(
  weeklyCounts: number[],
  matches: (day: number, hour: number) => boolean,
): number {
  let total = 0;
  let matching = 0;
  weeklyCounts.forEach((count, hourOfWeek) => {
    const { day, hour } = toDayAndHour(hourOfWeek);
    total += count;
    if (matches(day, hour)) {
      matching += count;
    }
  });
  return matching / total;
}

function isWorkingHour(day: number, hour: number): boolean {
  return day < SATURDAY && hour >= 9 && hour < 17;
}

function isPartyHour(day: number, hour: number): boolean {
  if (hour >= 23) {
    return day === FRIDAY || day === SATURDAY;
  }
  return hour < 3 && (day === SATURDAY || day === SUNDAY);
}

function isLateNight(_day: number, hour: number): boolean {
  return hour >= 23 || hour < 4;
}

function isEarlyMorning(_day: number, hour: number): boolean {
  return hour >= 4 && hour < 9;
}

function isWeekend(day: number): boolean {
  return day >= SATURDAY;
}

function isWeekdayEvening(day: number, hour: number): boolean {
  return day < SATURDAY && hour >= 17 && hour < 23;
}

function findBusiestNight(weeklyCounts: number[]): number {
  const counts = new Array<number>(7).fill(0);
  weeklyCounts.forEach((count, hourOfWeek) => {
    const { day, hour } = toDayAndHour(hourOfWeek);
    if (isLateNight(day, hour)) {
      const night = hour < 4 ? (day + 6) % 7 : day;
      counts[night] += count;
    }
  });
  return counts.indexOf(Math.max(...counts));
}

function headline(weeklyCounts: number[]): string {
  const busiestNight = findBusiestNight(weeklyCounts);
  const playsLate = shareOfWeek(weeklyCounts, isLateNight) >= 0.3;

  if (
    shareOfWeek(weeklyCounts, isPartyHour) >= 0.15 ||
    (playsLate && (busiestNight === FRIDAY || busiestNight === SATURDAY))
  ) {
    return 'While others were partying, you studied the raid.';
  }
  if (shareOfWeek(weeklyCounts, isWorkingHour) >= 0.4) {
    return 'Boss makes a dollar…';
  }
  if (playsLate) {
    return 'Degen hours.';
  }
  if (shareOfWeek(weeklyCounts, isEarlyMorning) >= 0.25) {
    return 'Wake up, cold shower, black coffee, meditate, raid.';
  }
  if (shareOfWeek(weeklyCounts, isWeekend) >= 0.45) {
    return "You'd have better PBs if you quit your job.";
  }
  if (shareOfWeek(weeklyCounts, isWeekdayEvening) >= 0.35) {
    return 'An empowered and informed member of society.';
  }
  return 'Whenever you have time, apparently.';
}

const LABELED_HOURS = [0, 6, 12, 18];

const BARS_ENTRANCE_TICK = 3;
const PERCENT_START_TICK = 5;
const DAYS_ENTRANCE_TICK = 6;

function isWithinBusiest(hour: number, start: number): boolean {
  return (hour - start + 24) % 24 < BUSIEST_HOURS;
}

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function DaysOfWeek({ counts, tick }: { counts: number[]; tick: number }) {
  const mostInDay = Math.max(...counts);
  return (
    <div
      className={`${styles.days} ${tick < DAYS_ENTRANCE_TICK ? styles.collapsed : ''}`}
    >
      {counts.map((count, day) => (
        <span key={day}>
          <i
            className={count === mostInDay ? styles.busiest : ''}
            style={
              {
                '--day': day,
                '--share-of-most': count / mostInDay,
              } as React.CSSProperties
            }
          />
          {DAY_LETTERS[day]}
        </span>
      ))}
    </div>
  );
}

function TimeOfDay({ summary, tick }: CardProps<TimeOfDaySummary>) {
  const weeklyCounts = utcWeekToLocal(summary.weeklyHourCounts);
  const counts = weekToHoursOfDay(weeklyCounts);
  const totalChallenges = counts.reduce((total, count) => total + count, 0);
  const mostInHour = Math.max(...counts);
  const busiest = findBusiest(counts);
  const busiestStart = formatHour(busiest.start);
  const busiestEnd = formatHour((busiest.start + BUSIEST_HOURS) % 24);

  return (
    <section className={`${cardStyles.card} ${styles.timeOfDay}`}>
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        Your playing hours
      </p>
      <p className={`${styles.headline} ${entranceClass(tick, 2)}`}>
        {headline(weeklyCounts)}
      </p>
      <div
        className={`${styles.dial} ${tick < BARS_ENTRANCE_TICK ? styles.collapsed : ''}`}
      >
        {counts.map((count, hour) => (
          <i
            key={hour}
            className={
              isWithinBusiest(hour, busiest.start) ? styles.busiest : ''
            }
            style={
              {
                '--hour': hour,
                '--share-of-most': count / mostInHour,
              } as React.CSSProperties
            }
          />
        ))}
        {LABELED_HOURS.map((hour) => (
          <span
            key={hour}
            className={styles.hourLabel}
            style={{ '--hour': hour } as React.CSSProperties}
          >
            {formatHour(hour)}
          </span>
        ))}
        <p
          className={`${styles.busiestShare} ${entranceClass(tick, PERCENT_START_TICK)}`}
        >
          <strong>
            <Count
              total={Math.round((100 * busiest.count) / totalChallenges)}
              tick={tick}
              startTick={PERCENT_START_TICK}
            />
            %
          </strong>
          {busiestStart} to {busiestEnd}
        </p>
      </div>
      <DaysOfWeek counts={weekToDays(weeklyCounts)} tick={tick} />
      <p className={`${cardStyles.figure} ${entranceClass(tick, 7)}`}>
        <strong>{mostInHour.toLocaleString()}</strong> started in the{' '}
        {formatHour(counts.indexOf(mostInHour))} hour alone
      </p>
    </section>
  );
}

export const TIME_OF_DAY_DEFINITION = {
  name: 'Time of day',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 9,
  durationTicks: 15,
  eligible: ({ weeklyHourCounts }) =>
    weeklyHourCounts.reduce((total, count) => total + count, 0) >=
    MINIMUM_CHALLENGES,
  glow: { color: '#ffdf8e' },
  Component: TimeOfDay,
} satisfies CardDefinition<TimeOfDaySummary>;
