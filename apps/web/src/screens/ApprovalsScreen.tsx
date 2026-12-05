import { useState } from 'react';
import {
  usePendingActions,
  useApproveAction,
  useRejectAction,
  useUpdateAction,
} from '../hooks/queries';
import { AccountBadge } from '../components/AccountBadge';
import type { Action, Account, EmailActionPayload } from '../api/types';

const ACCOUNT_LABEL: Record<Account, string> = {
  PERSONAL: 'Personal',
  UNIVERSITY: 'University',
};

export function ApprovalsScreen() {
  const { data: actions, isLoading } = usePendingActions();
  const [confirming, setConfirming] = useState<Action | null>(null);

  return (
    <div className="p-4">
      <h1 className="mb-4 text-xl font-semibold">Approvals</h1>

      {isLoading && <p className="text-sm text-slate-400">Loading…</p>}
      {actions?.length === 0 && (
        <p className="text-sm text-slate-400">No pending actions. You&apos;re all caught up.</p>
      )}

      <div className="space-y-4">
        {actions?.map((action) => (
          <ActionCard key={action.id} action={action} onApprove={() => setConfirming(action)} />
        ))}
      </div>

      {confirming && (
        <ConfirmDialog action={confirming} onClose={() => setConfirming(null)} />
      )}
    </div>
  );
}

function ActionCard({ action, onApprove }: { action: Action; onApprove: () => void }) {
  const reject = useRejectAction();
  const update = useUpdateAction();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EmailActionPayload>(action.payload);

  return (
    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
      <div className="mb-2 flex items-center gap-2">
        <AccountBadge account={action.account} />
        <span className="text-xs text-slate-400">{new Date(action.createdAt).toLocaleString()}</span>
      </div>

      {editing ? (
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-500">
            To (comma-separated)
            <input
              className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
              value={draft.to.join(', ')}
              onChange={(e) =>
                setDraft({ ...draft, to: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })
              }
            />
          </label>
          <label className="block text-xs font-medium text-slate-500">
            Subject
            <input
              className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
              value={draft.subject}
              onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
            />
          </label>
          <label className="block text-xs font-medium text-slate-500">
            Body (plain text)
            <textarea
              className="mt-1 h-40 w-full rounded-lg border border-slate-300 bg-transparent px-2 py-1 font-mono text-sm dark:border-slate-700"
              value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            />
          </label>
          <div className="flex gap-2">
            <button
              onClick={() => update.mutate({ id: action.id, payload: draft }, { onSuccess: () => setEditing(false) })}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white dark:bg-white dark:text-slate-900"
            >
              Save
            </button>
            <button
              onClick={() => {
                setDraft(action.payload);
                setEditing(false);
              }}
              className="rounded-lg px-3 py-1.5 text-sm text-slate-500"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <dl className="space-y-1 text-sm">
            <Field label="To" value={action.payload.to.join(', ')} />
            {action.payload.cc && <Field label="Cc" value={action.payload.cc.join(', ')} />}
            <Field label="Subject" value={action.payload.subject} />
          </dl>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-sm dark:bg-slate-900">
            {action.payload.body}
          </pre>
          <div className="mt-3 flex gap-2">
            <button
              onClick={onApprove}
              className="rounded-lg bg-green-600 px-4 py-1.5 text-sm font-medium text-white"
            >
              Approve
            </button>
            <button
              onClick={() => reject.mutate(action.id)}
              className="rounded-lg border border-slate-300 px-4 py-1.5 text-sm dark:border-slate-700"
            >
              Reject
            </button>
            <button
              onClick={() => setEditing(true)}
              className="rounded-lg px-4 py-1.5 text-sm text-slate-500"
            >
              Edit
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-16 shrink-0 text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words">{value}</dd>
    </div>
  );
}

/**
 * Confirmation before sending. MUST show the sending account and recipients
 * (defence against sending from the wrong mailbox). Tap only — never voice.
 */
function ConfirmDialog({ action, onClose }: { action: Action; onClose: () => void }) {
  const approve = useApproveAction();
  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm send"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">Send this email?</h2>
        <p className="mt-2 text-sm">
          Sending from your{' '}
          <strong>{ACCOUNT_LABEL[action.account]}</strong> account.
        </p>
        <div className="mt-1">
          <AccountBadge account={action.account} />
        </div>
        <p className="mt-3 text-sm text-slate-500">To:</p>
        <ul className="list-disc pl-5 text-sm">
          {action.payload.to.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-500">
            Cancel
          </button>
          <button
            onClick={() => approve.mutate(action.id, { onSuccess: onClose })}
            disabled={approve.isPending}
            className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Confirm &amp; send
          </button>
        </div>
      </div>
    </div>
  );
}
