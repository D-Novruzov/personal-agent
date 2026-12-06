import { z } from 'zod';
import { accountSchema } from '@agent/contracts';
import { truncate } from '../text';
import type { ToolDefinition } from '../tool-registry';
import type { ToolDeps } from './deps';

const MEMORY_PREFIX = 'memory:';

/** write-reversible: changes only our own DB state; never leaves the system. */
export function writeTools(deps: ToolDeps): ToolDefinition<any>[] {
  const addDeadline: ToolDefinition<{
    title: z.ZodString;
    dueAt: z.ZodString;
    account: z.ZodOptional<typeof accountSchema>;
    sourceMsgId: z.ZodOptional<z.ZodString>;
  }> = {
    name: 'add_deadline',
    description:
      'Record a deadline (ISO 8601 dueAt). Pass sourceMsgId when extracted from an email; duplicates for the same email are ignored.',
    autonomy: 'write-reversible',
    inputShape: {
      title: z.string().min(1).max(200),
      dueAt: z.string().datetime({ offset: true }),
      account: accountSchema.optional(),
      sourceMsgId: z.string().optional(),
    },
    handler: async ({ title, dueAt, account, sourceMsgId }) => {
      if (sourceMsgId) {
        const existing = await deps.deadlines.findBySourceMsgId(sourceMsgId);
        if (existing) return `Already tracked: ${existing.id} "${existing.title}"`;
      }
      const d = await deps.deadlines.create({
        title,
        dueAt: new Date(dueAt),
        source: sourceMsgId ? 'EMAIL' : 'MANUAL',
        account: account ?? null,
        sourceMsgId: sourceMsgId ?? null,
      });
      return `Deadline added: ${d.id} "${d.title}" due ${d.dueAt.toISOString()}`;
    },
  };

  const updateWatchlist: ToolDefinition<{
    op: z.ZodEnum<['add', 'remove']>;
    ticker: z.ZodString;
    dropAlertPct: z.ZodOptional<z.ZodNumber>;
  }> = {
    name: 'update_watchlist',
    description: 'Add (optionally with a per-ticker drop alert %) or remove a watchlist ticker.',
    autonomy: 'write-reversible',
    inputShape: {
      op: z.enum(['add', 'remove']),
      ticker: z.string().min(1).max(12),
      dropAlertPct: z.number().min(0).max(100).optional(),
    },
    handler: async ({ op, ticker, dropAlertPct }) => {
      const t = ticker.toUpperCase();
      if (op === 'remove') {
        await deps.watchlist.remove(t);
        return `Removed ${t} from the watchlist.`;
      }
      await deps.watchlist.add({ ticker: t, dropAlertPct: dropAlertPct ?? null });
      return `Watching ${t}${dropAlertPct !== undefined ? ` (alert at -${dropAlertPct}%)` : ''}.`;
    },
  };

  const remember: ToolDefinition<{ key: z.ZodString; value: z.ZodString }> = {
    name: 'remember',
    description:
      'Store a short fact about the user for later runs (key → value). Overwrites the key.',
    autonomy: 'write-reversible',
    inputShape: {
      key: z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,63}$/, 'lowercase slug'),
      value: z.string().min(1).max(1000),
    },
    handler: async ({ key, value }) => {
      await deps.settings.set(`${MEMORY_PREFIX}${key}`, value);
      return `Remembered "${key}".`;
    },
  };

  const recall: ToolDefinition<{ key: z.ZodOptional<z.ZodString> }> = {
    name: 'recall',
    description:
      'Read a remembered fact by key, or list all remembered keys and values when no key is given.',
    autonomy: 'write-reversible',
    inputShape: { key: z.string().optional() },
    handler: async ({ key }) => {
      if (key) {
        const s = await deps.settings.get(`${MEMORY_PREFIX}${key}`);
        return s ? String(s.value) : `Nothing remembered for "${key}".`;
      }
      const all = (await deps.settings.all()).filter((s) => s.key.startsWith(MEMORY_PREFIX));
      if (all.length === 0) return 'No memories yet.';
      return all
        .slice(0, 50)
        .map((s) => `${s.key.slice(MEMORY_PREFIX.length)}: ${truncate(String(s.value), 200)}`)
        .join('\n');
    },
  };

  const saveBrief: ToolDefinition<{ content: z.ZodString }> = {
    name: 'save_brief',
    description:
      'Save the finished brief (Markdown). Replaces the previous brief — only the latest is kept.',
    autonomy: 'write-reversible',
    inputShape: { content: z.string().min(1).max(20_000) },
    handler: async ({ content }) => {
      const b = await deps.briefs.save(content);
      return `Brief saved at ${b.createdAt.toISOString()} (${content.length} chars).`;
    },
  };

  const notifyUser: ToolDefinition<{ title: z.ZodString; body: z.ZodString }> = {
    name: 'notify_user',
    description:
      'Send the user a short push notification. Use sparingly: alerts and things needing action.',
    autonomy: 'write-reversible',
    inputShape: { title: z.string().min(1).max(80), body: z.string().min(1).max(500) },
    handler: async ({ title, body }) => {
      await deps.notifier.notify(title, body);
      return 'Notification sent.';
    },
  };

  return [addDeadline, updateWatchlist, remember, recall, saveBrief, notifyUser];
}
