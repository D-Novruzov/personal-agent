import { parseExpression } from 'cron-parser';

/**
 * The latest time `cron` fired at or before `now`, evaluated in `tz` — the
 * same parser (cron-parser 4) pg-boss uses for its schedules.
 */
export function previousRun(cron: string, tz: string, now: Date): Date {
  // currentDate is exclusive for prev(); +1 ms makes "exactly now" count.
  return parseExpression(cron, { tz, currentDate: new Date(now.getTime() + 1) })
    .prev()
    .toDate();
}
