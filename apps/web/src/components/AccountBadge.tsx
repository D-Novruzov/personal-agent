import type { Account } from '../api/types';

const LABEL: Record<Account, string> = {
  PERSONAL: 'Personal',
  UNIVERSITY: 'University',
};

/** Colored pill showing which mailbox an item belongs to. */
export function AccountBadge({ account }: { account: Account }) {
  const color =
    account === 'PERSONAL'
      ? 'bg-personal/10 text-personal ring-personal/30'
      : 'bg-university/10 text-university ring-university/30';
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${color}`}
      aria-label={`${LABEL[account]} account`}
    >
      {LABEL[account]}
    </span>
  );
}
