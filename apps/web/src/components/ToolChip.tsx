import type { ToolActivity } from '../hooks/useChat';

const HUMAN: Record<string, string> = {
  search_email: 'searching email',
  search_market: 'checking markets',
  read_calendar: 'reading calendar',
};

/** Small chip showing a live agent tool call, e.g. "searching email…". */
export function ToolChip({ tool }: { tool: ToolActivity }) {
  const label = HUMAN[tool.name] ?? tool.name.replace(/_/g, ' ');
  const suffix = tool.status === 'start' ? '…' : tool.status === 'error' ? ' failed' : ' ✓';
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
      role="status"
    >
      {label}
      {suffix}
    </span>
  );
}
