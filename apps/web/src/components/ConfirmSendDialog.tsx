import { useEffect } from 'react';
import { useApproveAction } from '../hooks/queries';
import { AccountBadge } from './AccountBadge';
import type { Account, Action } from '../api/types';

const ACCOUNT_LABEL: Record<Account, string> = {
  PERSONAL: 'Personal',
  UNIVERSITY: 'University',
};

/**
 * Confirmation before an email is approved for sending. Used by the Approvals
 * screen and the Dashboard, so approval is always the same two taps: Approve,
 * then "Confirm & send" here. It MUST show the sending account and the
 * recipients (defence against sending from the wrong mailbox). Tap only — never voice.
 *
 * Phones: a bottom sheet above the home indicator. Larger screens: a centred dialog.
 */
export function ConfirmSendDialog({
  action,
  onClose,
  onApproved,
}: {
  action: Action;
  onClose: () => void;
  onApproved?: () => void;
}) {
  const approve = useApproveAction();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm send"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-slate-900 shadow-xl sm:max-w-sm sm:rounded-2xl sm:pb-5 dark:bg-slate-900 dark:text-slate-100">
        <h2 className="text-lg font-semibold">Send this email?</h2>
        <p className="mt-2 text-sm">
          Sending from your <strong>{ACCOUNT_LABEL[action.account]}</strong> account.
        </p>
        <div className="mt-1">
          <AccountBadge account={action.account} />
        </div>
        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">To:</p>
        <ul className="list-disc break-words pl-5 text-sm">
          {action.payload.to.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        {action.payload.cc?.length ? (
          <p className="mt-2 break-words text-sm text-slate-500 dark:text-slate-400">
            Cc: {action.payload.cc.join(', ')}
          </p>
        ) : null}
        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">Subject:</p>
        <p className="break-words text-sm font-medium">{action.payload.subject}</p>
        {approve.error && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {approve.error instanceof Error ? approve.error.message : 'Approval failed.'}
          </p>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            onClick={onClose}
            className="min-h-11 rounded-lg px-4 py-2 text-sm text-slate-500 dark:text-slate-400"
          >
            Cancel
          </button>
          <button
            onClick={() =>
              approve.mutate(action.id, {
                onSuccess: () => {
                  onApproved?.();
                  onClose();
                },
              })
            }
            disabled={approve.isPending}
            className="min-h-11 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {approve.isPending ? 'Approving…' : 'Confirm & send'}
          </button>
        </div>
      </div>
    </div>
  );
}
