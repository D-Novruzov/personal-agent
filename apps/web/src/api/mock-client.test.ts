import { describe, expect, it } from 'vitest';
import {
  actionListSchema,
  briefSchema,
  deadlineListSchema,
  healthResponseSchema,
  runBriefResponseSchema,
  settingsSchema,
  watchlistSchema,
} from '@agent/contracts';
import { MockApiClient } from './mock-client';
import type { ChatEvent } from './types';

describe('MockApiClient returns schema-valid data', () => {
  const api = new MockApiClient();

  it('brief, settings, watchlist, deadlines, actions, health all validate', async () => {
    // .parse throws on invalid data, so a successful parse proves conformance.
    briefSchema.parse(await api.getLatestBrief());
    runBriefResponseSchema.parse(await api.runBrief());
    settingsSchema.parse(await api.getSettings());
    healthResponseSchema.parse(await api.getHealth());

    const watchlist = watchlistSchema.parse(await api.getWatchlist());
    expect(watchlist).toHaveLength(13); // 13-ticker watchlist per spec
    expect(watchlist.map((w) => w.ticker)).toEqual(
      expect.arrayContaining(['NVDA', 'AVGO', 'MU']),
    );

    const deadlines = deadlineListSchema.parse(await api.getDeadlines());
    expect(deadlines).toHaveLength(3);

    const pending = actionListSchema.parse(await api.listActions('PENDING'));
    expect(pending).toHaveLength(2);
    expect(pending.map((a) => a.account).sort()).toEqual(['PERSONAL', 'UNIVERSITY']);
  });

  it('chat streams a tool event, tokens, and a done event', async () => {
    const events: ChatEvent['type'][] = [];
    let tokens = '';
    await api.chat(
      { message: 'any news?', voiceMode: false },
      {
        onToken: (t) => {
          events.push('token');
          tokens += t;
        },
        onTool: () => events.push('tool'),
        onDone: () => events.push('done'),
        onError: () => events.push('error'),
      },
    );
    expect(events).toContain('tool');
    expect(events).toContain('done');
    expect(events).not.toContain('error');
    expect(tokens.length).toBeGreaterThan(0);
  });

  it('approve moves an action out of PENDING', async () => {
    await api.approveAction('act_personal_1');
    const pending = await api.listActions('PENDING');
    expect(pending.find((a) => a.id === 'act_personal_1')).toBeUndefined();
  });

  it('creates a PENDING draft without sending it', async () => {
    const created = await api.createAction({
      account: 'UNIVERSITY',
      payload: {
        to: ['professor@uni.example.edu'],
        subject: 'Re: Project',
        body: 'Thanks for the feedback.',
      },
    });
    expect(created.status).toBe('PENDING');
    expect(created.account).toBe('UNIVERSITY');
    expect((await api.listActions('PENDING')).some((action) => action.id === created.id)).toBe(true);
  });
});
