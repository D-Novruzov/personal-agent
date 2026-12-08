import { describe, expect, it } from 'vitest';
import { deadlineScanQuery, recordedSourceIds, renderRecordedSources } from './deadline-scan';

describe('deadlineScanQuery', () => {
  it('scans the inbox, read or unread, for the default 15 days', () => {
    expect(deadlineScanQuery()).toBe('in:inbox -from:me newer_than:15d');
  });

  it('never filters on unread', () => {
    expect(deadlineScanQuery(15)).not.toMatch(/is:unread/);
  });

  it('uses the configured window, clamped to 1..60 days', () => {
    expect(deadlineScanQuery(30)).toBe('in:inbox -from:me newer_than:30d');
    expect(deadlineScanQuery(0)).toBe('in:inbox -from:me newer_than:1d');
    expect(deadlineScanQuery(500)).toBe('in:inbox -from:me newer_than:60d');
    expect(deadlineScanQuery(Number.NaN)).toBe('in:inbox -from:me newer_than:15d');
  });
});

describe('recorded source ids (skip list for the brief)', () => {
  it('lists each email id once, ignoring manual deadlines', () => {
    const ds = [{ sourceMsgId: 'm1' }, { sourceMsgId: null }, { sourceMsgId: 'm2' }, { sourceMsgId: 'm1' }];
    expect(recordedSourceIds(ds)).toEqual(['m1', 'm2']);
    expect(renderRecordedSources(ds)).toBe('m1, m2');
  });

  it('says (none) when nothing came from email', () => {
    expect(renderRecordedSources([{ sourceMsgId: null }])).toBe('(none)');
    expect(renderRecordedSources([])).toBe('(none)');
  });
});
