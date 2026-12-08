import { useEffect, useMemo } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { ApiClientProvider, createApiClient } from './api';
import { ThemeProvider } from './components/ThemeProvider';
import { Layout } from './components/Layout';
import { ChatScreen } from './screens/ChatScreen';
import { BriefScreen } from './screens/BriefScreen';
import { ApprovalsScreen } from './screens/ApprovalsScreen';
import { DeadlinesScreen } from './screens/DeadlinesScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { ChatProvider } from './hooks/ChatProvider';

// When the service worker posts a navigate message (notification click on an
// already-open tab), route there.
function ServiceWorkerBridge() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'navigate' && typeof event.data.screen === 'string') {
        navigate(`/${event.data.screen}`);
      }
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return () => navigator.serviceWorker.removeEventListener('message', handler);
  }, [navigate]);
  return null;
}

export default function App() {
  const queryClient = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
    [],
  );
  const apiClient = useMemo(() => createApiClient(), []);

  return (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider value={apiClient}>
        <ThemeProvider>
          <ChatProvider>
            <BrowserRouter>
              <ServiceWorkerBridge />
              <Routes>
                <Route index element={<DashboardScreen />} />
                <Route path="dashboard" element={<DashboardScreen />} />
                <Route element={<Layout />}>
                  <Route path="chat" element={<ChatScreen />} />
                  <Route path="brief" element={<BriefScreen />} />
                  <Route path="approvals" element={<ApprovalsScreen />} />
                  <Route path="deadlines" element={<DeadlinesScreen />} />
                  <Route path="settings" element={<SettingsScreen />} />
                  <Route path="*" element={<Navigate to="/chat" replace />} />
                </Route>
              </Routes>
            </BrowserRouter>
          </ChatProvider>
        </ThemeProvider>
      </ApiClientProvider>
    </QueryClientProvider>
  );
}
