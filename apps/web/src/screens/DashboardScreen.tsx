import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  FileText,
  LayoutGrid,
  Mail,
  MessageSquare,
  Moon,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AGENT_NAME, type Action, type Deadline, type EmailActionPayload, type WatchlistItem } from '../api/types';
import { useChat } from '../hooks/useChat';
import {
  useCreateAction,
  useDeadlines,
  useLatestBrief,
  usePendingActions,
  useSettings,
  useUpdateAction,
  useUpdateDeadline,
  useWatchlist,
} from '../hooks/queries';
import { useQueryClient } from '@tanstack/react-query';

type ViewMode = 'bento' | 'digest' | 'command';
type Mailbox = 'PERSONAL' | 'UNIVERSITY';

interface Palette {
  bg: string;
  surface: string;
  elevated: string;
  border: string;
  divider: string;
  text: string;
  secondary: string;
  muted: string;
  primaryButtonBg: string;
  primaryButtonText: string;
  shadow: string;
  personal: string;
  university: string;
}

interface DraftForm {
  account: Mailbox;
  to: string;
  cc: string;
  subject: string;
  body: string;
  replyThreadId?: string;
  actionId?: string;
  locked: boolean;
}

const ACCOUNT_META: Record<Mailbox, { label: string; accent: string }> = {
  PERSONAL: { label: 'Personal Gmail', accent: '#3B82F6' },
  UNIVERSITY: { label: 'University Gmail', accent: '#F59E0B' },
};

const NAV_ITEMS: { value: ViewMode; label: string; icon: typeof LayoutGrid }[] = [
  { value: 'bento', label: 'Executive Bento', icon: LayoutGrid },
  { value: 'digest', label: 'Morning Digest', icon: FileText },
  { value: 'command', label: 'Command Center', icon: MessageSquare },
];

