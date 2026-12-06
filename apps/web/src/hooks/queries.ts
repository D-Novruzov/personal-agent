import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '../api';
import type {
  EmailActionPayload,
  Settings,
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
    mutationFn: (settings: Settings) => api.updateSettings(settings),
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
