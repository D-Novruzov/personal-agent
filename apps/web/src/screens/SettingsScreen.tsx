import { useEffect, useState } from 'react';
import {
  useSettings,
  useUpdateSettings,
  useWatchlist,
  useAddWatchlistItem,
  useRemoveWatchlistItem,
} from '../hooks/queries';
import { useApiClient } from '../api';
import { enablePush, type PushEnableResult } from '../lib/push';
import type { Settings } from '../api/types';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SettingsScreen() {
  const api = useApiClient();
  const { data: loaded } = useSettings();
  const updateSettings = useUpdateSettings();
  const [form, setForm] = useState<Settings | null>(null);
  useEffect(() => {
    if (loaded && !form) setForm(loaded);
  }, [loaded, form]);

  const { data: watchlist } = useWatchlist();
  const addItem = useAddWatchlistItem();
  const removeItem = useRemoveWatchlistItem();
  const [newTicker, setNewTicker] = useState('');
  const [newPct, setNewPct] = useState('');

  const [pushResult, setPushResult] = useState<PushEnableResult | null>(null);

  if (!form) return <div className="p-4 text-sm text-slate-400">Loading settings…</div>;

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setForm({ ...form, [key]: value });
  const toggleDay = (d: number) =>
    set(
      'briefDays',
      form.briefDays.includes(d)
        ? form.briefDays.filter((x) => x !== d)
        : [...form.briefDays, d].sort(),
    );

  return (
    <div className="space-y-8 p-4">
      <h1 className="text-xl font-semibold">Settings</h1>

      {/* Watchlist */}
      <section>
        <h2 className="mb-2 font-medium">Watchlist</h2>
        <ul className="mb-3 space-y-1">
          {watchlist?.map((w) => (
            <li
              key={w.ticker}
              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5 text-sm dark:border-slate-800"
            >
              <span>
                <strong>{w.ticker}</strong>
                {w.dropAlertPct != null && (
                  <span className="ml-2 text-slate-400">alert at -{w.dropAlertPct}%</span>
                )}
              </span>
              <button
                onClick={() => removeItem.mutate(w.ticker)}
                className="text-slate-400 hover:text-red-500"
                aria-label={`Remove ${w.ticker}`}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input
            value={newTicker}
            onChange={(e) => setNewTicker(e.target.value.toUpperCase())}
            placeholder="Ticker"
            aria-label="Ticker"
            className="w-28 rounded-lg border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
          />
          <input
            value={newPct}
            onChange={(e) => setNewPct(e.target.value)}
            placeholder="Drop % (optional)"
            aria-label="Drop percent"
            type="number"
            className="w-36 rounded-lg border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
          />
          <button
            onClick={() => {
              if (!newTicker.trim()) return;
              addItem.mutate({
                ticker: newTicker.trim(),
                dropAlertPct: newPct ? Number(newPct) : undefined,
              });
              setNewTicker('');
              setNewPct('');
            }}
            className="rounded-lg bg-blue-600 px-3 py-1 text-sm text-white"
          >
            Add
          </button>
        </div>
      </section>

      {/* Brief schedule */}
      <section className="space-y-3">
        <h2 className="font-medium">Daily brief</h2>
        <label className="block text-sm">
          Time
          <input
            type="time"
            value={form.briefTime}
            onChange={(e) => set('briefTime', e.target.value)}
            className="ml-2 rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {DAY_LABELS.map((label, d) => (
            <button
              key={d}
              onClick={() => toggleDay(d)}
              aria-pressed={form.briefDays.includes(d)}
              className={`rounded-lg px-2.5 py-1 text-xs ${
                form.briefDays.includes(d)
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Thresholds */}
      <section className="space-y-3">
        <h2 className="font-medium">Alerts &amp; deadlines</h2>
        <label className="block text-sm">
          Default drop alert %
          <input
            type="number"
            value={form.alertDropPctDefault}
            onChange={(e) => set('alertDropPctDefault', Number(e.target.value))}
            className="ml-2 w-20 rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
          />
        </label>
        <label className="block text-sm">
          Deadline warning window (hours)
          <input
            type="number"
            value={form.deadlineWarningHours}
            onChange={(e) => set('deadlineWarningHours', Number(e.target.value))}
            className="ml-2 w-24 rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
          />
        </label>
        <label className="block text-sm">
          Voice language
          <input
            value={form.voiceLanguage}
            onChange={(e) => set('voiceLanguage', e.target.value)}
            placeholder="en-US"
            className="ml-2 w-28 rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
          />
        </label>
      </section>

      <div className="flex items-center gap-3">
        <button
          onClick={() => updateSettings.mutate(form)}
          disabled={updateSettings.isPending}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {updateSettings.isPending ? 'Saving…' : 'Save settings'}
        </button>
        {updateSettings.isSuccess && <span className="text-sm text-green-600">Saved ✓</span>}
      </div>

      {/* Notifications */}
      <section>
        <h2 className="mb-2 font-medium">Notifications</h2>
        <button
          onClick={async () => setPushResult(await enablePush(api))}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
        >
          Enable notifications
        </button>
        {pushResult && (
          <p className="mt-2 text-sm text-slate-500">
            {pushResult.ok
              ? 'Notifications enabled ✓'
              : `Could not enable: ${pushResult.reason}`}
          </p>
        )}
      </section>
    </div>
  );
}
