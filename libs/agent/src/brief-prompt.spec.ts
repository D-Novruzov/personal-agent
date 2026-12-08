import { describe, expect, it } from 'vitest';
import { deadlineScanQuery, renderRecordedSources } from './deadline-scan';
import { PromptLoader } from './prompts';

const render = (recorded: Array<{ sourceMsgId: string | null }>, days = 15) =>
  new PromptLoader().render('run-brief.task.md', {
    date: '2026-12-08',
    topics: '',
    watchlist: '- (empty)',
    market: '',
    deadlines: '- none',
    warningHours: '48',
    deadlineQuery: deadlineScanQuery(days),
    recordedSources: renderRecordedSources(recorded),
  });

describe('run-brief task prompt: deadline scan', () => {
  it('gives the read-or-unread scan query inside <deadlines>', () => {
    const prompt = render([]);
    const block = prompt.slice(prompt.indexOf('<deadlines>'), prompt.indexOf('</deadlines>'));
    expect(block).toContain('`in:inbox -from:me newer_than:15d`');
    expect(prompt).not.toMatch(/search_emails[^\n]*is:unread newer_than:1d/);
  });

  it('lists the email ids of recorded deadlines to skip', () => {
    const prompt = render([{ sourceMsgId: 'm1' }, { sourceMsgId: null }, { sourceMsgId: 'm2' }]);
    const block = prompt.slice(prompt.indexOf('<deadlines>'), prompt.indexOf('</deadlines>'));
    expect(block).toMatch(/already produced a recorded deadline[^\n]*: m1, m2$/m);
    expect(prompt).toMatch(/Skip every email whose id is in the recorded list/);
  });

  it('follows the configured window', () => {
    expect(render([], 30)).toContain('`in:inbox -from:me newer_than:30d`');
  });
});