function Panel({
  title,
  action,
  children,
  palette,
  className = '',
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  palette: Palette;
  className?: string;
}) {
  return (
    <section
      className={`min-w-0 rounded-xl border ${className}`}
      style={{
        backgroundColor: palette.surface,
        borderColor: palette.border,
        boxShadow: palette.shadow,
      }}
    >
      <div
        className="flex items-center justify-between border-b px-4 py-3"
        style={{ borderColor: palette.divider }}
      >
        <h2 className="text-sm font-semibold tracking-wide" style={{ color: palette.text }}>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function SectionToggle({
  open,
  onClick,
  label,
  palette,
}: {
  open: boolean;
  onClick: () => void;
  label: string;
  palette: Palette;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`}
      style={{ color: palette.muted }}
    >
      {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
    </button>
  );
}

function AccountPill({
  account,
  palette,
  gmail = false,
}: {
  account: Mailbox | null;
  palette: Palette;
  gmail?: boolean;
}) {
  if (!account) {
    return (
      <span className="inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-medium" style={{ color: palette.secondary, backgroundColor: palette.elevated, borderColor: palette.border }}>
        No account
      </span>
    );
  }
  const accent = account === 'PERSONAL' ? palette.personal : palette.university;
  const rgba = account === 'PERSONAL'
    ? { background: 'rgba(59, 130, 246, 0.12)', border: 'rgba(59, 130, 246, 0.28)' }
    : { background: 'rgba(245, 158, 11, 0.12)', border: 'rgba(245, 158, 11, 0.28)' };
  return (
    <span
      className="inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-medium"
      style={{ color: accent, backgroundColor: rgba.background, borderColor: rgba.border }}
    >
      {gmail ? `${ACCOUNT_META[account].label.toUpperCase()}` : account === 'UNIVERSITY' ? 'Uni' : 'Personal'}
    </span>
  );
}

function ErrorMessage({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="px-4 py-3 text-xs leading-5" style={{ color: '#EF4444' }}>
      {error instanceof Error ? error.message : 'The API request failed.'}
    </p>
  );
}

function LoadingMessage({ palette }: { palette: Palette }) {
  return <p className="px-4 py-4 text-xs" style={{ color: palette.muted }}>Loading live data…</p>;
}

function relativeDue(dueAt: string): string {
  const days = Math.round((new Date(dueAt).getTime() - Date.now()) / 86_400_000);
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

function urgencyColor(dueAt: string): string {
  const hours = (new Date(dueAt).getTime() - Date.now()) / 3_600_000;
  if (hours <= 24) return '#EF4444';
  if (hours <= 72) return '#F59E0B';
  return '#6B7280';
}

function DeadlineRows({
  deadlines,
  palette,
  onToggle,
  isUpdating,
}: {
  deadlines: Deadline[];
  palette: Palette;
  onToggle: (deadline: Deadline) => void;
  isUpdating: boolean;
}) {
  if (!deadlines.length) {
    return <p className="px-4 py-4 text-xs" style={{ color: palette.muted }}>No deadlines returned by the API.</p>;
  }
  return (
    <div>
      {deadlines.map((deadline, index) => {
        const done = deadline.status === 'DONE';
        return (
          <div
            key={deadline.id}
            className="flex items-start gap-3 px-4 py-3"
            style={{ borderBottom: index === deadlines.length - 1 ? undefined : `1px solid ${palette.divider}` }}
          >
            <button
              type="button"
              onClick={() => onToggle(deadline)}
              disabled={isUpdating}
              aria-label={`${done ? 'Reopen' : 'Complete'} ${deadline.title}`}
              className="mt-0.5 shrink-0 disabled:opacity-50"
            >
              {done ? <CheckCircle2 size={17} color="#10B981" /> : <Circle size={17} color={palette.muted} />}
            </button>
            <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: urgencyColor(deadline.dueAt) }} />
            <div className="min-w-0 flex-1">
              <p
                className={`text-sm leading-5 ${done ? 'line-through' : ''}`}
                style={{ color: done ? palette.muted : palette.text }}
              >
                {deadline.title}
              </p>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <AccountPill account={deadline.account} palette={palette} />
                <span className="font-mono text-[10px] tabular-nums" style={{ color: palette.muted }}>
                  {relativeDue(deadline.dueAt)}
                </span>
              </div>
              <p className="mt-1 text-[10px]" style={{ color: palette.muted }}>
                {new Date(deadline.dueAt).toLocaleString()}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function WatchlistRows({
  watchlist,
  defaultAlert,
  defaultAlertLoading,
  defaultAlertError,
  palette,
}: {
  watchlist: WatchlistItem[];
  defaultAlert?: number;
  defaultAlertLoading: boolean;
  defaultAlertError: unknown;
  palette: Palette;
}) {
  if (!watchlist.length) {
    return <p className="px-4 py-4 text-xs" style={{ color: palette.muted }}>Your API watchlist is empty.</p>;
  }
  return (
    <div>
      {watchlist.map((item, index) => {
        const alert = item.dropAlertPct ?? defaultAlert;
        return (
          <div
            key={item.ticker}
            className="flex items-center justify-between gap-3 px-4 py-3"
            style={{ borderBottom: index === watchlist.length - 1 ? undefined : `1px solid ${palette.divider}` }}
          >
            <span className="font-mono text-xs font-semibold tabular-nums" style={{ color: palette.text }}>
              {item.ticker}
            </span>
            <span className="text-right text-[10px]" style={{ color: palette.secondary }}>
              {item.dropAlertPct !== undefined
                ? `Alert at ${item.dropAlertPct}% drop`
                : defaultAlertError
                  ? 'Default alert unavailable'
                  : defaultAlertLoading
                    ? 'Loading alert setting…'
                    : alert === undefined
                      ? 'No drop threshold configured'
                      : `Alert at ${alert}% drop`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function BriefContent({
  content,
  createdAt,
  isLoading,
  error,
  palette,
}: {
  content?: string;
  createdAt?: string;
  isLoading: boolean;
  error: unknown;
  palette: Palette;
}) {
  if (isLoading) return <LoadingMessage palette={palette} />;
  if (error) return <ErrorMessage error={error} />;
  if (!content) {
    return (
      <div className="px-4 py-4">
        <p className="text-xs" style={{ color: palette.muted }}>There is no saved brief from the API yet.</p>
        <Link to="/brief" className="mt-2 inline-flex items-center gap-1 text-xs font-medium" style={{ color: palette.personal }}>
          Open Brief <ArrowUpRight size={13} />
        </Link>
      </div>
    );
  }
  return (
    <div className="px-4 py-4">
      {createdAt && (
        <p className="mb-3 font-mono text-[10px] tabular-nums" style={{ color: palette.muted }}>
          Generated {new Date(createdAt).toLocaleString()}
        </p>
      )}
      <article className="prose-brief text-sm" style={{ color: palette.secondary }}>
        <Markdown remarkPlugins={[remarkGfm]}>{content}</Markdown>
      </article>
    </div>
  );
}

function PendingDraftRows({
  actions,
  palette,
  onEdit,
  isLoading,
  error,
}: {
  actions?: Action[];
  palette: Palette;
  onEdit: (action: Action) => void;
  isLoading: boolean;
  error: unknown;
}) {
  if (isLoading) return <LoadingMessage palette={palette} />;
  if (error) return <ErrorMessage error={error} />;
  if (!actions?.length) {
    return <p className="px-4 py-4 text-xs" style={{ color: palette.muted }}>No pending email drafts returned by the API.</p>;
  }
  return (
    <div>
      {actions.map((action, index) => (
        <article
          key={action.id}
          className="px-4 py-3.5"
          style={{ borderBottom: index === actions.length - 1 ? undefined : `1px solid ${palette.divider}` }}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <AccountPill account={action.account} palette={palette} gmail />
            <span className="font-mono text-[10px] tabular-nums" style={{ color: palette.muted }}>
              {new Date(action.createdAt).toLocaleString()}
            </span>
          </div>
          <p className="text-sm font-semibold" style={{ color: palette.text }}>{action.payload.subject}</p>
          <p className="mt-1 break-words text-xs" style={{ color: palette.secondary }}>
            To: {action.payload.to.join(', ')}
          </p>
          <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-xs leading-5" style={{ color: palette.secondary }}>
            {action.payload.body}
          </p>
          <button
            type="button"
            onClick={() => onEdit(action)}
            className="mt-3 rounded-lg border px-3 py-1.5 text-xs font-medium"
            style={{ color: palette.text, backgroundColor: palette.elevated, borderColor: palette.border }}
          >
            Edit pending draft
          </button>
        </article>
      ))}
    </div>
  );
}

function DashboardScreen() {
  const [darkMode, setDarkMode] = useState(true);
  const [activeView, setActiveView] = useState<ViewMode>('bento');
  const [draftFilter, setDraftFilter] = useState<'all' | Mailbox>('all');
  const [draft, setDraft] = useState<DraftForm | null>(null);
  const [toast, setToast] = useState('');
  const [formError, setFormError] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [chatText, setChatText] = useState('');

  const briefQuery = useLatestBrief();
  const deadlinesQuery = useDeadlines();
  const watchlistQuery = useWatchlist();
  const actionsQuery = usePendingActions();
  const settingsQuery = useSettings();
  const createAction = useCreateAction();
  const updateAction = useUpdateAction();
  const updateDeadline = useUpdateDeadline();
  const queryClient = useQueryClient();
  const chat = useChat();
  const wasStreaming = useRef(false);

  useEffect(() => {
    if (wasStreaming.current && !chat.streaming) {
      void queryClient.invalidateQueries({ queryKey: ['actions', 'PENDING'] });
      void queryClient.invalidateQueries({ queryKey: ['deadlines'] });
      void queryClient.invalidateQueries({ queryKey: ['watchlist'] });
      void queryClient.invalidateQueries({ queryKey: ['brief'] });
    }
    wasStreaming.current = chat.streaming;
  }, [chat.streaming, queryClient]);

  const palette = useMemo<Palette>(
    () =>
      darkMode
        ? {
            bg: '#090B0E',
            surface: '#11141A',
            elevated: '#181C24',
            border: '#1F242E',
            divider: '#171B22',
            text: '#F3F4F6',
            secondary: '#9CA3AF',
            muted: '#6B7280',
            primaryButtonBg: '#F3F4F6',
            primaryButtonText: '#090B0E',
            shadow: 'none',
            personal: '#3B82F6',
            university: '#F59E0B',
          }
        : {
            bg: '#F8FAFC',
            surface: '#FFFFFF',
            elevated: '#F1F5F9',
            border: '#E2E8F0',
            divider: '#F1F5F9',
            text: '#0F172A',
            secondary: '#475569',
            muted: '#94A3B8',
            primaryButtonBg: '#0F172A',
            primaryButtonText: '#FFFFFF',
            shadow: '0 1px 2px rgba(0,0,0,0.04)',
            personal: '#2563EB',
            university: '#D97706',
          },
    [darkMode],
  );

  const deadlines = deadlinesQuery.data?.filter((item) => item.status !== 'DISMISSED') ?? [];
  const watchlist = watchlistQuery.data ?? [];
  const pendingActions = actionsQuery.data ?? [];
  const filteredActions = pendingActions.filter(
    (action) => draftFilter === 'all' || action.account === draftFilter,
  );
  const deadlinesDueSoon = deadlines.filter(
    (item) => item.status === 'UPCOMING' && new Date(item.dueAt).getTime() <= Date.now() + 86_400_000,
  ).length;
  const briefError = briefQuery.error instanceof Error && briefQuery.error.message.includes('404')
    ? null
    : briefQuery.error;

  const openCompose = (action?: Action) => {
    setFormError('');
    setDraft(
      action
        ? {
            account: action.account,
            to: action.payload.to.join(', '),
            cc: action.payload.cc?.join(', ') ?? '',
            subject: action.payload.subject,
            body: action.payload.body,
            replyThreadId: action.payload.replyThreadId,
            actionId: action.id,
            locked: true,
          }
        : { account: 'PERSONAL', to: '', cc: '', subject: '', body: '', locked: false },
    );
  };

  const submitDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    setFormError('');
    const payload: EmailActionPayload = {
      to: draft.to.split(',').map((recipient) => recipient.trim()).filter(Boolean),
      ...(draft.cc.trim()
        ? { cc: draft.cc.split(',').map((recipient) => recipient.trim()).filter(Boolean) }
        : {}),
      subject: draft.subject,
      body: draft.body,
      ...(draft.replyThreadId ? { replyThreadId: draft.replyThreadId } : {}),
    };
    try {
      if (draft.actionId) {
        await updateAction.mutateAsync({ id: draft.actionId, payload });
      } else {
        await createAction.mutateAsync({ account: draft.account, payload });
      }
      setDraft(null);
      setToast(draft.actionId ? 'Pending draft updated.' : 'Draft saved to Approvals. Nothing was sent.');
      window.setTimeout(() => setToast(''), 5000);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save this draft.');
    }
  };

  const toggleDeadline = (deadline: Deadline) => {
    updateDeadline.mutate({
      id: deadline.id,
      status: deadline.status === 'DONE' ? 'UPCOMING' : 'DONE',
    });
  };

  const toggleSection = (section: string) => {
    setCollapsed((state) => ({ ...state, [section]: !state[section] }));
  };

  const sendChat = (message = chatText) => {
    if (!message.trim() || chat.streaming) return;
    void chat.send(message, false);
    setChatText('');
  };

  const loadingDeadlines = deadlinesQuery.isLoading;
  const loadingWatchlist = watchlistQuery.isLoading;
  const loadingActions = actionsQuery.isLoading;
  const runFormPending = createAction.isPending || updateAction.isPending;
  const todayLabel = new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date());
  const greetingDate = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  const briefPanel = (
    <BriefContent
      content={briefQuery.data?.content}
      createdAt={briefQuery.data?.createdAt}
      isLoading={briefQuery.isLoading}
      error={briefError}
      palette={palette}
    />
  );
  const deadlinePanel = (
    <>
      {loadingDeadlines ? <LoadingMessage palette={palette} /> : deadlinesQuery.error ? (
        <ErrorMessage error={deadlinesQuery.error} />
      ) : (
        <DeadlineRows
          deadlines={deadlines}
          palette={palette}
          onToggle={toggleDeadline}
          isUpdating={updateDeadline.isPending}
        />
      )}
      <ErrorMessage error={updateDeadline.error} />
      <div className="border-t px-4 py-3" style={{ borderColor: palette.divider }}>
        <Link to="/deadlines" className="text-xs font-medium" style={{ color: palette.personal }}>
          Manage deadlines <ArrowUpRight size={13} className="inline" />
        </Link>
      </div>
    </>
  );
  const watchlistPanel = (
    <>
      {loadingWatchlist ? <LoadingMessage palette={palette} /> : watchlistQuery.error ? (
        <ErrorMessage error={watchlistQuery.error} />
      ) : (
        <WatchlistRows
          watchlist={watchlist}
          defaultAlert={settingsQuery.data?.alertDropPctDefault}
          defaultAlertLoading={settingsQuery.isLoading}
          defaultAlertError={settingsQuery.error}
          palette={palette}
        />
      )}
      <p className="border-t px-4 py-2 text-[10px] leading-4" style={{ color: palette.muted, borderColor: palette.divider }}>
        Quotes are not available from the watchlist API. Ask {AGENT_NAME} for a live market check.
      </p>
    </>
  );
  const actionsPanel = (
    <>
      <div className="flex gap-1 px-4 pt-3">
        {(['all', 'PERSONAL', 'UNIVERSITY'] as const).map((filter) => (
          <button
            type="button"
            key={filter}
            onClick={() => setDraftFilter(filter)}
            className="rounded-full px-2.5 py-1 text-[10px] font-medium"
            style={{
              color: draftFilter === filter
                ? filter === 'PERSONAL' ? palette.personal : filter === 'UNIVERSITY' ? palette.university : palette.text
                : palette.muted,
              backgroundColor: draftFilter === filter ? palette.elevated : 'transparent',
            }}
            aria-pressed={draftFilter === filter}
          >
            {filter === 'all' ? 'All' : filter === 'PERSONAL' ? 'Personal' : 'University'}
          </button>
        ))}
      </div>
      <PendingDraftRows
        actions={filteredActions}
        palette={palette}
        onEdit={openCompose}
        isLoading={loadingActions}
        error={actionsQuery.error}
      />
      <div className="border-t px-4 py-3" style={{ borderColor: palette.divider }}>
        <Link to="/approvals" className="text-xs font-medium" style={{ color: palette.personal }}>
          Review approvals <ArrowUpRight size={13} className="inline" />
        </Link>
      </div>
    </>
  );

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundColor: palette.bg,
        color: palette.text,
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      <header
        className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b px-4"
        style={{ backgroundColor: palette.surface, borderColor: palette.border }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#10B981] opacity-40" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#10B981]" />
          </span>
          <span className="truncate text-sm font-semibold tracking-wide" style={{ color: palette.text }}>
            {AGENT_NAME} <span style={{ color: palette.muted }}>//</span> Daily Brief
          </span>
          <span className="hidden rounded-full border px-2 py-1 font-mono text-[10px] tabular-nums sm:inline-flex" style={{ color: palette.secondary, borderColor: palette.border }}>
            {todayLabel}
          </span>
        </div>
        <nav className="hidden items-center rounded-lg border p-1 md:flex" style={{ backgroundColor: palette.bg, borderColor: palette.border }} aria-label="Dashboard views">
          {NAV_ITEMS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => setActiveView(value)}
              className="inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium"
              style={{
                color: activeView === value ? palette.text : palette.muted,
                backgroundColor: activeView === value ? palette.elevated : 'transparent',
              }}
              aria-pressed={activeView === value}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => openCompose()}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold"
            style={{ backgroundColor: palette.primaryButtonBg, color: palette.primaryButtonText }}
          >
            <Plus size={14} /> <span className="hidden sm:inline">Compose Email</span><span className="sm:hidden">Compose</span>
          </button>
          <button
            type="button"
            onClick={() => setDarkMode((value) => !value)}
            className="rounded-lg border p-2"
            style={{ color: palette.secondary, backgroundColor: palette.elevated, borderColor: palette.border }}
            aria-label={`Switch to ${darkMode ? 'light' : 'dark'} mode`}
          >
            {darkMode ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>

      <div className="border-b px-3 py-2 md:hidden" style={{ backgroundColor: palette.surface, borderColor: palette.border }}>
        <nav className="grid grid-cols-3 gap-1" aria-label="Dashboard views">
          {NAV_ITEMS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => setActiveView(value)}
              className="flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[10px] font-medium"
              style={{ backgroundColor: activeView === value ? palette.elevated : 'transparent', color: activeView === value ? palette.text : palette.muted }}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </nav>
      </div>

      {activeView === 'bento' && (
        <main className="mx-auto grid max-w-7xl grid-cols-1 gap-5 p-4 lg:grid-cols-12 lg:p-6">
          <Panel title="Your API Watchlist" palette={palette} className="lg:col-span-12">
            {watchlistPanel}
          </Panel>
          <Panel
            title="Deadlines"
            palette={palette}
            className="lg:col-span-4"
            action={<Link to="/deadlines" className="text-[11px]" style={{ color: palette.secondary }}>Manage <ArrowUpRight size={12} className="inline" /></Link>}
          >
            {deadlinePanel}
          </Panel>
          <Panel
            title="Latest Saved Brief"
            palette={palette}
            className="lg:col-span-4"
            action={<Link to="/brief" className="text-[11px]" style={{ color: palette.secondary }}>Open <ArrowUpRight size={12} className="inline" /></Link>}
          >
            {briefPanel}
          </Panel>
          <Panel
            title="Pending Gmail Drafts"
            palette={palette}
            className="lg:col-span-4"
            action={<Link to="/approvals" className="text-[11px]" style={{ color: palette.secondary }}>Approvals <ArrowUpRight size={12} className="inline" /></Link>}
          >
            {actionsPanel}
          </Panel>
        </main>
      )}

      {activeView === 'digest' && (
        <main className="mx-auto max-w-2xl px-5 py-8">
          <div className="mb-7">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: palette.muted }}>{greetingDate}</p>
            <h1 className="text-3xl font-semibold tracking-tight" style={{ color: palette.text }}>Daily briefing</h1>
            <p className="mt-2 text-sm" style={{ color: palette.secondary }}>Live data from your agent service.</p>
            <div className="mt-6 grid grid-cols-3 overflow-hidden rounded-xl border" style={{ borderColor: palette.border, backgroundColor: palette.surface, boxShadow: palette.shadow }}>
              {[
                {
                  label: 'Due in 24 hours',
                  value: deadlinesQuery.isLoading ? '…' : deadlinesQuery.error ? '—' : String(deadlinesDueSoon),
                  icon: Clock,
                },
                {
                  label: 'Watchlist symbols',
                  value: watchlistQuery.isLoading ? '…' : watchlistQuery.error ? '—' : String(watchlist.length),
                  icon: LayoutGrid,
                },
                {
                  label: 'Pending drafts',
                  value: actionsQuery.isLoading ? '…' : actionsQuery.error ? '—' : String(pendingActions.length),
                  icon: Mail,
                },
              ].map(({ label, value, icon: Icon }, index) => (
                <div key={label} className="px-3 py-3 sm:px-4" style={{ borderRight: index < 2 ? `1px solid ${palette.divider}` : undefined }}>
                  <Icon size={14} style={{ color: palette.muted }} />
                  <p className="mt-2 font-mono text-xs font-semibold tabular-nums" style={{ color: palette.text }}>{value}</p>
                  <p className="mt-1 text-[10px]" style={{ color: palette.muted }}>{label}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-3">
            <Panel title="01 // Priority Deadlines" palette={palette} action={<SectionToggle open={!collapsed.deadlines} onClick={() => toggleSection('deadlines')} label="deadlines" palette={palette} />}>
              {!collapsed.deadlines && deadlinePanel}
            </Panel>
            <Panel title="02 // Watchlist" palette={palette} action={<SectionToggle open={!collapsed.watchlist} onClick={() => toggleSection('watchlist')} label="watchlist" palette={palette} />}>
              {!collapsed.watchlist && watchlistPanel}
            </Panel>
            <Panel title="03 // Latest Saved Brief" palette={palette} action={<SectionToggle open={!collapsed.brief} onClick={() => toggleSection('brief')} label="brief" palette={palette} />}>
              {!collapsed.brief && briefPanel}
            </Panel>
            <Panel title="04 // Pending Email Drafts" palette={palette} action={<SectionToggle open={!collapsed.drafts} onClick={() => toggleSection('drafts')} label="drafts" palette={palette} />}>
              {!collapsed.drafts && actionsPanel}
            </Panel>
          </div>
        </main>
      )}

      {activeView === 'command' && (
        <main className="grid h-[calc(100vh-112px)] min-h-[520px] grid-cols-1 lg:h-[calc(100vh-56px)] lg:grid-cols-12">
          <section className="flex min-h-0 flex-col border-b lg:col-span-4 lg:border-b-0 lg:border-r" style={{ borderColor: palette.border, backgroundColor: palette.surface }}>
            <div className="border-b px-5 py-4" style={{ borderColor: palette.border }}>
              <div className="flex items-center gap-2"><Sparkles size={16} color="#10B981" /><h1 className="text-sm font-semibold" style={{ color: palette.text }}>{AGENT_NAME}</h1></div>
              <p className="mt-1 text-xs" style={{ color: palette.muted }}>Your personal agent: responses and summaries come from {AGENT_NAME}.</p>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
              {!chat.messages.length && !chat.streaming && (
                <p className="mt-10 text-center text-xs" style={{ color: palette.muted }}>
                  Ask {AGENT_NAME} about your email, markets, or deadlines.
                </p>
              )}
              {chat.messages.map((message) => (
                <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className="max-w-[90%] whitespace-pre-wrap rounded-xl border px-3.5 py-3 text-xs leading-5"
                    style={{
                      backgroundColor: message.role === 'user' ? palette.elevated : palette.bg,
                      color: message.role === 'user' ? palette.text : palette.secondary,
                      borderColor: palette.border,
                    }}
                  >
                    {message.text || '…'}
                  </div>
                </div>
              ))}
              {chat.tools.map((tool) => (
                <p key={`${tool.name}-${tool.status}`} className="text-[10px]" style={{ color: palette.muted }}>
                  {tool.name} · {tool.status}
                </p>
              ))}
            </div>
            <div className="border-t p-3" style={{ borderColor: palette.border }}>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {['Summarize urgent emails', 'Check NVDA setup', 'Draft reply to professor'].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={chat.streaming}
                    onClick={() => sendChat(prompt)}
                    className="rounded-full border px-2.5 py-1 text-[10px] disabled:opacity-50"
                    style={{ color: palette.secondary, backgroundColor: palette.elevated, borderColor: palette.border }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <form
                className="flex items-center gap-2 rounded-lg border p-1.5"
                style={{ backgroundColor: palette.elevated, borderColor: palette.border }}
                onSubmit={(event) => { event.preventDefault(); sendChat(); }}
              >
                <input
                  value={chatText}
                  onChange={(event) => setChatText(event.target.value)}
                  placeholder={`Message ${AGENT_NAME}…`}
                  className="min-w-0 flex-1 bg-transparent px-2 py-1 text-xs outline-none"
                  style={{ color: palette.text }}
                  aria-label={`Message ${AGENT_NAME}`}
                />
                <button type="submit" disabled={chat.streaming || !chatText.trim()} className="rounded-md p-2 disabled:opacity-50" style={{ color: palette.primaryButtonText, backgroundColor: palette.primaryButtonBg }} aria-label="Send message">
                  <Send size={14} />
                </button>
              </form>
            </div>
          </section>
          <section className="min-h-0 overflow-y-auto p-4 lg:col-span-8 lg:p-6" style={{ backgroundColor: palette.bg }}>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: palette.muted }}>Live Briefing Canvas</p>
                <h2 className="mt-1 text-lg font-semibold" style={{ color: palette.text }}>Connected account data</h2>
              </div>
              <span className="rounded-full border px-2.5 py-1 text-[10px]" style={{ color: palette.secondary, borderColor: palette.border }}>
                API-backed
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <Panel title="Deadlines" palette={palette}>{deadlinePanel}</Panel>
              <Panel title="Watchlist" palette={palette}>{watchlistPanel}</Panel>
              <Panel title="Latest Saved Brief" palette={palette}>{briefPanel}</Panel>
              <Panel title="Pending Gmail Drafts" palette={palette}>{actionsPanel}</Panel>
            </div>
          </section>
        </main>
      )}

      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="draft-title"
            className="w-full max-w-lg overflow-hidden rounded-xl border"
            style={{ backgroundColor: palette.surface, borderColor: palette.border, boxShadow: palette.shadow }}
          >
            <div className="flex items-start justify-between border-b px-5 py-4" style={{ borderColor: palette.divider }}>
              <div>
                <div className="flex items-center gap-2" style={{ color: ACCOUNT_META[draft.account].accent }}>
                  <ShieldCheck size={17} />
                  <p className="text-[11px] font-semibold uppercase tracking-wide">Selected Gmail Account</p>
                </div>
                <h2 id="draft-title" className="mt-2 text-base font-semibold" style={{ color: palette.text }}>
                  {draft.actionId ? 'Edit pending draft' : 'Compose a draft'}
                </h2>
              </div>
              <button type="button" onClick={() => setDraft(null)} className="rounded-lg p-1.5" style={{ color: palette.muted, backgroundColor: palette.elevated }} aria-label="Close compose modal">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={submitDraft}>
              <div className="space-y-3 px-5 py-4">
                <div className="flex items-center justify-between rounded-lg border px-3 py-2.5" style={{ backgroundColor: palette.elevated, borderColor: palette.border }}>
                  <div>
                    <p className="text-[10px]" style={{ color: palette.muted }}>Sending account</p>
                    <p className="mt-0.5 text-xs font-medium" style={{ color: ACCOUNT_META[draft.account].accent }}>
                      {ACCOUNT_META[draft.account].label}
                    </p>
                  </div>
                  {draft.locked ? (
                    <span className="rounded-full border px-2 py-1 text-[10px]" style={{ color: ACCOUNT_META[draft.account].accent, borderColor: ACCOUNT_META[draft.account].accent }}>Locked to draft</span>
                  ) : (
                    <div className="flex rounded-lg border p-0.5" style={{ borderColor: palette.border }}>
                      {(['PERSONAL', 'UNIVERSITY'] as const).map((account) => (
                        <button key={account} type="button" onClick={() => setDraft((current) => current ? { ...current, account } : current)} className="rounded-md px-2 py-1 text-[10px] font-medium" style={{ color: draft.account === account ? ACCOUNT_META[account].accent : palette.muted, backgroundColor: draft.account === account ? palette.surface : 'transparent' }}>
                          {account === 'PERSONAL' ? 'Personal' : 'University'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <label className="block text-xs font-medium" style={{ color: palette.secondary }}>
                  To (comma-separated)
                  <input required value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} placeholder="name@example.com" className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm outline-none" style={{ color: palette.text, backgroundColor: palette.elevated, borderColor: palette.border }} />
                </label>
                <label className="block text-xs font-medium" style={{ color: palette.secondary }}>
                  Cc (optional)
                  <input value={draft.cc} onChange={(event) => setDraft({ ...draft, cc: event.target.value })} placeholder="name@example.com" className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm outline-none" style={{ color: palette.text, backgroundColor: palette.elevated, borderColor: palette.border }} />
                </label>
                <label className="block text-xs font-medium" style={{ color: palette.secondary }}>
                  Subject
                  <input required value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm outline-none" style={{ color: palette.text, backgroundColor: palette.elevated, borderColor: palette.border }} />
                </label>
                <label className="block text-xs font-medium" style={{ color: palette.secondary }}>
                  Message body
                  <textarea required rows={7} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} className="mt-1.5 w-full resize-y rounded-lg border px-3 py-2.5 text-sm leading-5 outline-none" style={{ color: palette.text, backgroundColor: palette.elevated, borderColor: palette.border }} />
                </label>
                <p className="text-[11px] leading-4" style={{ color: palette.muted }}>
                  Saving creates or updates a pending action. Nothing is sent until you review and approve it in Approvals.
                </p>
                {formError && <p role="alert" className="text-xs" style={{ color: '#EF4444' }}>{formError}</p>}
              </div>
              <div className="flex justify-end gap-2 border-t px-5 py-3" style={{ borderColor: palette.divider }}>
                <button type="button" onClick={() => setDraft(null)} className="rounded-lg border px-3.5 py-2 text-xs font-medium" style={{ color: palette.secondary, backgroundColor: palette.elevated, borderColor: palette.border }}>
                  Cancel
                </button>
                <button type="submit" disabled={runFormPending} className="rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-60" style={{ color: '#090B0E', backgroundColor: ACCOUNT_META[draft.account].accent }}>
                  {runFormPending ? 'Saving…' : `${draft.actionId ? 'Update' : 'Save'} draft via ${draft.account === 'PERSONAL' ? 'Personal' : 'University'} Gmail`}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-[60] flex max-w-sm items-center gap-3 rounded-xl border px-4 py-3 text-xs" style={{ backgroundColor: palette.surface, color: palette.text, borderColor: palette.border, boxShadow: palette.shadow }} role="status">
          <CheckCircle2 size={16} color="#10B981" />
          <span>{toast}</span>
          <Link to="/approvals" onClick={() => setToast('')} className="whitespace-nowrap font-semibold" style={{ color: palette.personal }}>View Approvals</Link>
        </div>
      )}
    </div>
  );
}

export { DashboardScreen };
