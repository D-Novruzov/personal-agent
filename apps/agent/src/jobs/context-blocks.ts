import type { Deadline, Topic, WatchlistItem } from '@agent/core';
import { ALL_SKILLS, type SkillName } from '@agent/agent';

/** Skill names of a topic (comma-separated in the DB), unknown names dropped. */
export const skillsOf = (t: Topic): SkillName[] =>
  t.skill
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is SkillName => (ALL_SKILLS as readonly string[]).includes(s));

/** Context blocks for task prompts (rendered inside <topics>, <watchlist>, <deadlines>). */
export const renderTopics = (topics: Topic[]): string =>
  topics
    .map(
      (t) =>
        `<topic name="${t.name}">\nskills: ${skillsOf(t).join(', ')}\ninstructions: ${t.instructions}\n</topic>`,
    )
    .join('\n');

export const renderWatchlist = (items: WatchlistItem[], defaultPct: number): string =>
  items.length
    ? items.map((i) => `- ${i.ticker} (drop threshold ${i.dropAlertPct ?? defaultPct}%)`).join('\n')
    : '- (empty)';

export const renderDeadlines = (deadlines: Pick<Deadline, 'title' | 'dueAt'>[]): string =>
  deadlines.length
    ? deadlines.map((d) => `- ${d.title} — due ${d.dueAt.toISOString()}`).join('\n')
    : '- none';
