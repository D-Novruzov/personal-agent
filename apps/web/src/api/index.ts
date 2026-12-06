import { createContext, useContext } from 'react';
import { API_MODE, type ApiMode } from '../lib/env';
import type { ApiClient } from './client';
import { MockApiClient } from './mock-client';
import { HttpApiClient } from './http-client';

export type { ApiClient } from './client';

/** Mock adapter is development-only; production always connects to the API. */
export function createApiClient(mode: ApiMode = API_MODE): ApiClient {
  if (import.meta.env.PROD) return new HttpApiClient();
  return mode === 'http' ? new HttpApiClient() : new MockApiClient();
}

// Provided once at the app root; consumed by hooks via useApiClient().
const ApiClientContext = createContext<ApiClient | null>(null);
export const ApiClientProvider = ApiClientContext.Provider;

export function useApiClient(): ApiClient {
  const client = useContext(ApiClientContext);
  if (!client) throw new Error('useApiClient must be used within <ApiClientProvider>');
  return client;
}
