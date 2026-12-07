import { useState } from 'react';
import { usePendingActions, useRejectAction, useUpdateAction } from '../hooks/queries';
import { AccountBadge } from '../components/AccountBadge';
import { ConfirmSendDialog } from '../components/ConfirmSendDialog';
import type { Action, EmailActionPayload } from '../api/types';

export function ApprovalsScreen() {
  const { data: actions, isLoading } = usePendingActions();
  const [confirming, setConfirming] = useState<Action | null>(null);

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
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

      {confirming && <ConfirmSendDialog action={confirming} onClose={() => setConfirming(null)} />}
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
        <span className="text-xs text-slate-400">
          {new Date(action.createdAt).toLocaleString()}
        </span>
      </div>

      {editing ? (
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-500">
            To (comma-separated)
            <input
              className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
              value={draft.to.join(', ')}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  to: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
            />
          </label>
          <label className="block text-xs font-medium text-slate-500">
            Cc (comma-separated, optional)
            <input
              className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
              value={(draft.cc ?? []).join(', ')}
              onChange={(e) => {
                const cc = e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                setDraft({ ...draft, cc: cc.length ? cc : undefined });
              }}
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
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() =>
                update.mutate(
                  { id: action.id, payload: draft },
                  { onSuccess: () => setEditing(false) },
                )
              }
              disabled={update.isPending}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50 dark:bg-white dark:text-slate-900"
            >
              {update.isPending ? 'Saving…' : 'Save'}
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
          {update.error && (
            <p role="alert" className="text-sm text-red-600">
              {update.error instanceof Error ? update.error.message : 'Could not save the draft.'}
            </p>
          )}
        </div>
      ) : (
        <>
          <dl className="space-y-1 text-sm">
            <Field label="To" value={action.payload.to.join(', ')} />
            {action.payload.cc && <Field label="Cc" value={action.payload.cc.join(', ')} />}
            <Field label="Subject" value={action.payload.subject} />
          </dl>
          <pre className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 font-sans text-sm dark:bg-slate-900">
            {action.payload.body}
          </pre>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={onApprove}
              className="min-h-11 flex-1 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white sm:flex-none"
            >
              Approve
            </button>
            <button
              onClick={() => reject.mutate(action.id)}
              disabled={reject.isPending}
              className="min-h-11 flex-1 rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-50 sm:flex-none dark:border-slate-700"
            >
              Reject
            </button>
            <button
              onClick={() => setEditing(true)}
              className="min-h-11 rounded-lg px-4 py-2 text-sm text-slate-500"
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
