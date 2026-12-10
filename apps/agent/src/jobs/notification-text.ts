import type { Language, BriefOutput } from '@agent/agent';
import type { Notification } from '@agent/core';
import type { AlertCandidate, DeadlineFacts } from './alert-candidates';

/**
 * The wording of the pushes that jobs send in code (the agent's text, when it
 * has some, only replaces an alert's body). Pure and deterministic, in the
 * scheduled language (English or Georgian).
 */

const MAX_LINES = 3;
const MAX_LINE = 90;

const T = {
  en: {
    briefTitle: 'Morning brief',
    nothingUrgent: 'Nothing urgent today',
    more: (n: number) => `+${n} more`,
    due: (when: string) => `due ${when}`,
    dueIn: (h: number) => `due in ${h} h`,
    overdue: 'overdue',
    wasDue: (when: string) => `was due ${when}`,
    drop: (pct: string, threshold: number) => `${pct} today, past your -${threshold}% alert`,
    price: (p: string) => `Price ${p}.`,
    failed: (label: string) => `${label} failed`,
    labels: {
      brief: 'Morning brief',
      manualBrief: 'Brief (manual run)',
      alerts: 'Daily alerts',
      manualAlerts: 'Alerts (manual run)',
      action: 'Sending an approved email',
      other: 'A background job',
    },
    locale: 'en-GB',
  },
  ka: {
    briefTitle: 'დილის მიმოხილვა',
    nothingUrgent: 'დღეს სასწრაფო არაფერია',
    more: (n: number) => `+${n} სხვა`,
    due: (when: string) => `ვადა ${when}`,
    dueIn: (h: number) => `ვადა: ${h} სთ-ში`,
    overdue: 'ვადაგადაცილებულია',
    wasDue: (when: string) => `ვადა იყო ${when}`,
    drop: (pct: string, threshold: number) => `დღეს ${pct}, გადაცდა თქვენს -${threshold}% ზღვარს`,
    price: (p: string) => `ფასი ${p}.`,
    failed: (label: string) => `${label} ვერ შესრულდა`,
    labels: {
      brief: 'დილის მიმოხილვა',
      manualBrief: 'მიმოხილვა (ხელით გაშვება)',
      alerts: 'დღიური შეტყობინებები',
      manualAlerts: 'შეტყობინებები (ხელით გაშვება)',
      action: 'დადასტურებული წერილის გაგზავნა',
      other: 'ფონური დავალება',
    },
    locale: 'ka-GE',
  },
} as const;

export type JobLabel = keyof (typeof T)['en']['labels'];

const clip = (s: string, max = MAX_LINE) => {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};

/** "Wed 14:00" in APP_TZ (a weekday, so "tomorrow 09:00" is not mistaken for today). */
export function formatDue(dueAt: Date | string, lang: Language, timeZone: string): string {
  return new Intl.DateTimeFormat(T[lang].locale, {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(dueAt));
}

/** Whole hours until due, at least 1 ("due in 1 h" for the last hour). */
export function hoursUntil(dueAt: Date | string, now: Date): number {
  return Math.max(1, Math.ceil((new Date(dueAt).getTime() - now.getTime()) / 3_600_000));
}

/** Signed percent with two decimals: "-7.10%". */
export const formatPct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;

/**
 * The morning-brief push: deadlines due within the warning window first, then
 * the agent's flagged items (most urgent first) that are not one of those
 * deadlines, at most three lines in all; else "Nothing urgent today".
 */
export function briefNotification(
  brief: Pick<BriefOutput, 'flagged'>,
  dueDeadlines: readonly DeadlineFacts[],
  ctx: { lang: Language; timeZone: string; now: Date },
): Notification {
  const t = T[ctx.lang];
  const deadlines = [...dueDeadlines].sort(
    (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime(),
  );
  const deadlineLines = deadlines.map((d) =>
    clip(`${d.title} — ${t.due(formatDue(d.dueAt, ctx.lang, ctx.timeZone))}`),
  );
  const titles = deadlines.map((d) => d.title.toLowerCase());
  const flaggedLines = brief.flagged
    .filter((f) => !titles.some((title) => f.item.toLowerCase().includes(title)))
    .map((f) => clip(`${f.item} — ${f.reason}`));

  const all = [...deadlineLines, ...flaggedLines];
  if (all.length === 0) return { title: t.briefTitle, body: t.nothingUrgent, screen: 'brief' };
  const lines = all.slice(0, MAX_LINES);
  if (all.length > MAX_LINES) lines.push(t.more(all.length - MAX_LINES));
  return { title: t.briefTitle, body: lines.join('\n'), screen: 'brief' };
}

/**
 * One alert's push, decided in code: drop "NVDA -7.10%" with the threshold;
 * deadline title with its due time and "due in N h"; overdue likewise. The
 * agent's text, when it produced one in time, replaces a drop's body.
 */
export function alertNotification(
  c: AlertCandidate,
  ctx: { lang: Language; timeZone: string; now: Date },
  enrichedBody?: string,
): Notification {
  const t = T[ctx.lang];
  if (c.kind === 'drop') {
    const { ticker, changePct, thresholdPct, price } = c.drop;
    const fallback = [
      `${t.drop(formatPct(changePct), thresholdPct)}.`,
      price === null ? '' : t.price(price.toFixed(2)),
    ]
      .filter(Boolean)
      .join(' ');
    return {
      title: `${ticker} ${formatPct(changePct)}`,
      body: clip(enrichedBody?.trim() || fallback, 300),
      screen: 'dashboard',
    };
  }
  const when = formatDue(c.deadline.dueAt, ctx.lang, ctx.timeZone);
  const body =
    c.kind === 'overdue'
      ? `${t.wasDue(when)} — ${t.overdue}`
      : `${t.due(when)} — ${t.dueIn(hoursUntil(c.deadline.dueAt, ctx.now))}`;
  return { title: clip(c.deadline.title, 60), body, screen: 'deadlines' };
}

/** A job's name in the user's language. */
export const jobLabel = (job: JobLabel, lang: Language): string => T[lang].labels[job];

/** "<job> failed" with the short reason as the body. */
export function failureNotification(job: JobLabel, reason: string, lang: Language): Notification {
  const t = T[lang];
  return { title: t.failed(t.labels[job]), body: clip(reason, 200), screen: 'dashboard' };
}
