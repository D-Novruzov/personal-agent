import { addDays, localDate, weekday, zonedTime } from './time';

/**
 * US equity market calendar (NYSE/Nasdaq regular sessions, 09:30–16:00
 * America/New_York). Used to tell whether a quote describes a session the
 * user has not seen yet, or whether the markets are simply closed (weekend,
 * holiday) and the "change %" is old news that must not trigger an alert.
 */
export const US_MARKET_TZ = 'America/New_York';
const OPEN = { hour: 9, minute: 30 };

const ymd = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** n-th (1-based) given weekday of a month; n = -1 for the last one. */
function nthWeekday(year: number, month: number, dow: number, n: number): string {
  if (n > 0) {
    const first = weekday(ymd(year, month, 1));
    return ymd(year, month, 1 + ((dow - first + 7) % 7) + (n - 1) * 7);
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = weekday(ymd(year, month, lastDay));
  return ymd(year, month, lastDay - ((last - dow + 7) % 7));
}

/** Western Easter Sunday (anonymous Gregorian algorithm). */
function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymd(year, month, day);
}

/** Saturday holidays are observed on Friday, Sunday holidays on Monday. */
function observed(date: string): string {
  const dow = weekday(date);
  return dow === 6 ? addDays(date, -1) : dow === 0 ? addDays(date, 1) : date;
}

/** Full-day NYSE holidays of a year (early closes are ordinary sessions here). */
export function usMarketHolidays(year: number): string[] {
  const newYear = ymd(year, 1, 1);
  return [
    // NYSE does not move New Year's Day to the Friday before when it falls on a Saturday.
    weekday(newYear) === 6 ? null : observed(newYear),
    nthWeekday(year, 1, 1, 3), // Martin Luther King Jr. Day
    nthWeekday(year, 2, 1, 3), // Washington's Birthday
    addDays(easter(year), -2), // Good Friday
    nthWeekday(year, 5, 1, -1), // Memorial Day
    observed(ymd(year, 6, 19)), // Juneteenth
    observed(ymd(year, 7, 4)), // Independence Day
    nthWeekday(year, 9, 1, 1), // Labor Day
    nthWeekday(year, 11, 4, 4), // Thanksgiving
    observed(ymd(year, 12, 25)), // Christmas
  ].filter((d): d is string => d !== null);
}

/** Whether a New York calendar date ("YYYY-MM-DD") has a regular session. */
export function isUsTradingDay(date: string): boolean {
  const dow = weekday(date);
  if (dow === 0 || dow === 6) return false;
  return !usMarketHolidays(Number(date.slice(0, 4))).includes(date);
}

/** New York date of the most recent session that has opened at or before `now`. */
export function lastUsSessionDate(now: Date): string {
  let day = localDate(now, US_MARKET_TZ);
  if (isUsTradingDay(day) && now >= zonedTime(day, OPEN.hour, OPEN.minute, US_MARKET_TZ)) {
    return day;
  }
  do day = addDays(day, -1);
  while (!isUsTradingDay(day));
  return day;
}

export interface MarketSession {
  /** False on weekends and US market holidays (New York date of `now`). */
  tradingDay: boolean;
  /** New York date of the latest session that has opened. */
  lastSession: string;
}

export function usMarketSession(now: Date): MarketSession {
  return {
    tradingDay: isUsTradingDay(localDate(now, US_MARKET_TZ)),
    lastSession: lastUsSessionDate(now),
  };
}

/**
 * A quote is stale when the markets are closed today (weekend or holiday in
 * New York) or when it is older than the last session that has opened. A
 * stale change % is old news: it never triggers a drop alert.
 */
export function isQuoteStale(quoteAt: Date, now: Date): boolean {
  const session = usMarketSession(now);
  return !session.tradingDay || localDate(quoteAt, US_MARKET_TZ) < session.lastSession;
}
