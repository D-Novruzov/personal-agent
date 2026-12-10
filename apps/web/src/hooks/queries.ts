import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '../api';
import type {
  EmailActionPayload,
  Settings,
  SettingsUpdate,
  VoiceLanguage,
  WatchlistItem,
  DeadlineStatus,
} from '../api/types';

// Centralized query keys so mutations can invalidate precisely.
export const qk = {
  brief: ['brief'] as const,
  actions: (status: string) => ['actions', status] as const,
  settings: ['settings'] as const,
  watchlist: ['watchlist'] as const,
  deadlines: ['deadlines'] as const,
  health: ['health'] as const,
  jobs: ['jobs', 'recent'] as const,
};

export function useLatestBrief() {
  const api = useApiClient();
  return useQuery({ queryKey: qk.brief, queryFn: () => api.getLatestBrief() });
}

export function useRunBrief() {
  const api = useApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.runBrief(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.brief }),
  });
}

export function useRunAlerts() {
  const api = useApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.runAlerts(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.jobs }),
  });
}

/** Recent job runs; refreshed every 15 s while the screen is open. */
export function useRecentJobs() {
  const api = useApiClient();
  return useQuery({
    queryKey: qk.jobs,
    queryFn: () => api.getRecentJobs(),
    refetchInterval: 15_000,
  });
}

export function usePendingActions() {
  const api = useApiClient();
  return useQuery({ queryKey: qk.actions('PENDING'), queryFn: () => api.listActions('PENDING') });
}

export function useCreateAction() {
  const api = useApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createAction.bind(api),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.actions('PENDING') }),
  });
}

export function useUpdateAction() {
  const api = useApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: EmailActionPayload }) =>
      api.updateAction(id, payload),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.actions('PENDING') }),
  });
}

export function useApproveAction() {
  const api = useApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.approveAction(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.actions('PENDING') }),
  });
}

export function useRejectAction() {
  const api = useApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.rejectAction(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.actions('PENDING') }),
  });
}

export function useSettings() {
  const api = useApiClient();
  return useQuery({ queryKey: qk.settings, queryFn: () => api.getSettings() });
}

export function useUpdateSettings() {
  const api = useApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (update: SettingsUpdate) => api.updateSettings(update),
    onSuccess: (data) => qc.setQueryData(qk.settings, data),
  });
}

/**
 * The chat's EN / ქა toggle: switches the dictation language at once
 * (optimistic) and persists it; rolls back if the save fails.
 */
export function useSetVoiceLanguage() {
  const api = useApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (voiceLanguage: VoiceLanguage) => api.updateSettings({ voiceLanguage }),
    onMutate: async (voiceLanguage) => {
      await qc.cancelQueries({ queryKey: qk.settings });
      const previous = qc.getQueryData<Settings>(qk.settings);
      if (previous) qc.setQueryData<Settings>(qk.settings, { ...previous, voiceLanguage });
      return { previous };
    },
    onError: (_err, _lang, ctx) => {
      if (ctx?.previous) qc.setQueryData(qk.settings, ctx.previous);
    },
    onSuccess: (data) => qc.setQueryData(qk.settings, data),
  });
}

export function useWatchlist() {
  const api = useApiClient();
  return useQuery({ queryKey: qk.watchlist, queryFn: () => api.getWatchlist() });
}

export function useAddWatchlistItem() {
  const api = useApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (item: WatchlistItem) => api.addWatchlistItem(item),
    onSuccess: (data) => qc.setQueryData(qk.watchlist, data),
  });
}

export function useRemoveWatchlistItem() {
  const api = useApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ticker: string) => api.removeWatchlistItem(ticker),
    onSuccess: (data) => qc.setQueryData(qk.watchlist, data),
  });
}

export function useDeadlines() {
  const api = useApiClient();
  return useQuery({ queryKey: qk.deadlines, queryFn: () => api.getDeadlines() });
}

export function useUpdateDeadline() {
  const api = useApiClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: DeadlineStatus }) =>
      api.updateDeadline(id, status),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.deadlines }),
  });
}
