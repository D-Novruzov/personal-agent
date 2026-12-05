import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// vite-plugin-pwa (injectRegister: 'auto') injects the SW registration at build
// time, so we don't register it manually here.

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
