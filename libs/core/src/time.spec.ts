import { describe, expect, it } from 'vitest';
import {
  isQuoteStale,
  isUsTradingDay,
  lastUsSessionDate,
  usMarketHolidays,
} from './market-calendar';
import { localDate, startOfLocalDay, zonedTime } from './time';

describe('local dates in APP_TZ', () => {
  it('Tbilisi (UTC+4) is already on the next day at 21:00 UTC', () => {
    const t = new Date('2026-12-07T21:00:00Z');
    expect(localDate(t, 'Asia/Tbilisi')).toBe('2026-12-08');
    expect(localDate(t, 'UTC')).toBe('2026-12-07');
  });

  it('start of the local day and wall-clock times', () => {
    expect(startOfLocalDay(new Date('2026-12-08T10:00:00Z'), 'Asia/Tbilisi').toISOString()).toBe(
      '2026-12-07T20:00:00.000Z',
    );
    expect(zonedTime('2026-12-08', 7, 30, 'Asia/Tbilisi').toISOString()).toBe(
      '2026-12-08T03:30:00.000Z',
    );
    // DST: New York is UTC-4 in July, UTC-5 in December.
    expect(zonedTime('2026-07-01', 9, 30, 'America/New_York').toISOString()).toBe(
      '2026-07-01T13:30:00.000Z',
    );
    expect(zonedTime('2026-12-01', 9, 30, 'America/New_York').toISOString()).toBe(
      '2026-12-01T14:30:00.000Z',
    );
  });
});

describe('US market calendar', () => {
  it('knows the 2026 NYSE holidays', () => {
    expect(usMarketHolidays(2026)).toEqual([
      '2026-01-01',
      '2026-01-19',
      '2026-02-16',
      '2026-04-03', // Good Friday
      '2026-05-25',
      '2026-06-19',
      '2026-07-03', // July 4th is a Saturday
      '2026-09-07',
      '2026-11-26',
      '2026-12-25',
    ]);
    // New Year's Day on a Saturday is not observed on the Friday before.
    expect(usMarketHolidays(2028)).not.toContain('2027-12-31');
  });

  it('weekends and holidays are not trading days', () => {
    expect(isUsTradingDay('2026-12-07')).toBe(true); // Monday
    expect(isUsTradingDay('2026-12-05')).toBe(false); // Saturday
    expect(isUsTradingDay('2026-11-26')).toBe(false); // Thanksgiving
  });

  it('the last session is the latest one that has opened', () => {
    // Tuesday 06:00 New York (pre-market) -> Monday.
    expect(lastUsSessionDate(new Date('2026-12-08T11:00:00Z'))).toBe('2026-12-07');
    // Tuesday 10:00 New York -> Tuesday.
    expect(lastUsSessionDate(new Date('2026-12-08T15:00:00Z'))).toBe('2026-12-08');
    // Monday after Thanksgiving weekend, 08:00 New York -> Friday 2026-11-27.
    expect(lastUsSessionDate(new Date('2026-11-30T13:00:00Z'))).toBe('2026-11-27');
  });

  it('a quote is stale on weekends/holidays or when older than the last session', () => {
    const fridayClose = new Date('2026-12-04T21:00:00Z'); // Fri 16:00 New York
    // Saturday 07:30 Tbilisi = Friday 22:30 New York: Friday's session is news.
    expect(isQuoteStale(fridayClose, new Date('2026-12-05T03:30:00Z'))).toBe(false);
    // Sunday 07:30 Tbilisi = Saturday 22:30 New York: markets closed.
    expect(isQuoteStale(fridayClose, new Date('2026-12-06T03:30:00Z'))).toBe(true);
    // Tuesday midday New York with a quote from Friday (e.g. a halted symbol).
    expect(isQuoteStale(fridayClose, new Date('2026-12-08T17:00:00Z'))).toBe(true);
    // Thanksgiving midday.
    expect(isQuoteStale(new Date('2026-11-25T21:00:00Z'), new Date('2026-11-26T17:00:00Z'))).toBe(
      true,
    );
  });
});
