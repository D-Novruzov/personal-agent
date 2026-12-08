import { describe, expect, it } from 'vitest';
import { fitMessageList } from './read-tools';

const row = (i: number, date: string) => ({ id: `m${i}`, date, snippet: 'x'.repeat(100) });

describe('search_emails result fitting', () => {
  it('returns every row when they fit', () => {
    const rows = [row(1, '2026-12-07'), row(2, '2026-11-25')];
    expect(fitMessageList(rows, 10_000)).toEqual({ messages: rows });
  });

  it('drops the oldest rows itself and says how to fetch them', () => {
    const rows = Array.from({ length: 50 }, (_, i) => row(i, i < 40 ? '2026-12-05' : '2026-11-25'));
    const out = fitMessageList(rows, 3_000);
    expect(out.messages.length).toBeLessThan(50);
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(3_000);
    expect(out.omitted).toBe(50 - out.messages.length);
    expect(out.messages[0]!.id).toBe('m0'); // newest kept
    expect(out.next).toContain('before:2026/12/06'); // day after the oldest row shown
  });
});
