import { useEffect, useState } from 'react';
import {
  useAddWatchlistItem,
  useRemoveWatchlistItem,
  useSettings,
  useUpdateSettings,
  useWatchlist,
} from '../hooks/queries';
import { useApiClient } from '../api';
import { ScheduledRuns } from '../components/ScheduledRuns';
import { enablePush, pushFailureText, type PushEnableResult } from '../lib/push';
import type { ReplyLanguage, Settings, VoiceLanguage } from '../api/types';

export function SettingsScreen() {
  const api = useApiClient();
  const settings = useSettings();
  const updateSettings = useUpdateSettings();
  const [form, setForm] = useState<Settings | null>(null);
  useEffect(() => {
    if (settings.data && !form) setForm(settings.data);
  }, [settings.data, form]);

  const watchlist = useWatchlist();
  const addItem = useAddWatchlistItem();
  const removeItem = useRemoveWatchlistItem();
  const [newTicker, setNewTicker] = useState('');
  const [newPct, setNewPct] = useState('');
  const [pushResult, setPushResult] = useState<PushEnableResult | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

  if (!form) {
    if (settings.error) {
      return (
        <p role="alert" className="p-4 text-sm text-red-600">
          {settings.error instanceof Error ? settings.error.message : 'Could not load settings.'}
        </p>
      );
    }
    return <div className="p-4 text-sm text-slate-400">Loading settings…</div>;
  }

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setForm({ ...form, [key]: value });
  const addTicker = () => {
    const ticker = newTicker.trim();
    if (!ticker) return;
    addItem.mutate(
      { ticker, dropAlertPct: newPct ? Number(newPct) : undefined },
      { onSuccess: () => { setNewTicker(''); setNewPct(''); } },
    );
  };

  return (
    <div className="space-y-8 p-4">
      <h1 className="text-xl font-semibold">Settings</h1>

      <section>
        <h2 className="mb-2 font-medium">Watchlist</h2>
        {watchlist.isLoading && <p className="text-sm text-slate-400">Loading watchlist…</p>}
        {watchlist.error && (
          <p role="alert" className="text-sm text-red-600">
            {watchlist.error instanceof Error ? watchlist.error.message : 'Could not load watchlist.'}
          </p>
        )}
        {!watchlist.isLoading && !watchlist.error && watchlist.data?.length === 0 && (
          <p className="mb-3 text-sm text-slate-400">No watchlist symbols are configured.</p>
        )}
        <ul className="mb-3 space-y-1">
          {watchlist.data?.map((item) => (
            <li
              key={item.ticker}
              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5 text-sm dark:border-slate-800"
            >
              <span>
                <strong>{item.ticker}</strong>
                {item.dropAlertPct != null && (
                  <span className="ml-2 text-slate-400">alert at -{item.dropAlertPct}%</span>
                )}
              </span>
              <button
                type="button"
                onClick={() => removeItem.mutate(item.ticker)}
                disabled={removeItem.isPending}
                className="text-slate-400 hover:text-red-500 disabled:opacity-50"
                aria-label={`Remove ${item.ticker}`}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <input
            value={newTicker}
            onChange={(event) => setNewTicker(event.target.value.toUpperCase())}
            placeholder="Ticker"
            aria-label="Ticker"
            className="w-28 rounded-lg border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
          />
          <input
            value={newPct}
            onChange={(event) => setNewPct(event.target.value)}
            placeholder="Drop % (optional)"
            aria-label="Drop percent"
            type="number"
            min="0"
            max="100"
            className="w-36 rounded-lg border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
          />
          <button
            type="button"
            onClick={addTicker}
            disabled={!newTicker.trim() || addItem.isPending}
            className="rounded-lg bg-blue-600 px-3 py-1 text-sm text-white disabled:opacity-50"
          >
            {addItem.isPending ? 'Adding…' : 'Add'}
          </button>
        </div>
        {addItem.error && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {addItem.error instanceof Error ? addItem.error.message : 'Could not add watchlist symbol.'}
          </p>
        )}
        {removeItem.error && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {removeItem.error instanceof Error ? removeItem.error.message : 'Could not remove watchlist symbol.'}
          </p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-medium">Alerts &amp; deadlines</h2>
        <label className="block text-sm">
          Default drop alert %
          <input
            type="number"
            min="0"
            max="100"
            value={form.alertDropPctDefault}
            onChange={(event) => set('alertDropPctDefault', Number(event.target.value))}
            className="ml-2 w-20 rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
          />
        </label>
        <label className="block text-sm">
          Deadline warning window (hours)
          <input
            type="number"
            min="0"
            value={form.deadlineWarningHours}
            onChange={(event) => set('deadlineWarningHours', Number(event.target.value))}
            className="ml-2 w-24 rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
          />
        </label>
        <label className="block text-sm">
          Scan university mail for deadlines (days, read or unread)
          <input
            type="number"
            min="1"
            max="60"
            value={form.deadlineScanDays}
            onChange={(event) => set('deadlineScanDays', Number(event.target.value))}
            className="ml-2 w-20 rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
          />
        </label>
      </section>

      <section className="space-y-3">
        <h2 className="font-medium">Language</h2>
        <label className="block text-sm">
          Reply language
          <select
            value={form.replyLanguage}
            onChange={(event) => set('replyLanguage', event.target.value as ReplyLanguage)}
            className="ml-2 rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
          >
            <option value="auto">Auto (language of my message)</option>
            <option value="en">English</option>
            <option value="ka">ქართული (Georgian)</option>
          </select>
        </label>
        <p className="text-xs text-slate-400">
          The brief and notifications use this language; with Auto they are in English.
        </p>
        <label className="block text-sm">
          Dictation language
          <select
            value={form.voiceLanguage}
            onChange={(event) => set('voiceLanguage', event.target.value as VoiceLanguage)}
            className="ml-2 rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
          >
            <option value="ka-GE">ქართული (ka-GE)</option>
            <option value="en-US">English (en-US)</option>
          </select>
        </label>
      </section>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => updateSettings.mutate(form)}
          disabled={updateSettings.isPending}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {updateSettings.isPending ? 'Saving…' : 'Save settings'}
        </button>
        {updateSettings.isSuccess && <span className="text-sm text-green-600">Saved ✓</span>}
        {updateSettings.error && (
          <span role="alert" className="text-sm text-red-600">
            {updateSettings.error instanceof Error ? updateSettings.error.message : 'Could not save settings.'}
          </span>
        )}
      </div>

      <section>
        <h2 className="mb-2 font-medium">Notifications</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => setPushResult(await enablePush(api))}
            className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
          >
            Enable notifications
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                setTestResult(`Test notification: ${(await api.testPush()).result}`);
              } catch (err) {
                setTestResult(err instanceof Error ? err.message : 'Test failed');
              }
            }}
            className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
          >
            Send test notification
          </button>
        </div>
        {pushResult && (
          <p className="mt-2 text-sm text-slate-500">
            {pushResult.ok ? 'Notifications enabled on this device ✓' : pushFailureText(pushResult)}
          </p>
        )}
        {testResult && <p className="mt-2 text-sm text-slate-500">{testResult}</p>}
      </section>

      <ScheduledRuns />
    </div>
  );
}
