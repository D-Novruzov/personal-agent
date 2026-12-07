import { z } from 'zod';
import {
  alertKey,
  describeDelivery,
  localDate,
  type AlertKind,
  type NotificationScreen,
} from '@agent/core';
import { accountSchema } from '@agent/contracts';
import { truncate } from '../text';
import { TOOL } from '../tool-names';
import type { ToolDefinition } from '../tool-registry';
import { attempt, data, fail, ok } from '../tool-result';
import { MEMORY_PREFIX, type ToolDeps } from './deps';

const ALERT_KINDS = [
  'drop',
  'deadline',
  'overdue',
  'job-failed',
  'other',
] as const satisfies readonly AlertKind[];
/** Where tapping the notification opens: deadlines for deadline items, else the brief. */
function screenFor(about: ReadonlyArray<{ kind: AlertKind }>): NotificationScreen {
  if (about.some((a) => a.kind === 'deadline' || a.kind === 'overdue')) return 'deadlines';
  if (about.some((a) => a.kind === 'drop')) return 'brief';
  return 'dashboard';
}

const alertKindSchema = z
  .enum(ALERT_KINDS)
  .describe('drop (stock fall), deadline (due soon), overdue, job-failed, other');

/** write-reversible: changes only our own DB state; never leaves the system. */
export function writeTools(deps: ToolDeps): ToolDefinition<any>[] {
  const addDeadline: ToolDefinition<{
    title: z.ZodString;
    dueAt: z.ZodString;
    account: z.ZodOptional<typeof accountSchema>;
    sourceMsgId: z.ZodOptional<z.ZodString>;
    note: z.ZodOptional<z.ZodString>;
  }> = {
    name: TOOL.ADD_DEADLINE,
    autonomy: 'write-reversible',
    description: [
      'Record a deadline: any dated obligation of the user — submission, payment, registration, quiz, exam, midterm, presentation.',
      'Use it when an email or the user states an explicit date. For in-class quizzes/exams, dueAt is the class start time.',
      'Do NOT use it for vague dates ("soon", "next term") or for events the user only attends without an obligation.',
      'In chat, if sources disagree on the date or time (e.g. 18:00 in one email, 20:00 in another), ask the user before calling it.',
      'Safe to repeat: an open deadline with the same title on the same day, or from the same email, is not added twice.',
      'Input: title, dueAt (ISO 8601 with offset), optional account, sourceMsgId (the email it came from) and note (e.g. "time uncertain: 18:00 vs 20:00").',
      'Returns { id, title, dueAt, created } — created is false when it was already recorded.',
    ].join('\n'),
    inputShape: {
      title: z
        .string()
        .min(1)
        .max(200)
        .describe(
          '"<Course or sender> — <what is due>", e.g. "Distributed Systems — final report"',
        ),
      dueAt: z
        .string()
        .datetime({ offset: true })
        .describe('Due time, ISO 8601 with offset, e.g. "2026-12-11T23:59:00+01:00"'),
      account: accountSchema.optional().describe('Mailbox the deadline came from, if any'),
      sourceMsgId: z
        .string()
        .optional()
        .describe('Email id it was extracted from; makes the call safe to repeat'),
      note: z
        .string()
        .max(200)
        .optional()
        .describe(
          'Short caveat shown with the deadline, e.g. "time uncertain: 18:00 vs 20:00" (scheduled runs, conflicting sources)',
        ),
    },
    handler: ({ title, dueAt, account, sourceMsgId, note }) =>
      attempt(async () => {
        const due = new Date(dueAt);
        const sameDay = (d: Date) =>
          d.toISOString().slice(0, 10) === due.toISOString().slice(0, 10);
        const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
        const existing =
          (sourceMsgId ? await deps.deadlines.findBySourceMsgId(sourceMsgId) : null) ??
          (await deps.deadlines.listOpen()).find(
            (d) => norm(d.title) === norm(title) && sameDay(d.dueAt),
          );
        if (existing) {
          return data({
            id: existing.id,
            title: existing.title,
            dueAt: existing.dueAt.toISOString(),
            created: false,
          });
        }
        const d = await deps.deadlines.create({
          title,
          dueAt: due,
          source: sourceMsgId ? 'EMAIL' : 'MANUAL',
          account: account ?? null,
          sourceMsgId: sourceMsgId ?? null,
          note: note ?? null,
        });
        return data({
          id: d.id,
          title: d.title,
          dueAt: d.dueAt.toISOString(),
          ...(d.note ? { note: d.note } : {}),
          created: true,
        });
      }),
  };

  const updateWatchlist: ToolDefinition<{
    op: z.ZodEnum<['add', 'remove']>;
    ticker: z.ZodString;
    dropAlertPct: z.ZodOptional<z.ZodNumber>;
  }> = {
    name: TOOL.UPDATE_WATCHLIST,
    autonomy: 'write-reversible',
    annotations: { idempotentHint: true },
    description: [
      'Add a ticker to the watchlist (optionally with its own drop threshold) or remove one.',
      'Use it only when the user asks to watch, stop watching or change the drop threshold for a stock.',
      'Do NOT use it to look up prices (get_quote).',
      'Input: op (add | remove), ticker, optional dropAlertPct for add.',
      'Returns a one-line confirmation of the watchlist change (it sends nothing).',
    ].join('\n'),
    inputShape: {
      op: z.enum(['add', 'remove']).describe('add (or update the threshold) / remove'),
      ticker: z.string().min(1).max(12).describe('Ticker symbol'),
      dropAlertPct: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe(
          'Drop threshold: a daily fall of this many % is flagged, e.g. 3 = at -3%; omit for the default',
        ),
    },
    handler: ({ op, ticker, dropAlertPct }) =>
      attempt(async () => {
        const t = ticker.toUpperCase();
        if (op === 'remove') {
          const on = (await deps.watchlist.list()).some((i) => i.ticker === t);
          if (!on) {
            return fail('not_found', `${t} is not on the watchlist`, {
              retryable: false,
              next: 'Tell the user it was not being watched; nothing to remove.',
            });
          }
          await deps.watchlist.remove(t);
          return ok(`Removed ${t} from the watchlist.`);
        }
        await deps.watchlist.add({ ticker: t, dropAlertPct: dropAlertPct ?? null });
        return ok(
          `Added ${t} to the watchlist${dropAlertPct !== undefined ? ` (drop threshold ${dropAlertPct}%)` : ' (default drop threshold)'}.`,
        );
      }),
  };

  const remember: ToolDefinition<{ key: z.ZodString; value: z.ZodString }> = {
    name: TOOL.REMEMBER,
    autonomy: 'write-reversible',
    annotations: { idempotentHint: true },
    description: [
      'Store a short, durable fact about the user for future runs (overwrites the key).',
      'Use it when the user states a lasting preference or fact ("keep briefs short", "my advisor is Prof. X").',
      'Do NOT use it for one-off requests or anything secret (passwords, tokens).',
      'Input: a lowercase slug key and the fact.',
      'Returns a confirmation. Remembered facts are given to every new run in <facts>.',
    ].join('\n'),
    inputShape: {
      key: z
        .string()
        .regex(/^[a-z0-9][a-z0-9_.-]{0,63}$/, 'lowercase slug')
        .describe('Lowercase slug, e.g. "brief.length" or "advisor"'),
      value: z.string().min(1).max(500).describe('The fact, one sentence'),
    },
    handler: ({ key, value }) =>
      attempt(async () => {
        await deps.settings.set(`${MEMORY_PREFIX}${key}`, value);
        return ok(`Remembered "${key}".`);
      }),
  };

  const recall: ToolDefinition<{ key: z.ZodOptional<z.ZodString> }> = {
    name: TOOL.RECALL,
    autonomy: 'write-reversible',
    // Classed write-reversible by the run profiles, but it never writes: annotate truthfully.
    annotations: { readOnlyHint: true, idempotentHint: true },
    description: [
      'Read remembered facts about the user.',
      'Use it when you need a preference that is not already in the <facts> block of this run.',
      'Do NOT use it to store anything (remember).',
      'Input: optional key; omit to list everything.',
      'Returns { facts: [{ key, value }] } (at most 50).',
    ].join('\n'),
    inputShape: { key: z.string().optional().describe('Key to read; omit to list all facts') },
    handler: ({ key }) =>
      attempt(async () => {
        if (key) {
          const s = await deps.settings.get(`${MEMORY_PREFIX}${key}`);
          if (!s) {
            return fail('not_found', `nothing remembered for "${key}"`, {
              retryable: false,
              next: 'Call recall without a key to see which keys exist, or ask the user.',
            });
          }
          return data({ facts: [{ key, value: String(s.value) }] });
        }
        const all = (await deps.settings.all()).filter((s) => s.key.startsWith(MEMORY_PREFIX));
        return data({
          facts: all.slice(0, 50).map((s) => ({
            key: s.key.slice(MEMORY_PREFIX.length),
            value: truncate(String(s.value), 200),
          })),
        });
      }),
  };

  const saveBrief: ToolDefinition<{ content: z.ZodString }> = {
    name: TOOL.SAVE_BRIEF,
    autonomy: 'write-reversible',
    annotations: { idempotentHint: true },
    description: [
      'Replace the stored brief shown in the app (only the latest brief is kept).',
      'Use it only when the user explicitly asks to save something as their brief in chat.',
      'Do NOT use it in scheduled brief runs — those return the brief as structured output.',
      'Input: the full brief in Markdown.',
      'Returns a confirmation with the save time.',
    ].join('\n'),
    inputShape: { content: z.string().min(1).max(20_000).describe('The full brief in Markdown') },
    handler: ({ content }) =>
      attempt(async () => {
        const b = await deps.briefs.save(content);
        return ok(`Brief saved at ${b.createdAt.toISOString()} (${content.length} chars).`);
      }),
  };

  const notifyUser: ToolDefinition<{
    title: z.ZodString;
    body: z.ZodString;
    about: z.ZodArray<z.ZodObject<{ kind: typeof alertKindSchema; subject: z.ZodString }>>;
  }> = {
    name: TOOL.NOTIFY_USER,
    autonomy: 'write-reversible',
    description: [
      'Notify the user about something urgent.',
      'Use it only for things that need attention today: a fall past the drop threshold, a deadline inside the warning window, an overdue deadline.',
      'Do NOT use it for routine information (put that in the brief) or in chat (just answer).',
      'At most one notification per item per day: items already notified today are skipped, and if all of them were, nothing is sent.',
      'Input: a short title, one or two sentences, and `about` — every item the message covers (kind + subject: the ticker, or the deadline id).',
      'Returns how many devices it reached ("sent to N device(s)" or "no devices subscribed"), or that it was already sent today. Report it to the user exactly that way.',
    ].join('\n'),
    inputShape: {
      title: z.string().min(1).max(80).describe('Notification title, e.g. "AVGO -4.1%"'),
      body: z.string().min(1).max(500).describe('One or two short sentences'),
      about: z
        .array(
          z.object({
            kind: alertKindSchema,
            subject: z
              .string()
              .min(1)
              .max(100)
              .describe('Ticker for drop, deadline id for deadline/overdue'),
          }),
        )
        .min(1)
        .max(20)
        .describe('Every item this notification covers, e.g. [{kind:"drop",subject:"AVGO"}]'),
    },
    handler: ({ title, body, about }) =>
      attempt(async () => {
        const today = localDate(new Date(), deps.timeZone);
        const keys = [...new Set(about.map((a) => alertKey(a.kind, a.subject)))];
        const already = new Set(await deps.alertsSent.sentOn(keys, today));
        const fresh = keys.filter((k) => !already.has(k));
        if (fresh.length === 0) {
          return ok(`Already notified today about ${keys.join(', ')}; nothing was sent this time.`);
        }
        const result = await deps.notifier.notify({ title, body, screen: screenFor(about) });
        const skipped = already.size
          ? ` Already notified earlier today: ${[...already].join(', ')}.`
          : '';
        // Only a delivered notification counts as sent today; otherwise a later run may try again.
        if (result.delivered === 0) {
          return ok(`Notification "${title}" was not delivered: ${describeDelivery(result)}.${skipped}`);
        }
        await deps.alertsSent.record(fresh, today);
        return ok(`Notification "${title}" ${describeDelivery(result)}.${skipped}`);
      }),
  };

  return [addDeadline, updateWatchlist, remember, recall, saveBrief, notifyUser];
}
