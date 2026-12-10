import 'server-only';

export type Season = 'christmas';

type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

class MonthDay {
  constructor(
    readonly month: Month,
    readonly day: number,
  ) {}

  static fromDate(date: Date): MonthDay {
    return new MonthDay((date.getMonth() + 1) as Month, date.getDate());
  }

  value(): number {
    return this.month * 100 + this.day;
  }
}

/** An inclusive range of days in the year that define a season. */
type SeasonWindow = {
  season: Season;
  first: MonthDay;
  last: MonthDay;
};

const SEASON_WINDOWS: SeasonWindow[] = [
  {
    season: 'christmas',
    first: new MonthDay(12, 1),
    last: new MonthDay(12, 31),
  },
];

function isInWindow(date: MonthDay, seasonWindow: SeasonWindow): boolean {
  const onOrAfterFirst = date.value() >= seasonWindow.first.value();
  const onOrBeforeLast = date.value() <= seasonWindow.last.value();
  const wrapsYearEnd = seasonWindow.first.value() > seasonWindow.last.value();
  return wrapsYearEnd
    ? onOrAfterFirst || onOrBeforeLast
    : onOrAfterFirst && onOrBeforeLast;
}

export function currentSeason(): Season | null {
  const today = MonthDay.fromDate(new Date());
  const activeWindow = SEASON_WINDOWS.find((seasonWindow) =>
    isInWindow(today, seasonWindow),
  );
  return activeWindow?.season ?? null;
}
